-- ===========================================================================
-- NovaCashtera — Compras a cuotas CON intereses con tarjeta de crédito (MOD-15)
-- ===========================================================================
-- Diseño: docs/modules/mod-15-tarjetas.md §5.7. Esta migración es el paso 2 y es
-- ADITIVA: no cambia ningún plan ni movimiento existente (las compras a cuotas
-- sin intereses siguen igual) y nada la usa todavía; el paso 3 es el que crea
-- planes con interés desde la app.
--
-- Modelo: el cargo de la compra es por el CAPITAL (cc_installment_plans.total_amount);
-- la cuota nivelada (capital + interés) es installment_amount y la tasa anual en
-- % es interest_rate_annual (ya existía, siempre 0 hasta hoy). El interés de cada
-- cuota entra a la deuda de la tarjeta cuando el banco la factura, como un
-- movimiento `interest_paid` (sube current_balance y no cuenta en presupuestos).
--
--   1. chk_plan_amounts se relaja SOLO para planes con tasa > 0 (cuota × cuotas ≥ capital).
--   2. chk_tx_account_or_card deja que un `interest_paid` sea solo de la tarjeta (sin
--      cuenta): el interés se carga a la tarjeta, no sale de una cuenta bancaria.
--   3. Tabla cc_installment_interest_postings: una fila por cuota cuyo interés ya se
--      registró. La unicidad (plan, cuota) hace idempotente el registro aunque dos
--      pantallas lean a la vez.
--   4. post_installment_interest(plan, items): registra, en UNA transacción, el
--      interés de las cuotas ya facturadas que aún no se registraron. Los montos los
--      calcula la app (la matemática vive en TypeScript, con pruebas); aquí solo se
--      comprueban las reglas: la cuota existe, su corte ya llegó, no se repite y el
--      monto es razonable. Corre con los permisos de quien llama (RLS manda).
-- ===========================================================================

-- ─── 1. Cuotas con interés: la cuota por el número de cuotas cubre al menos el capital ─
alter table public.cc_installment_plans drop constraint chk_plan_amounts;
alter table public.cc_installment_plans add constraint chk_plan_amounts check (
  case
    when interest_rate_annual = 0
      then abs(total_amount - installment_amount * installments_count) <= installments_count * 0.01
    else installment_amount * installments_count >= total_amount
  end
);

comment on constraint chk_plan_amounts on public.cc_installment_plans is
  'Sin intereses: cuota × cuotas ≈ total (la última absorbe el redondeo). Con intereses (tasa > 0): total_amount es el capital y cuota × cuotas debe cubrirlo.';
comment on column public.cc_installment_plans.total_amount is
  'Monto de la compra (lo que se cargó a la tarjeta). En un plan con intereses es el CAPITAL financiado.';
comment on column public.cc_installment_plans.installment_amount is
  'Cuota nivelada. Con intereses incluye el interés (capital + interés); la última cuota absorbe el redondeo.';
comment on column public.cc_installment_plans.interest_rate_annual is
  'Tasa anual nominal en %; 0 = sin intereses. El interés mensual es tasa / 12 sobre el capital que se debe.';

-- ─── 2. Un interés cargado a la tarjeta no necesita cuenta bancaria ───────────
alter table public.transactions drop constraint if exists chk_tx_account_or_card;
alter table public.transactions add constraint chk_tx_account_or_card check (
  (kind in ('cc_charge', 'cc_cash_advance') and card_id is not null)
  or (kind not in ('cc_charge', 'cc_cash_advance') and account_id is not null)
  or (kind = 'interest_paid' and card_id is not null and account_id is null)
);

comment on constraint chk_tx_account_or_card on public.transactions is
  'cc_charge y cc_cash_advance requieren card_id (no tocan cuenta bancaria); un interest_paid puede ser solo de la tarjeta (card_id sin account_id); el resto de kinds requiere account_id.';

-- ─── 3. Intereses ya registrados, uno por cuota ──────────────────────────────
create table public.cc_installment_interest_postings (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.users(id) on delete cascade,
  plan_id             uuid not null references public.cc_installment_plans(id) on delete cascade,
  installment_number  smallint not null check (installment_number >= 1),
  billing_date        date not null,
  amount              numeric(15,2) not null check (amount > 0),
  transaction_id      uuid references public.transactions(id) on delete set null,
  created_at          timestamptz not null default now(),

  constraint uq_interest_posting unique (plan_id, installment_number)
);

create index idx_interest_posting_user on public.cc_installment_interest_postings (user_id);
create index idx_interest_posting_tx on public.cc_installment_interest_postings (transaction_id)
  where transaction_id is not null;

alter table public.cc_installment_interest_postings enable row level security;

-- Sin política de borrado a propósito: quitar una fila a mano permitiría registrar dos veces el mismo
-- interés. Las filas se van solas si se borra el plan (la cascada no pasa por RLS).
create policy "interest_posting_select" on public.cc_installment_interest_postings
  for select using (auth.uid() = user_id);
create policy "interest_posting_insert" on public.cc_installment_interest_postings
  for insert with check (auth.uid() = user_id);
create policy "interest_posting_update" on public.cc_installment_interest_postings
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

comment on table public.cc_installment_interest_postings is
  'Interés de una cuota ya registrado en la tarjeta como movimiento interest_paid. Único por (plan, cuota): hace idempotente post_installment_interest.';
