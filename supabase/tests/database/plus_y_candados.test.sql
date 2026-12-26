-- Plus por periodos y candados en la base (20261229000000_plus_periods_and_locks.sql).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, now(), '{}',
       jsonb_build_object('display_name', email), now(), now()
  from (values ('a11ce000-0000-4000-8000-000000000001', 'alice@test.local'),
               ('b0b00000-0000-4000-8000-000000000002', 'bob@test.local'),
               ('ad000000-0000-4000-8000-000000000003', 'admin@test.local')) as u (id, email);
select set_config('request.jwt.claims', '{"role":"service_role"}', true),
       set_config('request.jwt.claim.role', 'service_role', true);
update public.users set is_superadmin = true where id = 'ad000000-0000-4000-8000-000000000003';

create function pg_temp.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';
end $$;

create function pg_temp.as_server() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'service_role', true);
end $$;

create function pg_temp.invest() returns text language sql as $$
  select $q$ insert into public.investments (user_id, name, type, quantity, avg_cost)
             values (auth.uid(), 'Fondo Ejemplo', 'stock', 1, 10) $q$;
$$;
create function pg_temp.lend() returns text language sql as $$
  select $q$ insert into public.loan_portfolio (user_id, borrower_name, principal, interest_rate_monthly, term_months,
                                                start_date, payment_day, balance_pending)
             values (auth.uid(), 'Persona Ejemplo', 100, 1, 3, date '2026-12-01', 1, 100) $q$;
$$;
create function pg_temp.spend(p_deductible boolean) returns boolean language plpgsql as $$
declare v_account uuid; v_flag boolean;
begin
  insert into public.accounts (user_id, name, type) values (auth.uid(), 'Cuenta', 'checking') returning id into v_account;
  insert into public.transactions (user_id, account_id, kind, status, amount, transaction_date, is_tax_deductible)
  values (auth.uid(), v_account, 'expense', 'cleared', 10, date '2026-12-10', p_deductible)
  returning is_tax_deductible into v_flag;
  return v_flag;
end $$;

-- ─── Candados apagados: todo como antes ─────────────────────────────────────
select pg_temp.act_as('a11ce000-0000-4000-8000-000000000001');
select is(public.plus_locks_on(), false, 'los candados nacen apagados');
select lives_ok(pg_temp.invest(), 'apagados, Gratis crea una inversión');
select is(pg_temp.spend(true), true, 'y marca un gasto de la actividad');
select lives_ok(pg_temp.lend(), 'y presta con interés');

-- ─── Nadie se da Plus desde la API ──────────────────────────────────────────
update public.users set plus_until = now() + interval '10 years' where id = auth.uid();
select is((select plus_until from public.users where id = auth.uid()), null::timestamptz,
          'Alice no puede alargarse el Plus');
select throws_ok($$ select public.add_plus_months(auth.uid(), 'transfer', 'x', 12, 39.99) $$, '42501', null,
                 'ni anotarse un pago');
select throws_ok($$ select public.grant_launch_gift() $$, '42501', null, 'ni darse el regalo');
select throws_ok(
  $$ insert into public.plan_payments (user_id, provider, reference, months, amount, covers_from, covers_until)
     values (auth.uid(), 'transfer', 'y', 1, 4.99, now(), now() + interval '1 month') $$,
  '42501', null, 'ni escribir en los pagos'
);
select throws_ok($$ update public.app_flags set enabled = false $$, '42501', null, 'ni tocar los interruptores');

-- ─── Candados encendidos ────────────────────────────────────────────────────
select pg_temp.as_server();
update public.app_flags set enabled = true where name = 'plus_locks';

select pg_temp.act_as('a11ce000-0000-4000-8000-000000000001');
select throws_ok(pg_temp.invest(), '42501', null, 'Gratis ya no crea inversiones');
select throws_ok(pg_temp.lend(), '42501', null, 'ni préstamos con interés');
select is(pg_temp.spend(true), false, 'el gasto se guarda, sin la marca de actividad');
select is(pg_temp.spend(false), false, 'un gasto normal se guarda igual');
select is((select count(*) from public.investments), 1::bigint, 'lo que ya tenía se sigue viendo');
select throws_ok($$ update public.investments set quantity = 500 $$, '42501', null, 'pero no se cambia');
select lives_ok($$ delete from public.investments $$, 'y se puede borrar');

