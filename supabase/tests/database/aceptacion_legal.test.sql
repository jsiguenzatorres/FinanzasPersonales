-- Aceptación de los textos legales (20261228000000_legal_acceptances.sql).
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

insert into public.legal_acceptances (user_id, version, ai_consent)
values ('b0b00000-0000-4000-8000-000000000002', 'v1', true);

select set_config('request.jwt.claim.sub', 'a11ce000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a11ce000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
set local role authenticated;

select lives_ok($$ insert into public.legal_acceptances (user_id, version, ai_consent) values ('a11ce000-0000-4000-8000-000000000001', 'v1', false) $$, 'cada quien acepta lo suyo');
select is((select count(*)::int from public.legal_acceptances), 1, 'y solo ve lo suyo');
select throws_ok($$ insert into public.legal_acceptances (user_id, version, ai_consent) values ('b0b00000-0000-4000-8000-000000000002', 'v2', true) $$, '42501', null, 'no en nombre de otra persona');
select throws_ok($$ insert into public.legal_acceptances (user_id, version, ai_consent, accepted_at) values ('a11ce000-0000-4000-8000-000000000001', 'v2', true, now() - interval '1 year') $$, '42501', null, 'la fecha la pone la base');
select throws_ok($$ update public.legal_acceptances set ai_consent = true $$, '42501', null, 'no se cambia');
select throws_ok($$ delete from public.legal_acceptances $$, '42501', null, 'ni se borra');

reset role;
delete from auth.users where id = 'a11ce000-0000-4000-8000-000000000001';
select is((select count(*)::int from public.legal_acceptances where user_id = 'a11ce000-0000-4000-8000-000000000001'), 0, 'se va con la cuenta');

select * from finish();
rollback;