comment on column public.cc_installment_interest_postings.transaction_id is
  'El movimiento interest_paid creado. Queda en null si ese movimiento se borra (el interés no se vuelve a registrar).';

-- El plan también es un padre personal: no se puede colgar un registro del plan de otra persona.
create or replace function public.same_owner_parent_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['accounts', 'credit_cards', 'loan_portfolio', 'family_loans',
               'debts', 'investments', 'subscriptions',
               'catalog_items', 'contacts', 'cc_installment_plans'];
$$;

select public.install_same_owner_guards();

-- ─── 4. Registrar el interés de las cuotas ya facturadas ─────────────────────
-- p_items: [{"number": 1, "billing_date": "2027-01-15", "amount": 24.00}, ...]
-- Devuelve cuántos intereses se registraron (los ya registrados no cuentan ni se repiten).
create or replace function public.post_installment_interest(p_plan_id uuid, p_items jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan       public.cc_installment_plans%rowtype;
  v_currency   text;
  v_item       jsonb;
  v_number     integer;
  v_date       date;
  v_amount     numeric;
  v_posting_id uuid;
  v_tx_id      uuid;
  v_posted     integer := 0;
  v_today      date := (now() at time zone 'utc')::date;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Los intereses deben ser una lista' using errcode = '22023';
  end if;

  -- RLS: solo se ve (y se bloquea) un plan propio. El bloqueo ordena las lecturas simultáneas.
  select * into v_plan from public.cc_installment_plans where id = p_plan_id for update;
  if not found then
    raise exception 'El plan de cuotas no existe o no es tuyo' using errcode = '23503';
  end if;
  if v_plan.status = 'cancelled' then
    return 0;
  end if;
  if v_plan.interest_rate_annual <= 0 then
    raise exception 'Solo un plan con intereses registra intereses' using errcode = '23514';
  end if;
  if jsonb_array_length(p_items) > v_plan.installments_count then
    raise exception 'Hay más intereses que cuotas en el plan' using errcode = '23514';
  end if;

  select c.currency into v_currency from public.credit_cards c where c.id = v_plan.card_id;
  if v_currency is null then
    raise exception 'La tarjeta del plan no existe o no es tuya' using errcode = '23503';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    -- «is distinct from»: si falta una clave, jsonb_typeof da null y un «<>» común dejaría pasar el elemento.
    if jsonb_typeof(v_item) is distinct from 'object'
       or jsonb_typeof(v_item -> 'number') is distinct from 'number'
       or jsonb_typeof(v_item -> 'billing_date') is distinct from 'string'
       or jsonb_typeof(v_item -> 'amount') is distinct from 'number' then
      raise exception 'Cada interés necesita number, billing_date y amount' using errcode = '22023';
    end if;

    v_number := (v_item ->> 'number')::numeric::integer;
    v_date   := (v_item ->> 'billing_date')::date;
    v_amount := (v_item ->> 'amount')::numeric;

    if (v_item ->> 'number')::numeric <> v_number or v_number < 1 or v_number > v_plan.installments_count then
      raise exception 'La cuota % no existe en este plan', v_item ->> 'number' using errcode = '23514';
    end if;
    -- La fecha tiene que ser la del corte de esa cuota (un mes más cada una desde el primer corte,
    -- con el último día del mes si el día no existe) y ese corte ya tiene que haber llegado.
    if v_date <> (v_plan.first_billing_date + ((v_number - 1) * interval '1 month'))::date then
      raise exception 'La fecha de la cuota % no coincide con su corte', v_number using errcode = '23514';
    end if;
    if v_date > v_today then
      raise exception 'La cuota % todavía no se factura', v_number using errcode = '23514';
    end if;
    if not (v_amount > 0) or v_amount <> round(v_amount, 2) or v_amount > v_plan.total_amount then
      raise exception 'El interés de la cuota % no es válido', v_number using errcode = '23514';
    end if;

    -- Primero se reserva el lugar (único por plan y cuota); solo quien lo logra crea el movimiento.
    insert into public.cc_installment_interest_postings
      (user_id, plan_id, installment_number, billing_date, amount)
    values (v_plan.user_id, v_plan.id, v_number, v_date, v_amount)
    on conflict (plan_id, installment_number) do nothing
    returning id into v_posting_id;

    if v_posting_id is not null then
      insert into public.transactions
        (user_id, card_id, kind, status, amount, currency, transaction_date, description)
      values (v_plan.user_id, v_plan.card_id, 'interest_paid', 'cleared', v_amount, v_currency, v_date,
              format('Interés cuota %s/%s — %s', v_number, v_plan.installments_count, v_plan.description))
      returning id into v_tx_id;

      update public.cc_installment_interest_postings set transaction_id = v_tx_id where id = v_posting_id;
      v_posted := v_posted + 1;
    end if;
  end loop;

  return v_posted;
end;
$$;

comment on function public.post_installment_interest(uuid, jsonb) is
  'Registra el interés de las cuotas ya facturadas de un plan con intereses como movimientos interest_paid de la tarjeta (sube su deuda). Idempotente por (plan, cuota); atómico; con los permisos de quien llama.';

revoke all on function public.post_installment_interest(uuid, jsonb) from public, anon;
grant execute on function public.post_installment_interest(uuid, jsonb) to authenticated;
