-- ===========================================================================
-- FlowFinance — Pruebas de aislamiento entre usuarios (pgTAP)
-- ===========================================================================
-- Se ejecutan con `supabase test db` (CI: job "SQL migrations syntax check").
-- Todo corre dentro de una transacción que termina en ROLLBACK: no deja datos.
--
-- Personajes (todos con dominio @test.local):
--   Alice       titular con perfil; presta dinero.
--   Bob         usuario normal con perfil; ajeno a casi todo… salvo que Alice
--               también le prestó a él (es deudor de Alice).
--   María       deudora sin cuenta de FlowFinance (invitada del portal), correo confirmado.
--   Pendiente   deudora con correo SIN confirmar.
--
-- Cómo se "inicia sesión": se fija el JWT en los ajustes de la sesión y se cambia
-- al rol `authenticated`/`anon`, igual que hace PostgREST. Las tablas se ven
-- entonces con RLS aplicado.
-- ===========================================================================

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

-- ─── Ayudas (solo viven durante esta prueba) ─────────────────────────────────
create function pg_temp.act_as(p_uid uuid, p_email text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'email', p_email)::text, true);
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.email', p_email, true);
end $$;

create function pg_temp.act_as_anon() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('request.jwt.claim.email', '', true);
end $$;

-- Filas que el rol actual puede ver. Sin permiso sobre la tabla = 0 filas visibles.
create function pg_temp.visible_rows(p_table regclass) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from %s', p_table) into n;
  return n;
exception when insufficient_privilege then
  return 0;
end $$;

