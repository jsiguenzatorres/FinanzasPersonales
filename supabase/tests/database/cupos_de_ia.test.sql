-- Cupos mensuales de IA y encuesta del acceso anticipado (20261227100000_monthly_ai_quotas_and_feedback.sql).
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

-- Un uso de Bob del mes pasado y otro de hoy: ninguno cuenta para Alice.
insert into public.ai_usage (user_id, feature, created_at)
values ('b0b00000-0000-4000-8000-000000000002', 'receipt', now() - interval '40 days'),
       ('b0b00000-0000-4000-8000-000000000002', 'receipt', now());

select set_config('request.jwt.claim.sub', 'a11ce000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a11ce000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
set local role authenticated;

select ok(public.take_ai_use('receipt', 2) ? 'id', 'el primer uso cabe');
select ok(public.take_ai_use('receipt', 2) ? 'id', 'y el segundo');
select is(public.take_ai_use('receipt', 2) ->> 'reached', 'month', 'el tercero pasa del cupo del mes');
select ok(public.take_ai_use('itinerary', 1) ? 'id', 'cada función cuenta aparte');
select is(public.take_ai_use('message', 10, 0) ->> 'reached', 'day', 'el tope del día también cierra');
select is((select count(*)::int from public.ai_usage), 3, 'cada quien ve solo sus usos, y lo rechazado no se anota');
select throws_ok($$ insert into public.ai_usage (user_id, feature) values ('a11ce000-0000-4000-8000-000000000001', 'receipt') $$, '42501', null, 'no se anotan usos a mano');
delete from public.ai_usage;
update public.ai_usage set created_at = now() - interval '60 days';
select is(public.take_ai_use('receipt', 2) ->> 'reached', 'month', 'ni borrarlos ni cambiarles la fecha devuelve el cupo');
select throws_ok($$ select public.take_ai_use('otra', 5) $$, '23514', null, 'solo las funciones con cupo');

-- Encuesta
select lives_ok($$ insert into public.plan_feedback (user_id, would_pay, missed_feature) values ('a11ce000-0000-4000-8000-000000000001', 'maybe', 'Los préstamos') $$, 'se guarda la respuesta');
select lives_ok($$ insert into public.plan_feedback (user_id, would_pay) values ('a11ce000-0000-4000-8000-000000000001', 'yes') on conflict (user_id) do update set would_pay = excluded.would_pay $$, 'y se puede cambiar');
select throws_ok($$ insert into public.plan_feedback (user_id, would_pay) values ('b0b00000-0000-4000-8000-000000000002', 'yes') $$, '42501', null, 'no en nombre de otra persona');
select throws_ok($$ update public.plan_feedback set would_pay = 'quizá' $$, '23514', null, 'solo las tres respuestas');

reset role;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);
set local role anon;
select throws_ok($$ select public.take_ai_use('receipt', 2) $$, '42501', null, 'sin sesión no se usa');
reset role;

select * from finish();
rollback;
