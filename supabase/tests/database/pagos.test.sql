-- Pedidos de pago, devoluciones y permisos (20261230000000_payment_orders.sql).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, now(), '{}',
       jsonb_build_object('display_name', email), now(), now()
  from (values ('a11ce000-0000-4000-8000-000000000001', 'alice@test.local'),
               ('b0b00000-0000-4000-8000-000000000002', 'bob@test.local')) as u (id, email);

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

select pg_temp.as_server();
insert into public.plan_orders (id, user_id, provider, months, amount) values
  ('0d000000-0000-4000-8000-000000000001', 'a11ce000-0000-4000-8000-000000000001', 'wompi', 1, 4.99),
  ('0d000000-0000-4000-8000-000000000002', 'a11ce000-0000-4000-8000-000000000001', 'transfer', 12, 39.99),
  ('0d000000-0000-4000-8000-000000000003', 'b0b00000-0000-4000-8000-000000000002', 'transfer', 1, 4.99);

-- ─── Cada quien ve lo suyo y no escribe nada ────────────────────────────────
select pg_temp.act_as('a11ce000-0000-4000-8000-000000000001');
select is((select count(*)::int from public.plan_orders), 2, 've solo sus pedidos');
select throws_ok(
  $q$ insert into public.plan_orders (user_id, provider, months, amount) values (auth.uid(), 'transfer', 1, 0.01) $q$,
  '42501', null, 'no crea pedidos por la API');
select throws_ok($q$ update public.plan_orders set status = 'paid' $q$, '42501', null, 'ni los marca pagados');
select throws_ok($q$ select public.settle_plan_order('0d000000-0000-4000-8000-000000000001', 'x-1') $q$,
  '42501', null, 'ni llama a la función que abona');
select throws_ok($q$ select public.refund_plan_payment(gen_random_uuid()) $q$, '42501', null,
  'ni a la de devolución');
select throws_ok($q$ select * from public.app_flags $q$, '42501', null, 'no ve los interruptores');

-- ─── Abonar un pedido ───────────────────────────────────────────────────────
select pg_temp.as_server();
select is((select enabled from public.app_flags where name = 'payments_open'), false, 'el cobro nace cerrado');
select ok(public.settle_plan_order('0d000000-0000-4000-8000-000000000001', 'tx-1') > now() + interval '27 days',
  'abonar suma un mes');
select is((select status from public.plan_orders where id = '0d000000-0000-4000-8000-000000000001'), 'paid',
  'y deja el pedido pagado');
select is(public.settle_plan_order('0d000000-0000-4000-8000-000000000001', 'tx-1'), null,
  'el mismo aviso repetido no suma');
select is((select count(*)::int from public.plan_payments), 1, 'queda un solo pago');
select throws_ok($q$ select public.settle_plan_order('0d000000-0000-4000-8000-000000000001', 'tx-otro') $q$,
  '55000', null, 'un pedido pagado no vuelve a sumar con otro número');
insert into public.plan_orders (id, user_id, provider, months, amount, status) values
  ('0d000000-0000-4000-8000-000000000004', 'a11ce000-0000-4000-8000-000000000001', 'wompi', 1, 4.99, 'rejected');
select ok(public.settle_plan_order('0d000000-0000-4000-8000-000000000004', 'tx-2') > now() + interval '57 days',
  'un cobro con tarjeta que llega a un pedido rechazado sí se abona');

select ok(public.settle_plan_order('0d000000-0000-4000-8000-000000000002', 'COMPROBANTE-1') > now() + interval '420 days',
  'una transferencia aprobada suma el año');
select throws_ok(
  $q$ insert into public.plan_orders (user_id, provider, months, amount)
      values ('b0b00000-0000-4000-8000-000000000002', 'transfer', 1, 4.99) $q$,
  '23505', null, 'una sola transferencia en revisión por persona');
select throws_ok($q$ select public.settle_plan_order('0d000000-0000-4000-8000-000000000002', 'COMPROBANTE-2') $q$,
  '55000', null, 'una transferencia no se aprueba dos veces');
select throws_ok($q$ select public.settle_plan_order('0d000000-0000-4000-8000-000000000003', 'COMPROBANTE-1') $q$,
  '23505', null, 'un comprobante no sirve para otra cuenta');
select is((select status from public.plan_orders where id = '0d000000-0000-4000-8000-000000000003'), 'pending',
  'y ese pedido sigue pendiente');

-- ─── Devolver ───────────────────────────────────────────────────────────────
create temp table antes as
  select plus_until from public.users where id = 'a11ce000-0000-4000-8000-000000000001';
select lives_ok($q$ select public.refund_plan_payment(id) from public.plan_payments where reference = 'tx-2' $q$,
  'se anota una devolución');
select ok((select u.plus_until < a.plus_until - interval '27 days' from public.users u, antes a
            where u.id = 'a11ce000-0000-4000-8000-000000000001'), 'quita el tiempo de ese pago');
select ok((select u.plus_until > now() + interval '390 days' from public.users u
            where u.id = 'a11ce000-0000-4000-8000-000000000001'), 'y deja el de los otros');
create temp table despues as
  select plus_until from public.users where id = 'a11ce000-0000-4000-8000-000000000001';
select public.refund_plan_payment(id) from public.plan_payments where reference = 'tx-2';
select is((select plus_until from public.users where id = 'a11ce000-0000-4000-8000-000000000001'),
  (select plus_until from despues), 'anotarla dos veces no quita más');

-- Un periodo que ya se usó entero no quita nada a los que vinieron después.
select pg_temp.as_server();
insert into public.plan_payments (user_id, provider, reference, months, amount, covers_from, covers_until) values
  ('b0b00000-0000-4000-8000-000000000002', 'transfer', 'VIEJO', 1, 4.99, now() - interval '200 days',
   now() - interval '170 days');
select public.add_plus_months('b0b00000-0000-4000-8000-000000000002', 'transfer', 'NUEVO', 12, 39.99);
create temp table bob as select plus_until from public.users where id = 'b0b00000-0000-4000-8000-000000000002';
select public.refund_plan_payment(id) from public.plan_payments where reference = 'VIEJO';
select is((select plus_until from public.users where id = 'b0b00000-0000-4000-8000-000000000002'),
  (select plus_until from bob), 'devolver uno ya vencido no quita tiempo');

-- El periodo que venía después se adelanta.
select public.add_plus_months('b0b00000-0000-4000-8000-000000000002', 'transfer', 'DESPUES', 1, 4.99);
select public.refund_plan_payment(id) from public.plan_payments where reference = 'NUEVO';
select ok((select covers_from < now() + interval '1 day' from public.plan_payments where reference = 'DESPUES'),
  'el siguiente periodo empieza donde quedó el devuelto');
select ok((select u.plus_until = p.covers_until and u.plus_until < now() + interval '32 days'
             from public.users u join public.plan_payments p on p.user_id = u.id
            where p.reference = 'DESPUES'), 'y Plus llega justo hasta donde termina');

select * from finish();
rollback;
