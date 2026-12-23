-- ===========================================================================
-- FlowFinance — Portal del deudor: solo lo necesario, por una función
-- ===========================================================================
-- Problema (20261013010000_debtor_portal.sql): para que el deudor viera su
-- estado de cuenta se le dieron políticas SELECT directas sobre family_loans,
-- family_loan_payments, loan_portfolio, loan_payments y public.users. RLS
-- filtra FILAS, no columnas: la pantalla pide pocas columnas, pero cualquier
-- deudor con sesión puede llamar a la API REST de Supabase con su propio token
-- y leer la fila completa:
--   · del préstamo: notas privadas, cuentas/tarjetas de origen, evidencia,
--     transaction_id, tasa/IRR/amortización completa, teléfono, etc.
--   · de QUIEN LE PRESTÓ (public.users): correo, teléfono, tax_id, fecha de
--     nacimiento, ocupación, ingreso estimado, plan, flow_score…
--
-- Solución: se eliminan esas cinco políticas y el portal lee por una única
-- función SECURITY DEFINER que devuelve SOLO los campos que el portal muestra,
-- en un jsonb. Así la frontera de seguridad es la función (columnas fijas), no
-- la pantalla.
--
-- Efecto lateral corregido: con las políticas anteriores, un usuario normal que
-- además figuraba como deudor de otro veía filas ajenas al consultar sus propias
-- tablas sin filtrar por user_id.
-- ===========================================================================

-- ─── 1. Quitar las políticas anchas ─────────────────────────────────────────
drop policy if exists "family_loans_debtor_select"         on public.family_loans;
drop policy if exists "family_loan_payments_debtor_select" on public.family_loan_payments;
drop policy if exists "loan_portfolio_debtor_select"       on public.loan_portfolio;
drop policy if exists "loan_payments_debtor_select"        on public.loan_payments;
drop policy if exists "users_select_by_debtor"             on public.users;

-- ─── 2. Función del portal ──────────────────────────────────────────────────
-- Identifica al deudor por el correo CONFIRMADO de su cuenta en auth.users (no
-- por el del JWT ni por public.users.email, que el usuario puede editar) y lo
-- compara con los correos ya normalizados (20261223120000).
--
-- Forma de la respuesta:
--   { "email": "...",
--     "family_loans":    [ { id, lender_name, original_amount, balance, currency,
--                           delivery_date, agreed_payment_date, status,
--                           payments: [ { id, amount, resulting_balance, paid_at } ] } ],
--     "portfolio_loans": [ { id, lender_name, principal, currency,
--                            interest_rate_monthly, interest_type, term_months,
--                            start_date, payment_day, monthly_payment,
--                            total_to_collect, balance_pending, status,
--                            payments: [ { id, amount, balance_after,
--                                          payment_date, installment_number } ] } ] }
--
-- Nunca se devuelven ids del titular, su correo, su teléfono ni su perfil: solo
-- el nombre con el que se presenta (display_name).
create or replace function public.portal_get_statement()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
begin
  if v_uid is not null then
    select lower(btrim(u.email))
      into v_email
      from auth.users u
     where u.id = v_uid
       and u.email_confirmed_at is not null;
  end if;

  if v_email is null or v_email = '' then
    return jsonb_build_object(
      'email', null,
      'family_loans', '[]'::jsonb,
      'portfolio_loans', '[]'::jsonb
    );
  end if;

  return jsonb_build_object(
    'email', v_email,

    'family_loans', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id',                  fl.id,
          'lender_name',         coalesce(nullif(btrim(lu.display_name), ''), 'Préstamo'),
          'original_amount',     fl.original_amount,
          'balance',             fl.balance,
          'currency',            fl.currency,
          'delivery_date',       fl.delivery_date,
          'agreed_payment_date', fl.agreed_payment_date,
          'status',              fl.status,
          'payments', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id',                p.id,
                'amount',            p.amount,
                'resulting_balance', p.resulting_balance,
                'paid_at',           p.paid_at
              )
              order by p.paid_at desc, p.created_at desc
            )
            from public.family_loan_payments p
            where p.loan_id = fl.id
          ), '[]'::jsonb)
        )
        order by fl.delivery_date desc, fl.created_at desc
      )
      from public.family_loans fl
      left join public.users lu on lu.id = fl.user_id
      where fl.person_email = v_email
    ), '[]'::jsonb),

    'portfolio_loans', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id',                    lp.id,
          'lender_name',           coalesce(nullif(btrim(lu.display_name), ''), 'Préstamo'),
          'principal',             lp.principal,
          'currency',              lp.currency,
          'interest_rate_monthly', lp.interest_rate_monthly,
          'interest_type',         lp.interest_type,
          'term_months',           lp.term_months,
          'start_date',            lp.start_date,
          'payment_day',           lp.payment_day,
          'monthly_payment',       lp.monthly_payment,
          'total_to_collect',      lp.total_to_collect,
          'balance_pending',       lp.balance_pending,
          'status',                lp.status,
          'payments', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id',                 p.id,
                'amount',             p.amount,
                'balance_after',      p.balance_after,
                'payment_date',       p.payment_date,
                'installment_number', p.installment_number
              )
              order by p.payment_date desc, p.created_at desc
            )
            from public.loan_payments p
            where p.loan_id = lp.id
          ), '[]'::jsonb)
        )
        order by lp.start_date desc, lp.created_at desc
      )
      from public.loan_portfolio lp
      left join public.users lu on lu.id = lp.user_id
      where lp.borrower_email = v_email
        and lp.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.portal_get_statement() is
  'Estado de cuenta del deudor autenticado (por correo confirmado). Devuelve solo campos aptos para mostrar; reemplaza las políticas SELECT por correo del portal.';

-- Supabase da EXECUTE por defecto a anon y authenticated en funciones nuevas
-- de public: se cierra a anon y se deja solo a usuarios con sesión.
revoke all on function public.portal_get_statement() from public, anon;
grant execute on function public.portal_get_statement() to authenticated;
