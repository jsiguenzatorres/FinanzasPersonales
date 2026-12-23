-- ===========================================================================
-- NovaCashtera — Tarjetas de débito y saldo inicial de las de crédito (MOD-15)
-- ===========================================================================
-- Hasta ahora toda tarjeta era de crédito: límite, día de corte y día de pago
-- obligatorios y un «saldo actual» escrito a mano. Cambios:
--
--  1. card_type: 'credit' (todas las existentes) o 'debit'.
--       · Crédito: exige límite, día de corte y día de pago. Sin cuenta de débito.
--       · Débito: exige una cuenta bancaria asociada (debit_account_id), NO tiene
--         límite ni cortes ni saldo propio: su saldo es el de la cuenta. Un gasto
--         con tarjeta de débito se guarda como 'expense' con account_id (la cuenta
--         asociada) y card_id: el trigger de cuentas ya descuenta el dinero y el
--         de tarjetas de crédito lo ignora.
--       · credit_cards.account_id (la «cuenta espejo» opcional del crédito, con
--         ON DELETE SET NULL) no se reutiliza: una cuenta de débito obligatoria no
--         puede borrarse en silencio, así que va en una columna aparte.
--
--  2. opening_balance: la deuda que ya tenía la tarjeta antes de registrar sus
--     movimientos. El saldo actual = opening_balance + movimientos de la tarjeta
--     (cargos, avances, intereses, comisiones − pagos, reembolsos). El saldo sigue
--     guardándose en current_balance, mantenido por el trigger de transacciones;
--     lo nuevo es que la app deja de pedir «saldo actual» y pide el saldo inicial.
--       · Las tarjetas que ya existen: opening_balance se deduce de sus datos de
--         modo que NINGÚN saldo cambia (current_balance − movimientos registrados).
--       · Compatibilidad con la app actual: si escribe current_balance al crear o
--         editar una tarjeta, el trigger ajusta opening_balance en consecuencia.
--
--  3. Los pasivos del patrimonio neto cuentan solo tarjetas de crédito.
-- ===========================================================================

alter table public.credit_cards
  add column card_type        text not null default 'credit'
    check (card_type in ('credit', 'debit')),
  add column debit_account_id uuid references public.accounts(id),
  add column opening_balance  numeric(15,2) not null default 0;

alter table public.credit_cards
  alter column credit_limit    drop not null,
  alter column cut_day         drop not null,
  alter column payment_due_day drop not null;

-- ─── Saldo inicial de las tarjetas que ya existen ───────────────────────────
-- (antes de crear el trigger de sincronización: aquí current_balance no debe moverse)
update public.credit_cards c
   set opening_balance = c.current_balance - coalesce((
         select sum(public.cc_balance_delta(t.kind, t.amount))
           from public.transactions t
          where t.card_id = c.id
            and t.status in ('cleared', 'reconciled')
            and t.deleted_at is null
       ), 0);

alter table public.credit_cards
  add constraint chk_card_type_fields check (
    (card_type = 'credit'
       and credit_limit is not null and cut_day is not null and payment_due_day is not null
       and debit_account_id is null)
    or
    (card_type = 'debit'
       and debit_account_id is not null
       and credit_limit is null and cut_day is null and payment_due_day is null
       and current_balance = 0 and opening_balance = 0)
  );

comment on constraint chk_card_type_fields on public.credit_cards is
  'Crédito: límite, corte y pago obligatorios y sin cuenta de débito. Débito: cuenta asociada obligatoria y sin límite, cortes ni saldo propio.';

create index idx_cc_debit_account on public.credit_cards (debit_account_id) where debit_account_id is not null;

comment on column public.credit_cards.card_type is 'credit = tarjeta de crédito · debit = tarjeta de débito asociada a una cuenta.';
comment on column public.credit_cards.debit_account_id is 'Cuenta bancaria de la que sale el dinero de una tarjeta de débito (obligatoria solo en débito).';
comment on column public.credit_cards.opening_balance is 'Deuda que ya tenía la tarjeta al registrarla. current_balance = opening_balance + movimientos de la tarjeta.';

