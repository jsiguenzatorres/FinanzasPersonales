-- ===========================================================================
-- NovaCashtera — Compras a cuotas sin intereses con tarjeta de crédito (MOD-15)
-- ===========================================================================
-- Un banco puede ofrecer «tasa 0»: una compra de $90 se paga en 3 cuotas de $30
-- sin intereses. El banco RESERVA el monto completo en el cupo de la tarjeta
-- desde el primer día, pero solo cobra cada cuota en su corte.
--
-- Qué se guarda aquí: el acuerdo (cuántas cuotas, de cuánto, desde qué corte).
-- Qué NO se guarda: las cuotas ya cobradas. Se calculan en la app a partir de los
-- cortes de la tarjeta desde first_billing_date (función pura con pruebas), así no
-- hay filas que mantener al pasar cada corte ni que se desincronicen.
--
--   · El cargo (transactions, kind cc_charge) se registra UNA vez por el total:
--     current_balance de la tarjeta sube por el total, y por eso el cupo disponible
--     y la utilización ya reflejan la reserva del banco.
--   · «Exigible ahora» (lo que de verdad cobra el banco en el próximo pago) =
--     current_balance − cuotas aún no facturadas × installment_amount. Lo usan el
--     pago sin intereses, el pago mínimo, el calendario y las alertas.
--   · No se usan gastos recurrentes para esto: contarían el gasto varias veces.
--   · La última cuota absorbe el redondeo (100 en 3 cuotas: 33.33, 33.33, 33.34).
--   · Un préstamo familiar con «compra con tarjeta para el familiar» sigue siendo
--     un préstamo por el TOTAL; el plan se enlaza por la misma transacción.
--   · Si se anula o se reembolsa la compra, el plan se cancela (status).
-- ===========================================================================

create table public.cc_installment_plans (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.users(id) on delete cascade,
  card_id             uuid not null references public.credit_cards(id) on delete cascade,
  transaction_id      uuid references public.transactions(id) on delete set null,

  description         text not null,
  total_amount        numeric(15,2) not null check (total_amount > 0),
  installments_count  smallint not null check (installments_count between 2 and 120),
  installment_amount  numeric(15,2) not null check (installment_amount > 0),
  interest_rate_annual numeric(7,4) not null default 0 check (interest_rate_annual >= 0),
  first_billing_date  date not null,
  status              text not null default 'active'
    check (status in ('active', 'completed', 'cancelled')),

  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint chk_plan_description check (char_length(btrim(description)) between 1 and 120),
  -- La cuota es el total entre las cuotas redondeado a centavos; la última absorbe la diferencia.
  constraint chk_plan_amounts check (
    abs(total_amount - installment_amount * installments_count) <= installments_count * 0.01
  )
);

create unique index uq_plan_transaction
  on public.cc_installment_plans (transaction_id)
  where transaction_id is not null;
create index idx_plan_user_status
  on public.cc_installment_plans (user_id, status);
create index idx_plan_card_active
  on public.cc_installment_plans (card_id)
  where status = 'active';

create trigger trg_plan_updated_at
  before update on public.cc_installment_plans
  for each row execute function public.set_updated_at();

-- Solo tarjetas de crédito, y la compra tiene que ser visible para quien escribe.
-- (transactions es una tabla que se comparte en espacios colaborativos, por eso no
-- entra en las guardas «mismo dueño»; aquí se exige que RLS la deje ver.)
create or replace function public.enforce_installment_plan_refs()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_type text;
begin
  select c.card_type into v_type from public.credit_cards c where c.id = new.card_id;
  if v_type is null then
    raise exception 'La tarjeta no existe o no es tuya'
      using errcode = '23503';
  end if;
  if v_type <> 'credit' then
    raise exception 'Las compras a cuotas solo aplican a tarjetas de crédito'
      using errcode = '23514';
  end if;

  if new.transaction_id is not null
     and (tg_op = 'INSERT' or new.transaction_id is distinct from old.transaction_id)
     and not exists (select 1 from public.transactions t where t.id = new.transaction_id) then
    raise exception 'La compra del plan no existe o no es tuya'
      using errcode = '23503';
  end if;

  return new;
end;
$$;

comment on function public.enforce_installment_plan_refs() is
  'Trigger BEFORE INSERT/UPDATE en cc_installment_plans: tarjeta de crédito y compra visible para quien escribe.';

create trigger trg_plan_refs
  before insert or update on public.cc_installment_plans
  for each row execute function public.enforce_installment_plan_refs();

alter table public.cc_installment_plans enable row level security;

create policy "cc_plan_owner" on public.cc_installment_plans
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

comment on table public.cc_installment_plans is
  'Compras a cuotas sin intereses con tarjeta de crédito. Las cuotas ya facturadas se calculan en la app a partir de los cortes desde first_billing_date.';
comment on column public.cc_installment_plans.first_billing_date is
  'Fecha del corte en que se factura la primera cuota (editable; por defecto, el próximo corte de la tarjeta).';
comment on column public.cc_installment_plans.interest_rate_annual is
  'Reservado: 0 para cuotas sin intereses. La app actual solo crea planes sin intereses.';
