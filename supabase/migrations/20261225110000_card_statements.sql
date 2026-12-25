-- ===========================================================================
-- Estados de cuenta de las tarjetas de crédito (MOD-15 §5.8)
-- ===========================================================================
-- El usuario copia lo que dice el banco: pago de contado, pago mínimo, intereses y comisiones. El interés y las
-- comisiones que la app aún no tenía entran a la deuda como movimientos de la tarjeta en la fecha del corte.
-- Aditiva: `cc_statements` ya existía y estaba vacía; ningún movimiento existente cambia.

-- Una comisión también se puede cargar solo a la tarjeta, sin cuenta bancaria (como ya pasaba con el interés).
alter table public.transactions drop constraint if exists chk_tx_account_or_card;
alter table public.transactions add constraint chk_tx_account_or_card check (
  (kind in ('cc_charge', 'cc_cash_advance') and card_id is not null)
  or (kind not in ('cc_charge', 'cc_cash_advance') and account_id is not null)
  or (kind in ('interest_paid', 'fee') and card_id is not null and account_id is null)
);
comment on constraint chk_tx_account_or_card on public.transactions is
  'cc_charge y cc_cash_advance requieren card_id (no tocan cuenta bancaria); interest_paid y fee pueden ser solo de la tarjeta (card_id sin account_id); el resto requiere account_id.';

alter table public.cc_statements
  add column interest_transaction_id uuid references public.transactions(id) on delete set null,
  add column fees_transaction_id     uuid references public.transactions(id) on delete set null;

create index idx_cc_stmt_interest_tx on public.cc_statements (interest_transaction_id) where interest_transaction_id is not null;
create index idx_cc_stmt_fees_tx on public.cc_statements (fees_transaction_id) where fees_transaction_id is not null;

comment on column public.cc_statements.interest_transaction_id is
  'Movimiento interest_paid con el interés que la app no tenía: interest_charged menos el de las cuotas ya registradas en ese ciclo.';
comment on column public.cc_statements.fees_transaction_id is 'Movimiento fee con las comisiones y recargos del estado de cuenta.';
comment on column public.cc_statements.new_balance is 'Lo que registra la app es el pago de contado, igual que payment_no_interest.';