-- ─── Saldo actual = saldo inicial + movimientos ──────────────────────────────
create or replace function public.sync_card_opening_balance()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- Una tarjeta nueva no tiene movimientos: su saldo es el inicial. Acepta que la app
    -- escriba cualquiera de los dos campos.
    if new.opening_balance <> 0 then
      new.current_balance := new.opening_balance;
    elsif new.current_balance <> 0 then
      new.opening_balance := new.current_balance;
    end if;
    return new;
  end if;

  if new.opening_balance is distinct from old.opening_balance then
    -- Corrigieron el saldo inicial: el saldo actual se mueve lo mismo.
    if new.current_balance is not distinct from old.current_balance then
      new.current_balance := old.current_balance + (new.opening_balance - old.opening_balance);
    end if;
  elsif new.current_balance is distinct from old.current_balance and pg_trigger_depth() = 1 then
    -- Alguien escribió el saldo actual a mano (la app anterior): se absorbe en el saldo inicial.
    -- Con profundidad > 1 el cambio viene del trigger de transacciones y no se toca.
    new.opening_balance := old.opening_balance + (new.current_balance - old.current_balance);
  end if;
  return new;
end;
$$;

comment on function public.sync_card_opening_balance() is
  'Trigger BEFORE INSERT/UPDATE en credit_cards: mantiene current_balance = opening_balance + movimientos. Un cambio manual de current_balance se absorbe en opening_balance.';

create trigger trg_credit_cards_sync_opening
  before insert or update on public.credit_cards
  for each row execute function public.sync_card_opening_balance();

-- ─── El trigger de transacciones ignora las tarjetas de débito ───────────────
create or replace function public.update_credit_card_balance()
returns trigger
language plpgsql
as $$
declare
  v_old_delta numeric(15,2) := 0;
  v_new_delta numeric(15,2) := 0;
begin
  if TG_OP in ('UPDATE', 'DELETE') then
    if OLD.card_id is not null and OLD.status in ('cleared', 'reconciled') and OLD.deleted_at is null then
      v_old_delta := public.cc_balance_delta(OLD.kind, OLD.amount);
      update public.credit_cards
         set current_balance = current_balance - v_old_delta
       where id = OLD.card_id and card_type = 'credit';
    end if;
  end if;

  if TG_OP in ('INSERT', 'UPDATE') then
    if NEW.card_id is not null and NEW.status in ('cleared', 'reconciled') and NEW.deleted_at is null then
      v_new_delta := public.cc_balance_delta(NEW.kind, NEW.amount);
      update public.credit_cards
         set current_balance = current_balance + v_new_delta
       where id = NEW.card_id and card_type = 'credit';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

comment on function public.update_credit_card_balance() is
  'Trigger AFTER INSERT/UPDATE/DELETE en transactions: mantiene credit_cards.current_balance sincronizado (solo tarjetas de crédito).';

-- ─── Reglas de los movimientos con tarjeta de débito ─────────────────────────
-- Un gasto con débito sale de la cuenta asociada y no genera cargos, avances,
-- pagos ni intereses de tarjeta de crédito.
create or replace function public.enforce_debit_card_transactions()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_type text;
  v_acct uuid;
begin
  if new.card_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.card_id    is not distinct from old.card_id
     and new.kind       is not distinct from old.kind
     and new.account_id is not distinct from old.account_id then
    return new;
  end if;

  select c.card_type, c.debit_account_id into v_type, v_acct
    from public.credit_cards c
   where c.id = new.card_id;

  if v_type = 'debit' then
    if new.kind in ('cc_charge', 'cc_cash_advance', 'cc_payment', 'interest_paid') then
      raise exception 'Una tarjeta de débito no tiene cargos, pagos ni intereses de crédito: registra el gasto con su cuenta'
        using errcode = '23514';
    end if;
    if new.account_id is distinct from v_acct then
      raise exception 'Un movimiento con tarjeta de débito debe salir de la cuenta asociada a la tarjeta'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

comment on function public.enforce_debit_card_transactions() is
  'Trigger BEFORE INSERT/UPDATE en transactions: con una tarjeta de débito, el movimiento usa la cuenta asociada y no es un cargo/pago de crédito.';

create trigger trg_transactions_debit_card
  before insert or update on public.transactions
  for each row execute function public.enforce_debit_card_transactions();

