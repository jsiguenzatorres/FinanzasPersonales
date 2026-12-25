-- ===========================================================================
-- MOD-05 Metas · meta ligada a una deuda concreta
-- ===========================================================================
-- Una meta de «Pago de deuda» puede seguir UNA deuda: un crédito, una tarjeta
-- o un pasivo manual. Su avance deja de escribirse a mano: es lo que ha bajado
-- el saldo desde que se ligó (debt_start_balance).
--
-- Todo el cálculo vive en track_goal_debt(). Cuando cambia el saldo de la
-- deuda, touch_goals_of_debt() solo «toca» la meta para que se recalcule.
--
-- Reglas:
--   · La meta completada se queda completada aunque la deuda vuelva a subir
--     (igual que con los abonos). Reactivarla la recalcula.
--   · Quitar la liga devuelve el avance a la suma de sus abonos; si la deuda se
--     borró, se conserva lo avanzado.
-- ===========================================================================

alter table public.goals
  add column debt_id            uuid references public.debts(id) on delete set null,
  add column credit_card_id     uuid references public.credit_cards(id) on delete set null,
  add column liability_id       uuid references public.manual_liabilities(id) on delete set null,
  add column debt_start_balance numeric(15,2),
  add constraint chk_goals_one_debt check (num_nonnulls(debt_id, credit_card_id, liability_id) <= 1);

create index idx_goals_debt      on public.goals (debt_id)        where debt_id is not null;
create index idx_goals_card      on public.goals (credit_card_id) where credit_card_id is not null;
create index idx_goals_liability on public.goals (liability_id)   where liability_id is not null;

comment on column public.goals.debt_start_balance is
  'Saldo de la deuda cuando se ligó a la meta; el avance es lo que ha bajado desde ahí. Lo escribe track_goal_debt().';

create or replace function public.track_goal_debt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_linked  boolean;
  v_changed boolean;
  v_exists  boolean;
  v_owner   uuid;
  v_balance numeric(15,2);
  v_currency char(3);
begin
  -- Solo una meta de pagar deudas puede seguir una deuda.
  if new.type <> 'debt_payoff' then
    new.debt_id := null;
    new.credit_card_id := null;
    new.liability_id := null;
  end if;

  v_linked := num_nonnulls(new.debt_id, new.credit_card_id, new.liability_id) > 0;
  v_changed := tg_op = 'INSERT'
    or (new.debt_id, new.credit_card_id, new.liability_id)
       is distinct from (old.debt_id, old.credit_card_id, old.liability_id);

  if not v_linked then
    new.debt_start_balance := null;
    if tg_op = 'UPDATE' and v_changed then
      select exists (select 1 from public.debts where id = old.debt_id)
          or exists (select 1 from public.credit_cards where id = old.credit_card_id)
          or exists (select 1 from public.manual_liabilities where id = old.liability_id)
        into v_exists;
      if v_exists then
        select coalesce(sum(c.amount), 0) into new.current_amount
          from public.goal_contributions c where c.goal_id = new.id;
      end if;
    end if;
    return new;
  end if;

  if new.debt_id is not null then
    select d.user_id, d.current_balance, d.currency into v_owner, v_balance, v_currency
      from public.debts d where d.id = new.debt_id;
  elsif new.credit_card_id is not null then
    select c.user_id, c.current_balance, c.currency into v_owner, v_balance, v_currency
      from public.credit_cards c where c.id = new.credit_card_id;
  else
    select l.user_id, l.amount, l.currency into v_owner, v_balance, v_currency
      from public.manual_liabilities l where l.id = new.liability_id;
  end if;

  if v_changed then
    if v_owner is distinct from new.user_id then
      raise exception 'La deuda de la meta no pertenece a este usuario o no existe' using errcode = '23503';
    end if;
    if v_balance <= 0 then
      raise exception 'Esa deuda no tiene saldo por pagar' using errcode = '23514';
    end if;
    new.debt_start_balance := v_balance;
  else
    new.debt_start_balance := old.debt_start_balance;
  end if;

  if new.target_amount > new.debt_start_balance then
    raise exception 'El monto objetivo no puede ser mayor que la deuda' using errcode = '23514';
  end if;

  new.currency := v_currency;
  -- El avance sale del saldo: apartar además un % de los ingresos contaría dos veces.
  new.auto_contribution_pct := null;

  if new.status not in ('active', 'paused') then
    return new;
  end if;

  new.current_amount := greatest(0, new.debt_start_balance - v_balance);
  if new.status = 'active' and new.current_amount >= new.target_amount then
    new.status := 'completed';
    new.completed_at := now();
  end if;
  return new;
end;
$$;

-- El nombre va después de trg_goals_sync_type: los triggers corren en orden alfabético y aquí `type` ya debe ser el final.
create trigger trg_goals_track_debt
  before insert or update on public.goals
  for each row execute function public.track_goal_debt();

-- Argumento: la columna de goals que apunta a la tabla del trigger.
create or replace function public.touch_goals_of_debt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  execute format(
    'update public.goals set updated_at = now() where %I = $1 and deleted_at is null and status in (''active'', ''paused'')',
    tg_argv[0]
  ) using new.id;
  return null;
end;
$$;

create trigger trg_debts_touch_goals
  after update on public.debts
  for each row when (old.current_balance is distinct from new.current_balance)
  execute function public.touch_goals_of_debt('debt_id');

create trigger trg_cards_touch_goals
  after update on public.credit_cards
  for each row when (old.current_balance is distinct from new.current_balance)
  execute function public.touch_goals_of_debt('credit_card_id');

create trigger trg_liabilities_touch_goals
  after update on public.manual_liabilities
  for each row when (old.amount is distinct from new.amount)
  execute function public.touch_goals_of_debt('liability_id');

revoke all on function public.track_goal_debt() from public, anon, authenticated;
revoke all on function public.touch_goals_of_debt() from public, anon, authenticated;

select public.install_same_owner_guards();