-- Deja el movimiento de un estado de cuenta en el monto pedido: lo crea, lo corrige o lo quita. Devuelve su id.
create or replace function public.sync_statement_charge(
  p_tx_id uuid, p_user_id uuid, p_card_id uuid, p_kind public.transaction_kind,
  p_amount numeric, p_currency text, p_date date, p_description text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_amount <= 0 then
    update public.transactions set deleted_at = now() where id = p_tx_id and deleted_at is null;
    return p_tx_id;
  end if;
  update public.transactions
     set amount = p_amount, deleted_at = null
   where id = p_tx_id and card_id = p_card_id and kind = p_kind
  returning id into v_id;
  if v_id is null then
    insert into public.transactions
      (user_id, card_id, kind, status, amount, currency, transaction_date, description)
    values (p_user_id, p_card_id, p_kind, 'cleared', p_amount, p_currency, p_date, p_description)
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- Guarda o corrige el estado de cuenta de un corte, todo o nada. Uno por tarjeta y corte: guardarlo otra vez lo corrige.
create or replace function public.save_card_statement(
  p_card_id uuid, p_cut_date date, p_due_date date,
  p_payment_no_interest numeric, p_minimum_payment numeric, p_interest numeric, p_fees numeric
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_card      public.credit_cards%rowtype;
  v_statement public.cc_statements%rowtype;
  v_tz        constant text := 'America/El_Salvador';
  v_known     numeric := 0;
  v_extra     numeric;
  v_fees      numeric;
  v_opening   boolean;
begin
  -- RLS: solo se ve (y se bloquea) una tarjeta propia. El bloqueo ordena dos guardados simultáneos.
  select * into v_card from public.credit_cards where id = p_card_id for update;
  if not found then
    raise exception 'La tarjeta no existe o no es tuya' using errcode = '23503';
  end if;
  if v_card.card_type <> 'credit' then
    raise exception 'Una tarjeta de débito no tiene estado de cuenta' using errcode = '23514';
  end if;
  if p_cut_date is null or p_cut_date > (now() at time zone v_tz)::date then
    raise exception 'El corte todavía no ha llegado' using errcode = '23514';
  end if;
  if p_due_date is null or p_due_date < p_cut_date or p_due_date > p_cut_date + 60 then
    raise exception 'La fecha de pago debe quedar dentro de los 60 días después del corte' using errcode = '23514';
  end if;
  if p_payment_no_interest is null or p_minimum_payment is null or p_interest is null or p_fees is null
     or least(p_payment_no_interest, p_minimum_payment, p_interest, p_fees) < 0
     or p_payment_no_interest <> round(p_payment_no_interest, 2) or p_minimum_payment <> round(p_minimum_payment, 2)
     or p_interest <> round(p_interest, 2) or p_fees <> round(p_fees, 2) then
    raise exception 'Los montos no son válidos' using errcode = '23514';
  end if;
  if p_minimum_payment > p_payment_no_interest then
    raise exception 'El pago mínimo no puede ser mayor que el pago de contado' using errcode = '23514';
  end if;

  -- El interés de las compras a cuotas de este ciclo ya está en la deuda: no se cobra dos veces.
  select coalesce(sum(ip.amount), 0) into v_known
    from public.cc_installment_interest_postings ip
    join public.cc_installment_plans pl on pl.id = ip.plan_id
    join public.transactions t on t.id = ip.transaction_id and t.deleted_at is null
   where pl.card_id = p_card_id
     and ip.billing_date > (p_cut_date - interval '1 month')::date
     and ip.billing_date <= p_cut_date;

  -- Si la tarjeta se registró después de ese corte, su deuda inicial ya traía estos cobros.
  v_opening := p_cut_date <= (v_card.created_at at time zone v_tz)::date;
  v_extra := case when v_opening then 0 else greatest(p_interest - v_known, 0) end;
  v_fees  := case when v_opening then 0 else p_fees end;

  insert into public.cc_statements (user_id, card_id, cut_date, due_date)
  values (v_card.user_id, p_card_id, p_cut_date, p_due_date)
  on conflict (card_id, cut_date) do update set due_date = excluded.due_date
  returning * into v_statement;

  update public.cc_statements
     set new_balance = p_payment_no_interest,
         payment_no_interest = p_payment_no_interest,
         minimum_payment = p_minimum_payment,
         interest_charged = p_interest,
         fees_charged = p_fees,
         interest_transaction_id = public.sync_statement_charge(
           v_statement.interest_transaction_id, v_card.user_id, p_card_id, 'interest_paid', v_extra,
           v_card.currency, p_cut_date, format('Intereses de %s %s', v_card.bank_name, v_card.card_name)),
         fees_transaction_id = public.sync_statement_charge(
           v_statement.fees_transaction_id, v_card.user_id, p_card_id, 'fee', v_fees,
           v_card.currency, p_cut_date, format('Comisiones y recargos de %s %s', v_card.bank_name, v_card.card_name))
   where id = v_statement.id;

  return jsonb_build_object('id', v_statement.id, 'interest_added', v_extra, 'interest_known', v_known,
                            'fees_added', v_fees, 'in_opening_balance', v_opening);
end;
$$;

comment on function public.save_card_statement(uuid, date, date, numeric, numeric, numeric, numeric) is
  'Guarda o corrige el estado de cuenta de un corte y carga a la tarjeta solo el interés y las comisiones que la app no tenía.';

-- Quita un estado de cuenta y los cobros que había agregado.
create or replace function public.delete_card_statement(p_statement_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_statement public.cc_statements%rowtype;
begin
  delete from public.cc_statements where id = p_statement_id returning * into v_statement;
  if not found then
    raise exception 'El estado de cuenta no existe o no es tuyo' using errcode = '23503';
  end if;
  update public.transactions set deleted_at = now()
   where id in (v_statement.interest_transaction_id, v_statement.fees_transaction_id) and deleted_at is null;
end;
$$;

revoke all on function public.sync_statement_charge(uuid, uuid, uuid, public.transaction_kind, numeric, text, date, text) from public, anon;
revoke all on function public.save_card_statement(uuid, date, date, numeric, numeric, numeric, numeric) from public, anon;
revoke all on function public.delete_card_statement(uuid) from public, anon;
grant execute on function public.sync_statement_charge(uuid, uuid, uuid, public.transaction_kind, numeric, text, date, text) to authenticated;
grant execute on function public.save_card_statement(uuid, date, date, numeric, numeric, numeric, numeric) to authenticated;
grant execute on function public.delete_card_statement(uuid) to authenticated;
