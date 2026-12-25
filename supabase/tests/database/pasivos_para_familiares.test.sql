-- ===========================================================================
-- NovaCashtera — Pruebas (pgTAP): pasivos manuales para un familiar o amigo
-- (migración 20261224160000)
-- ===========================================================================
-- Se ejecutan con `supabase test db`. Todo corre dentro de una transacción que
-- termina en ROLLBACK: no deja datos.
--
-- Personajes (dominio @test.local):
--   Ana   titular.
--   Beto  otro usuario: no debe ver ni usar nada de Ana.
-- ===========================================================================

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

create function pg_temp.act_as(p_uid uuid, p_email text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'email', p_email)::text, true);
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.email', p_email, true);
end $$;

-- ids: a0a = Ana · b0b = Beto · c0 = contactos · 71 = pasivos
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0a00000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ana@test.local', now(), '{"provider":"email"}', '{"display_name":"Ana"}', now(), now()),
  ('b0b00000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'beto@test.local', now(), '{"provider":"email"}', '{"display_name":"Beto"}', now(), now());

insert into public.contacts (id, user_id, kind, entity_type, full_name) values
  ('c0000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'creditor', 'person', 'Persona Uno'),
  ('c0000000-0000-4000-8000-000000000002', 'b0b00000-0000-4000-8000-000000000002', 'creditor', 'person', 'Persona Dos');

-- ─── 1. Como antes: propio ──────────────────────────────────────────────────
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;

select lives_ok($$
  insert into public.manual_liabilities (id, user_id, name, type, amount) values
    ('71000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Propio', 'other', 100)
$$, 'Un pasivo sin persona se guarda igual que antes');
select ok((select person_name is null and contact_id is null and family_amount is null
             from public.manual_liabilities where id = '71000000-0000-4000-8000-000000000001'),
          '… y queda como propio');

-- ─── 2. Para una persona ────────────────────────────────────────────────────
select lives_ok($$
  insert into public.manual_liabilities (id, user_id, name, type, amount, person_name, contact_id, family_amount) values
    ('71000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001', 'Compartido', 'other', 100,
     'Persona Uno', 'c0000000-0000-4000-8000-000000000001', 40)
$$, 'Se puede marcar para una persona, con su contacto y su parte');
select lives_ok($$
  update public.manual_liabilities set person_name = 'Persona a mano'
   where id = '71000000-0000-4000-8000-000000000001'
$$, 'Un pasivo que ya existía se puede marcar con un nombre escrito a mano');
select lives_ok($$
  update public.manual_liabilities set family_amount = 100
   where id = '71000000-0000-4000-8000-000000000002'
$$, 'La parte puede ser igual al monto');

-- ─── 3. Lo que no tiene sentido se rechaza ──────────────────────────────────
select throws_ok($$
  insert into public.manual_liabilities (user_id, name, type, amount, family_amount)
  values ('a0a00000-0000-4000-8000-000000000001', 'X', 'other', 100, 50)
$$, '23514', null, 'No hay parte de familiar sin persona');
select throws_ok($$
  insert into public.manual_liabilities (user_id, name, type, amount, contact_id)
  values ('a0a00000-0000-4000-8000-000000000001', 'X', 'other', 100, 'c0000000-0000-4000-8000-000000000001')
$$, '23514', null, 'Ni contacto sin nombre');
select throws_ok($$
  insert into public.manual_liabilities (user_id, name, type, amount, person_name)
  values ('a0a00000-0000-4000-8000-000000000001', 'X', 'other', 100, '   ')
$$, '23514', null, 'El nombre no puede quedar en blanco');
select throws_ok($$
  insert into public.manual_liabilities (user_id, name, type, amount, person_name, family_amount)
  values ('a0a00000-0000-4000-8000-000000000001', 'X', 'other', 100, 'Persona Uno', 100.01)
$$, '23514', null, 'La parte no puede pasar del monto');
select throws_ok($$
  insert into public.manual_liabilities (user_id, name, type, amount, person_name, family_amount)
  values ('a0a00000-0000-4000-8000-000000000001', 'X', 'other', 100, 'Persona Uno', 0)
$$, '23514', null, 'Ni ser cero');
select throws_ok($$
  update public.manual_liabilities set amount = 50
   where id = '71000000-0000-4000-8000-000000000002'
$$, '23514', null, 'Bajar el monto por debajo de la parte exige corregir la parte');

-- ─── 4. Aislamiento entre usuarios ──────────────────────────────────────────
select throws_ok($$
  insert into public.manual_liabilities (user_id, name, type, amount, person_name, contact_id)
  values ('a0a00000-0000-4000-8000-000000000001', 'X', 'other', 100, 'Persona Dos', 'c0000000-0000-4000-8000-000000000002')
$$, '23503', null, 'No se puede usar el contacto de otro usuario');

select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
select is((select count(*) from public.manual_liabilities), 0::bigint, 'Otro usuario no ve los pasivos de Ana');

-- ─── 5. Patrimonio y borrado del contacto ───────────────────────────────────
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
select is((select total_liabilities from public.v_net_worth_current
            where user_id = 'a0a00000-0000-4000-8000-000000000001')::numeric,
          200::numeric, 'El patrimonio sigue sumando el pasivo completo, sea para quien sea');
select lives_ok($$ delete from public.contacts where id = 'c0000000-0000-4000-8000-000000000001' $$,
                'Se puede borrar el contacto');
select ok((select contact_id is null and person_name = 'Persona Uno' and family_amount = 100
             from public.manual_liabilities where id = '71000000-0000-4000-8000-000000000002'),
          '… y el pasivo conserva el nombre y la parte');

reset role;
select * from finish();
rollback;