select lives_ok(
  $$ update public.loan_portfolio set amount_collected = 40, balance_pending = 60, reminders_enabled = false $$,
  'en el préstamo que ya tenía sigue anotando abonos'
);
select throws_ok($$ update public.loan_portfolio set principal = 5000 $$, '42501', null, 'sin cambiar sus condiciones');
select lives_ok($$ update public.loan_portfolio set deleted_at = now() $$, 'lo puede borrar');
select throws_ok($$ update public.loan_portfolio set deleted_at = null $$, '42501', null, 'y no sacarlo de la papelera');

insert into public.attachments (user_id, entity_type, entity_id, storage_path, file_type)
values (auth.uid(), 'transaction', gen_random_uuid(), auth.uid()::text || '/a.pdf', 'document');
select throws_ok($$ update public.attachments set entity_type = 'tax_year' $$, '42501', null,
                 'ni convertir un archivo en documento del año');

select pg_temp.act_as('ad000000-0000-4000-8000-000000000003');
select lives_ok(pg_temp.lend(), 'el administrador no tiene candados');

-- ─── Un pago abre, suma y no se repite ──────────────────────────────────────
select pg_temp.as_server();
select ok(public.add_plus_months('a11ce000-0000-4000-8000-000000000001', 'transfer', 'ref-1', 1, 4.99) > now(),
          'un pago de un mes deja Plus hacia adelante');
select is(public.add_plus_months('a11ce000-0000-4000-8000-000000000001', 'transfer', 'ref-1', 1, 4.99),
          (select plus_until from public.users where id = 'a11ce000-0000-4000-8000-000000000001'),
          'el mismo aviso repetido no suma');
select is(public.add_plus_months('a11ce000-0000-4000-8000-000000000001', 'bitcoin', 'ref-2', 12, 39.99),
          (((now() at time zone 'America/El_Salvador') + interval '1 month' + interval '12 months')
             at time zone 'America/El_Salvador'), 'otro pago se suma al final');
select throws_ok(
  $$ select public.add_plus_months('a11ce000-0000-4000-8000-000000000001', 'transfer', 'ref-1', 12, 39.99) $$,
  '23505', null, 'una referencia repetida con otro plazo avisa en vez de perderse'
);
select throws_ok(
  $$ select public.add_plus_months('b0b00000-0000-4000-8000-000000000002', 'transfer', 'ref-1', 1, 4.99) $$,
  '23505', null, 'un cobro no sirve para dos cuentas'
);
select throws_ok(
  $$ select public.add_plus_months('b0b00000-0000-4000-8000-000000000002', 'transfer', 'ref-3', 1, null) $$,
  '23514', null, 'un pago sin monto no entra'
);
select is((select count(*) from public.plan_payments), 2::bigint, 'quedan anotados los dos pagos');

select pg_temp.act_as('a11ce000-0000-4000-8000-000000000001');
select lives_ok(pg_temp.invest(), 'con Plus pagado vuelve a crear');
select is((select count(*) from public.plan_payments), 2::bigint, 've sus pagos');
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002');
select is((select count(*) from public.plan_payments), 0::bigint, 'y nadie más los ve');

-- ─── Vencido ────────────────────────────────────────────────────────────────
select pg_temp.as_server();
update public.users set plus_until = now() - interval '1 day' where id = 'a11ce000-0000-4000-8000-000000000001';
select pg_temp.act_as('a11ce000-0000-4000-8000-000000000001');
select throws_ok(pg_temp.invest(), '42501', null, 'vencido, se cierra otra vez');

-- ─── Regalo de lanzamiento ──────────────────────────────────────────────────
select pg_temp.as_server();
select is(public.grant_launch_gift(), 3, 'el regalo llega a quienes ya estaban');
select is((select plus_until from public.users where id = 'a11ce000-0000-4000-8000-000000000001'),
          now() + interval '3 months', 'a quien venció le cuenta desde hoy');
select is(public.grant_launch_gift(), 0, 'y no se da dos veces');

select * from finish();
rollback;
