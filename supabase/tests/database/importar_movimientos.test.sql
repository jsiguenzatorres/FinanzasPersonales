-- ===========================================================================
-- NovaCashtera — Pruebas (pgTAP): importar movimientos desde CSV
-- ===========================================================================
-- Repite, con la sesión del usuario, las escrituras de `lib/import/actions.ts`
-- para comprobar que los triggers dejan los saldos donde deben quedar.
-- Se ejecutan con `supabase test db`. Todo corre dentro de una transacción que
-- termina en ROLLBACK: no deja datos.
-- ===========================================================================

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0a00000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ana@test.local', now(), '{"provider":"email"}', '{"display_name":"Ana"}', now(), now());

insert into public.accounts (id, user_id, name, type, balance, initial_balance, currency) values
  ('ac000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Uno', 'checking', 500, 500, 'USD');
insert into public.credit_cards (id, user_id, bank_name, card_name, credit_limit, cut_day, payment_due_day, opening_balance) values
  ('ca000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Banco Ejemplo', 'Uno', 1000, 15, 5, 200);

select set_config('request.jwt.claims',
  '{"sub":"a0a00000-0000-4000-8000-000000000001","role":"authenticated","email":"ana@test.local"}', true);
select set_config('request.jwt.claim.sub', 'a0a00000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

create function pg_temp.balances() returns text language sql as $$
  select format('%s/%s %s/%s', a.balance, a.initial_balance, c.current_balance, c.opening_balance)
    from public.accounts a, public.credit_cards c
$$;

-- ─── 1. Los movimientos mueven el saldo ─────────────────────────────────────
select lives_ok($$
  insert into public.transactions (user_id, account_id, card_id, kind, amount, currency, transaction_date, capture_source, reference) values
    ('a0a00000-0000-4000-8000-000000000001', 'ac000000-0000-4000-8000-000000000001', null, 'expense', 30.10, 'USD', '2026-12-01', 'csv_import', 'csv:x'),
    ('a0a00000-0000-4000-8000-000000000001', 'ac000000-0000-4000-8000-000000000001', null, 'income', 100, 'USD', '2026-12-02', 'csv_import', 'csv:x'),
    ('a0a00000-0000-4000-8000-000000000001', null, 'ca000000-0000-4000-8000-000000000001', 'cc_charge', 45, 'USD', '2026-12-03', 'csv_import', 'csv:x')
$$, 'Gasto, ingreso y compra con tarjeta entran juntos');
select is(pg_temp.balances(), '569.90/500.00 245.00/200.00', 'La cuenta y la tarjeta se mueven');

-- ─── 2. «Dejar el saldo como está» ──────────────────────────────────────────
update public.accounts set balance = balance - 69.90, initial_balance = initial_balance - 69.90, version = version + 1;
update public.credit_cards set opening_balance = opening_balance - 45;
select is(pg_temp.balances(), '500.00/430.10 200.00/155.00',
          'El saldo vuelve a lo que era y el inicial absorbe la diferencia');

-- ─── 3. Deshacer ────────────────────────────────────────────────────────────
update public.transactions set deleted_at = now() where reference = 'csv:x' and deleted_at is null;
update public.accounts set balance = balance + 69.90, initial_balance = initial_balance + 69.90, version = version + 1;
update public.credit_cards set opening_balance = opening_balance + 45;
select is(pg_temp.balances(), '500.00/500.00 200.00/200.00', 'Deshacer deja todo como antes de importar');

select * from finish();
rollback;