-- ─── Patrimonio neto: solo las tarjetas de crédito son un pasivo ─────────────
-- Misma vista que 20260720150000 con un único cambio: liabilities_cc filtra card_type = 'credit'.
create or replace view public.v_net_worth_current
with (security_invoker = true)
as
with assets_accounts as (
  select coalesce(sum(public.to_base_currency(balance, currency, user_id, current_date)), 0) as val
    from public.accounts
   where user_id = auth.uid()
     and is_included_in_net_worth = true
     and is_archived = false
     and type <> 'credit_card'
     and balance > 0
),
liabilities_overdrafts as (
  select coalesce(sum(public.to_base_currency(-balance, currency, user_id, current_date)), 0) as val
    from public.accounts
   where user_id = auth.uid()
     and is_included_in_net_worth = true
     and is_archived = false
     and type <> 'credit_card'
     and balance < 0
),
liabilities_cc as (
  select coalesce(sum(public.to_base_currency(current_balance, currency, user_id, current_date)), 0) as val
    from public.credit_cards
   where user_id = auth.uid()
     and status = 'active'
     and card_type = 'credit'
     and current_balance > 0
),
assets_manual as (
  select coalesce(sum(public.to_base_currency(value, currency, user_id, current_date)), 0) as val
    from public.manual_assets
   where user_id = auth.uid()
     and is_active = true
),
liabilities_manual as (
  select coalesce(sum(public.to_base_currency(amount, currency, user_id, current_date)), 0) as val
    from public.manual_liabilities
   where user_id = auth.uid()
     and is_active = true
),
assets_investments as (
  select coalesce(sum(public.to_base_currency(coalesce(current_value, 0), currency, user_id, current_date)), 0) as val
    from public.investments
   where user_id = auth.uid()
     and is_active = true
),
assets_receivables as (
  select coalesce(sum(public.to_base_currency(balance, currency, user_id, current_date)), 0) as val
    from public.family_loans
   where user_id = auth.uid()
     and status = 'active'
),
assets_loan_portfolio as (
  select coalesce(sum(public.to_base_currency(balance_pending, currency, user_id, current_date)), 0) as val
    from public.loan_portfolio
   where user_id = auth.uid()
     and status = 'active'
     and deleted_at is null
),
liabilities_debts as (
  select coalesce(sum(public.to_base_currency(current_balance, currency, user_id, current_date)), 0) as val
    from public.debts
   where user_id = auth.uid()
     and status = 'active'
     and deleted_at is null
)
select
  auth.uid() as user_id,
  (select currency_default from public.users where id = auth.uid()) as currency,
  (assets_accounts.val + assets_manual.val + assets_investments.val
    + assets_receivables.val + assets_loan_portfolio.val) as total_assets,
  (liabilities_overdrafts.val + liabilities_cc.val + liabilities_manual.val + liabilities_debts.val) as total_liabilities,
  (assets_accounts.val + assets_manual.val + assets_investments.val
    + assets_receivables.val + assets_loan_portfolio.val)
    - (liabilities_overdrafts.val + liabilities_cc.val + liabilities_manual.val + liabilities_debts.val) as net_worth,
  jsonb_build_object(
    'cash', assets_accounts.val,
    'manual', assets_manual.val,
    'investments', assets_investments.val,
    'receivables', assets_receivables.val + assets_loan_portfolio.val
  ) as assets_breakdown,
  jsonb_build_object(
    'credit_cards', liabilities_cc.val,
    'overdrafts', liabilities_overdrafts.val,
    'manual', liabilities_manual.val,
    'personal_debts', liabilities_debts.val
  ) as liabilities_breakdown
from assets_accounts, liabilities_overdrafts, liabilities_cc, assets_manual, liabilities_manual,
     assets_investments, assets_receivables, assets_loan_portfolio, liabilities_debts;

comment on view public.v_net_worth_current is
  'Patrimonio neto en vivo del usuario autenticado. Cobertura: accounts + credit_cards de crédito (las de débito no son pasivo; su dinero ya está en la cuenta) + '
  'manual_assets + manual_liabilities + investments (MOD-07) + family_loans y loan_portfolio '
  'como cuentas por cobrar (MOD-13, MOD-14) + debts como pasivo personal (MOD-16, excluye '
  'tarjetas — esas van en credit_cards para no duplicar).';
