-- La verificación en dos pasos se exige también en la base (20261225100000_second_step_in_database.sql).
-- Alice la activó; Bob no; Carla la empezó y no la confirmó.
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

create function pg_temp.act_as(p_uid uuid, p_email text, p_aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'email', p_email, 'aal', p_aal)::text, true);
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end $$;

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, now(), '{}',
       jsonb_build_object('display_name', email), now(), now()
  from (values ('a11ce000-0000-4000-8000-000000000001', 'alice@test.local'),
               ('b0b00000-0000-4000-8000-000000000002', 'bob@test.local'),
               ('ca71a000-0000-4000-8000-000000000003', 'carla@test.local')) as u (id, email);

insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values
  ('fac00000-0000-4000-8000-000000000001', 'a11ce000-0000-4000-8000-000000000001', 'Dispositivo 1', 'totp', 'verified', now(), now()),
  ('fac00000-0000-4000-8000-000000000003', 'ca71a000-0000-4000-8000-000000000003', 'Dispositivo 1', 'totp', 'unverified', now(), now());

insert into public.accounts (id, user_id, name, type) values
  ('a0000000-0000-4000-8000-0000000000a1', 'a11ce000-0000-4000-8000-000000000001', 'Cuenta de Alice', 'checking'),
  ('a0000000-0000-4000-8000-0000000000b1', 'b0b00000-0000-4000-8000-000000000002', 'Cuenta de Bob', 'checking'),
  ('a0000000-0000-4000-8000-0000000000c1', 'ca71a000-0000-4000-8000-000000000003', 'Cuenta de Carla', 'checking');
insert into public.family_loans (user_id, person_name, person_email, original_amount, balance, delivery_date, delivery_method) values
  ('b0b00000-0000-4000-8000-000000000002', 'Alice', 'alice@test.local', 100, 100, current_date, 'cash');
insert into public.collab_spaces (id, owner_id, name, kind) values
  ('5ace0000-0000-4000-8000-000000000002', 'b0b00000-0000-4000-8000-000000000002', 'Casa de Bob', 'family');
insert into public.collab_members (id, space_id, invited_email, role, status) values
  ('5ace0000-0000-4000-8000-0000000000a2', '5ace0000-0000-4000-8000-000000000002', 'alice@test.local', 'member', 'invited');

select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
      and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'second_step' and not p.polpermissive)),
  0::bigint, 'todas las tablas exigen el segundo paso (si falla: select public.install_second_step_policies() en la migración)');
select ok(exists (select 1 from pg_policy where polrelid = 'storage.objects'::regclass and polname = 'second_step' and not polpermissive),
  'los archivos también lo exigen');
select lives_ok('select public.install_second_step_policies()', 'instalarlo otra vez no falla');

-- Alice con la contraseña y sin el código
select pg_temp.act_as('a11ce000-0000-4000-8000-000000000001', 'alice@test.local', 'aal1');
set local role authenticated;
select is((select count(*) from public.accounts), 0::bigint, 'sin el código no ve sus cuentas');
select is((select count(*) from public.users), 0::bigint, 'ni su perfil');
select is((select count(*) from public.categories), 0::bigint, 'ni las tablas compartidas');
select throws_ok($$ insert into public.accounts (user_id, name, type)
                    values ('a11ce000-0000-4000-8000-000000000001', 'Nueva', 'checking') $$,
                 '42501', null, 'ni puede crear una cuenta');
update public.accounts set name = 'Cambiada';
select is(jsonb_array_length(public.portal_get_statement() -> 'family_loans'), 0, 'ni ve lo que debe en el portal');
select throws_ok($$ select public.accept_collab_invite('5ace0000-0000-4000-8000-0000000000a2') $$, 'P0001', null,
                 'ni acepta invitaciones');
select throws_ok($$ select public.decline_collab_invite('5ace0000-0000-4000-8000-0000000000a2') $$, 'P0001', null,
                 'ni las rechaza');
reset role;
select is((select name from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1'), 'Cuenta de Alice',
          'ni puede modificar lo suyo');

-- Alice con el código
select pg_temp.act_as('a11ce000-0000-4000-8000-000000000001', 'alice@test.local', 'aal2');
set local role authenticated;
select is((select count(*) from public.accounts), 1::bigint, 'con el código ve su cuenta y ninguna ajena');
select is(jsonb_array_length(public.portal_get_statement() -> 'family_loans'), 1, 'y lo que debe en el portal');
select lives_ok($$ select public.accept_collab_invite('5ace0000-0000-4000-8000-0000000000a2') $$, 'y acepta su invitación');
reset role;
select pg_temp.act_as('a11ce000-0000-4000-8000-000000000001', 'alice@test.local', 'aal1');
set local role authenticated;
select throws_ok($$ select public.leave_collab_space('5ace0000-0000-4000-8000-000000000002') $$, 'P0001', null,
                 'sin el código no puede salir de un espacio');
reset role;
select pg_temp.act_as('a11ce000-0000-4000-8000-000000000001', 'alice@test.local', 'aal2');
set local role authenticated;
select lives_ok($$ select public.leave_collab_space('5ace0000-0000-4000-8000-000000000002') $$, 'y con el código sí');
reset role;

-- Bob no la activó; Carla no la confirmó: todo sigue igual
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'bob@test.local', 'aal1');
set local role authenticated;
select is((select count(*) from public.accounts), 1::bigint, 'quien no la activó entra solo con la contraseña');
select lives_ok($$ update public.accounts set name = 'Cuenta nueva de Bob' $$, 'y puede modificar lo suyo');
select throws_ok('select public.install_second_step_policies()', '42501', null, 'nadie instala políticas desde la API');
reset role;
select pg_temp.act_as('ca71a000-0000-4000-8000-000000000003', 'carla@test.local', 'aal1');
set local role authenticated;
select is((select count(*) from public.accounts), 1::bigint, 'empezar a activarla y no terminar no deja a nadie afuera');
reset role;

select * from finish();
rollback;