-- ─── Datos de prueba (como superusuario: sin RLS) ────────────────────────────
-- ids: a11ce = Alice · b0b = Bob · ba51a = María · dead = Pendiente
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a11ce000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'alice@test.local', now(), '{"provider":"email"}', '{"display_name":"Alice Prestamista"}', now(), now()),
  ('b0b00000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'bob@test.local', now(), '{"provider":"email"}', '{"display_name":"Bob Otro"}', now(), now()),
  ('ba51a000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'maria@test.local', now(), '{"provider":"email"}', '{"portal_guest":"true"}', now(), now()),
  ('dead0000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'pendiente@test.local', null, '{"provider":"email"}', '{"portal_guest":"true"}', now(), now());

insert into public.accounts (id, user_id, name, type) values
  ('a0000000-0000-4000-8000-0000000000a1', 'a11ce000-0000-4000-8000-000000000001', 'Cuenta de Alice', 'checking'),
  ('a0000000-0000-4000-8000-0000000000b1', 'b0b00000-0000-4000-8000-000000000002', 'Cuenta de Bob', 'checking');

-- Los correos se escriben a propósito con mayúsculas y espacios: el trigger debe normalizarlos.
insert into public.family_loans (id, user_id, person_name, person_email, original_amount, balance, currency,
                                 delivery_date, delivery_method, origin_account_id, agreed_payment_date, notes) values
  ('f1000000-0000-4000-8000-000000000001', 'a11ce000-0000-4000-8000-000000000001', 'María', '  Maria@Test.Local ',
   100, 60, 'USD', '2026-10-01', 'cash', 'a0000000-0000-4000-8000-0000000000a1', '2026-12-31', 'NOTA PRIVADA DE ALICE'),
  ('f1000000-0000-4000-8000-000000000002', 'a11ce000-0000-4000-8000-000000000001', 'Pendiente', 'Pendiente@Test.Local',
   50, 50, 'USD', '2026-10-01', 'cash', 'a0000000-0000-4000-8000-0000000000a1', null, 'otra nota privada'),
  ('f1000000-0000-4000-8000-000000000003', 'a11ce000-0000-4000-8000-000000000001', 'Temporal', 'temp@test.local',
   10, 10, 'USD', '2026-10-01', 'cash', 'a0000000-0000-4000-8000-0000000000a1', null, null),
  ('f1000000-0000-4000-8000-000000000004', 'a11ce000-0000-4000-8000-000000000001', 'Bob', 'BOB@test.local',
   20, 20, 'USD', '2026-10-01', 'cash', 'a0000000-0000-4000-8000-0000000000a1', null, 'NOTA PRIVADA SOBRE BOB');

insert into public.family_loan_payments (user_id, loan_id, amount, resulting_balance, paid_at, notes) values
  ('a11ce000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001', 40, 60, '2026-11-01', 'NOTA PRIVADA DE PAGO');

insert into public.loan_portfolio (id, user_id, borrower_name, borrower_email, principal, interest_rate_monthly,
                                   term_months, start_date, payment_day, monthly_payment, total_to_collect,
                                   balance_pending, notes) values
  ('c0000000-0000-4000-8000-000000000001', 'a11ce000-0000-4000-8000-000000000001', 'María', ' MARIA@test.local',
   1000, 2.5, 12, '2026-09-01', 5, 95.83, 1150, 900, 'NOTA PRIVADA DE CARTERA');

insert into public.loan_payments (user_id, loan_id, installment_number, payment_date, amount,
                                  principal_portion, interest_portion, balance_after) values
  ('a11ce000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 1, '2026-10-05', 95.83, 70.83, 25, 900);

insert into storage.objects (bucket_id, name) values
  ('receipts', 'a11ce000-0000-4000-8000-000000000001/recibo-de-alice.png');

-- ─── 1. Estructura (como superusuario) ───────────────────────────────────────
select is_empty(
  $$ select c.relname
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity $$,
  'Toda tabla de public tiene RLS activado'
);

select is_empty(
  $$ select p.proname
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%') $$,
  'Toda función SECURITY DEFINER de public fija su search_path'
);

select is_empty(
  $$ select policyname from pg_policies
      where schemaname = 'public'
        and policyname in ('family_loans_debtor_select', 'family_loan_payments_debtor_select',
                           'loan_portfolio_debtor_select', 'loan_payments_debtor_select',
                           'users_select_by_debtor') $$,
  'Ya no existen las políticas anchas del portal del deudor'
);

select ok(
  not has_function_privilege('anon', 'public.portal_get_statement()', 'execute'),
  'anon no puede ejecutar portal_get_statement()'
);
select ok(
  has_function_privilege('authenticated', 'public.portal_get_statement()', 'execute'),
  'authenticated sí puede ejecutar portal_get_statement()'
);

-- ─── 2. Correos de deudores normalizados ─────────────────────────────────────
select is((select person_email from public.family_loans where id = 'f1000000-0000-4000-8000-000000000001'),
          'maria@test.local', 'family_loans: el correo se guarda en minúsculas y sin espacios (insert)');
select is((select borrower_email from public.loan_portfolio where id = 'c0000000-0000-4000-8000-000000000001'),
          'maria@test.local', 'loan_portfolio: el correo se guarda en minúsculas y sin espacios (insert)');

update public.family_loans set person_email = '  OTRO@Test.Local  ' where id = 'f1000000-0000-4000-8000-000000000003';
select is((select person_email from public.family_loans where id = 'f1000000-0000-4000-8000-000000000003'),
          'otro@test.local', 'family_loans: también se normaliza al actualizar');

update public.family_loans set person_email = '   ' where id = 'f1000000-0000-4000-8000-000000000003';
select is((select person_email from public.family_loans where id = 'f1000000-0000-4000-8000-000000000003'),
          null::text, 'un correo en blanco se guarda como NULL');

-- ─── 3. Bob (usuario normal) no ve ni toca lo de Alice ───────────────────────
reset role;
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'bob@test.local');
set local role authenticated;

select is((select count(*) from public.accounts), 1::bigint, 'Bob solo ve su propia cuenta');
select is((select count(*) from public.accounts where user_id = 'a11ce000-0000-4000-8000-000000000001'),
          0::bigint, 'Bob no ve cuentas de Alice');
select is((select count(*) from public.users), 1::bigint, 'Bob solo ve su propio perfil');
select is((select count(*) from public.users where id = 'a11ce000-0000-4000-8000-000000000001'),
          0::bigint, 'Bob no ve el perfil de Alice, aunque ella le prestó dinero');

select is((select count(*) from public.family_loans), 0::bigint,
          'Bob no lee family_loans por la API: ni siquiera el préstamo que Alice le hizo a él');
select is((select count(*) from public.family_loan_payments), 0::bigint, 'Bob no lee family_loan_payments');
select is((select count(*) from public.loan_portfolio), 0::bigint, 'Bob no lee loan_portfolio');
select is((select count(*) from public.loan_payments), 0::bigint, 'Bob no lee loan_payments');

select throws_ok(
  $$ insert into public.accounts (user_id, name, type)
     values ('a11ce000-0000-4000-8000-000000000001', 'intruso', 'checking') $$,
  '42501', null, 'Bob no puede crear una cuenta a nombre de Alice'
);

update public.accounts set name = 'hackeada' where id = 'a0000000-0000-4000-8000-0000000000a1';
update public.users set display_name = 'hackeada' where id = 'a11ce000-0000-4000-8000-000000000001';
delete from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1';

-- Archivos: carpeta por usuario
select is((select count(*) from storage.objects where bucket_id = 'receipts'), 0::bigint,
          'Bob no ve los recibos de Alice');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('receipts', 'a11ce000-0000-4000-8000-000000000001/plantado-por-bob.png') $$,
  '42501', null, 'Bob no puede subir archivos a la carpeta de Alice'
);

reset role;
select is((select name from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1'),
          'Cuenta de Alice', 'Bob no pudo renombrar la cuenta de Alice');
select is((select display_name from public.users where id = 'a11ce000-0000-4000-8000-000000000001'),
          'Alice Prestamista', 'Bob no pudo cambiar el perfil de Alice');
select ok(exists (select 1 from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1'),
          'Bob no pudo borrar la cuenta de Alice');

-- ─── 4. Alice ve lo suyo y no puede autopromoverse ───────────────────────────
select pg_temp.act_as('a11ce000-0000-4000-8000-000000000001', 'alice@test.local');
set local role authenticated;

select is((select count(*) from public.accounts), 1::bigint, 'Alice ve su cuenta y no la de Bob');
select is((select count(*) from public.family_loans), 4::bigint, 'Alice ve sus 4 préstamos familiares');
select is((select count(*) from public.loan_portfolio), 1::bigint, 'Alice ve su préstamo de cartera');
select is((select count(*) from storage.objects where bucket_id = 'receipts'), 1::bigint, 'Alice ve su recibo');

update public.users set plan = 'pro', is_superadmin = true where id = 'a11ce000-0000-4000-8000-000000000001';

reset role;
select is((select plan::text from public.users where id = 'a11ce000-0000-4000-8000-000000000001'),
          'free', 'Alice no puede subirse el plan desde la API');
select is((select is_superadmin from public.users where id = 'a11ce000-0000-4000-8000-000000000001'),
          false, 'Alice no puede hacerse superadministradora desde la API');

-- ─── 5. María: deudora invitada, correo confirmado ───────────────────────────
reset role;
select pg_temp.act_as('ba51a000-0000-4000-8000-000000000003', 'maria@test.local');
set local role authenticated;

select is((select count(*) from public.family_loans), 0::bigint, 'María no puede leer la tabla family_loans');
select is((select count(*) from public.family_loan_payments), 0::bigint, 'María no puede leer family_loan_payments');
select is((select count(*) from public.loan_portfolio), 0::bigint, 'María no puede leer loan_portfolio');
select is((select count(*) from public.loan_payments), 0::bigint, 'María no puede leer loan_payments');
select is((select count(*) from public.users), 0::bigint, 'María no puede leer perfiles de usuarios (tampoco el de Alice)');

select set_config('test.maria', public.portal_get_statement()::text, true);

select is(current_setting('test.maria')::jsonb ->> 'email', 'maria@test.local',
          'el estado de cuenta se identifica por el correo confirmado de la sesión');
select is(jsonb_array_length(current_setting('test.maria')::jsonb -> 'family_loans'), 1,
          'María ve su préstamo familiar aunque Alice escribió su correo con mayúsculas y espacios');
select is(jsonb_array_length(current_setting('test.maria')::jsonb -> 'portfolio_loans'), 1,
          'María ve su préstamo de cartera');
select is(current_setting('test.maria')::jsonb -> 'family_loans' -> 0 ->> 'lender_name', 'Alice Prestamista',
          've el nombre de quien le prestó');
select is(jsonb_array_length(current_setting('test.maria')::jsonb -> 'family_loans' -> 0 -> 'payments'), 1,
          've los pagos de su préstamo familiar');
select is(jsonb_array_length(current_setting('test.maria')::jsonb -> 'portfolio_loans' -> 0 -> 'payments'), 1,
          've los pagos de su préstamo de cartera');

-- Lista cerrada de campos: si alguien agrega una columna a la función, esta prueba obliga a decidirlo.
select is(
  (select array_agg(k order by k collate "C")
     from jsonb_object_keys(current_setting('test.maria')::jsonb -> 'family_loans' -> 0) k),
  array['agreed_payment_date', 'balance', 'currency', 'delivery_date', 'id', 'lender_name',
        'original_amount', 'payments', 'status'],
  'el préstamo familiar solo expone los campos previstos'
);
select is(
  (select array_agg(k order by k collate "C")
     from jsonb_object_keys(current_setting('test.maria')::jsonb -> 'family_loans' -> 0 -> 'payments' -> 0) k),
  array['amount', 'id', 'paid_at', 'resulting_balance'],
  'los pagos familiares solo exponen los campos previstos'
);
select is(
  (select array_agg(k order by k collate "C")
     from jsonb_object_keys(current_setting('test.maria')::jsonb -> 'portfolio_loans' -> 0) k),
  array['balance_pending', 'currency', 'id', 'interest_rate_monthly', 'interest_type', 'lender_name',
        'monthly_payment', 'payment_day', 'payments', 'principal', 'start_date', 'status',
        'term_months', 'total_to_collect'],
  'el préstamo de cartera solo expone los campos previstos'
);
select is(
  (select array_agg(k order by k collate "C")
     from jsonb_object_keys(current_setting('test.maria')::jsonb -> 'portfolio_loans' -> 0 -> 'payments' -> 0) k),
  array['amount', 'balance_after', 'id', 'installment_number', 'payment_date'],
  'los pagos de cartera solo exponen los campos previstos'
);

select is(position('NOTA PRIVADA' in current_setting('test.maria')), 0,
          'el estado de cuenta no incluye notas privadas de Alice');
select is(position('alice@test.local' in current_setting('test.maria')), 0,
          'el estado de cuenta no incluye el correo de Alice');
select is(position('a11ce000' in current_setting('test.maria')), 0,
          'el estado de cuenta no incluye el identificador de Alice');

-- ─── 6. Pendiente: correo sin confirmar ──────────────────────────────────────
reset role;
select pg_temp.act_as('dead0000-0000-4000-8000-000000000004', 'pendiente@test.local');
set local role authenticated;

select is(public.portal_get_statement(),
          '{"email": null, "family_loans": [], "portfolio_loans": []}'::jsonb,
          'con el correo sin confirmar no se devuelve nada, aunque exista un préstamo con ese correo');

-- ─── 7. Bob también es deudor de Alice: ve SU préstamo, solo por la función ──
reset role;
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'bob@test.local');
set local role authenticated;

select set_config('test.bob', public.portal_get_statement()::text, true);
select is(jsonb_array_length(current_setting('test.bob')::jsonb -> 'family_loans'), 1,
          'Bob, como deudor, ve el préstamo que Alice le hizo a él');
select is(current_setting('test.bob')::jsonb -> 'family_loans' -> 0 ->> 'lender_name', 'Alice Prestamista',
          'Bob ve el nombre de Alice como prestamista');
select is(jsonb_array_length(current_setting('test.bob')::jsonb -> 'portfolio_loans'), 0,
          'Bob no ve el préstamo de cartera de María');
select is(position('NOTA PRIVADA' in current_setting('test.bob')), 0,
          'Bob no ve las notas privadas de Alice sobre él');

-- ─── 8. Sin sesión (anon) ────────────────────────────────────────────────────
reset role;
select pg_temp.act_as_anon();
set local role anon;

select throws_ok($$ select public.portal_get_statement() $$, '42501', null,
                 'anon no puede pedir un estado de cuenta');
select is(pg_temp.visible_rows('public.accounts'), 0::bigint, 'anon no ve cuentas');
select is(pg_temp.visible_rows('public.users'), 0::bigint, 'anon no ve perfiles');
select is(pg_temp.visible_rows('public.family_loans'), 0::bigint, 'anon no ve préstamos familiares');
select is(pg_temp.visible_rows('public.loan_portfolio'), 0::bigint, 'anon no ve préstamos de cartera');

reset role;
select * from finish();
rollback;
