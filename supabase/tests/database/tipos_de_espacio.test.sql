-- ===========================================================================
-- NovaCashtera — Pruebas (pgTAP): tipos de espacio compartido como catálogo
-- (migración 20261224130000)
-- ===========================================================================
-- Se ejecutan con `supabase test db`. Todo corre dentro de una transacción que
-- termina en ROLLBACK: no deja datos.
--
-- Personajes (dominio @test.local):
--   Ana    dueña del espacio; casi todo se prueba con ella.
--   Beto   miembro activo del espacio de Ana.
--   Carla  invitada (invitación pendiente) al espacio de Ana.
--   Elena  sin relación con el espacio de Ana.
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

-- Id de un elemento sembrado de un catálogo de una persona (por tipo y código).
create function pg_temp.item(p_owner uuid, p_kind text, p_code text) returns uuid
language sql as $$
  select id from public.catalog_items where user_id = p_owner and kind = p_kind and code = p_code
$$;

-- ─── Datos de prueba (como superusuario: sin RLS) ───────────────────────────
-- ids: a0a = Ana · b0b = Beto · c0c = Carla · e0e = Elena
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0a00000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ana@test.local', now(), '{"provider":"email"}', '{"display_name":"Ana"}', now(), now()),
  ('b0b00000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'beto@test.local', now(), '{"provider":"email"}', '{"display_name":"Beto"}', now(), now()),
  ('c0c00000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'carla@test.local', now(), '{"provider":"email"}', '{"display_name":"Carla"}', now(), now()),
  ('e0e00000-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'elena@test.local', now(), '{"provider":"email"}', '{"display_name":"Elena"}', now(), now());

-- ─── 1. Siembra ─────────────────────────────────────────────────────────────
select is((select count(*) from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'space_kind'),
          5::bigint, 'Un usuario nuevo recibe los 5 tipos de espacio (los del enum)');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001'),
          87::bigint, '… y su catálogo completo suma 87 elementos');
select is((select label from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'space_kind' and code = 'roommates'),
          'Compañeros de cuarto', 'Los tipos sembrados llevan el nombre en español');

-- ─── 2. Espacios: catálogo ⇄ enum ───────────────────────────────────────────
insert into public.collab_spaces (id, owner_id, name, kind) values
  ('96000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Familia Ejemplo', 'family');
select is((select kind_id from public.collab_spaces where id = '96000000-0000-4000-8000-000000000001'),
          pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'family'),
          'Código antiguo: el tipo (enum) se enlaza con el catálogo de la dueña');

insert into public.catalog_items (id, user_id, kind, label, behavior) values
  ('ca000000-0000-4000-8000-0000000000d1', 'a0a00000-0000-4000-8000-000000000001', 'space_kind', 'Grupo de viaje', 'other');
insert into public.collab_spaces (id, owner_id, name, kind, kind_id) values
  ('96000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001', 'Viaje 2027', 'family',
   'ca000000-0000-4000-8000-0000000000d1');
select is((select kind::text from public.collab_spaces where id = '96000000-0000-4000-8000-000000000002'),
          'other', 'Un tipo propio se apoya en un valor del enum (manda el catálogo)');

update public.collab_spaces set kind_id = pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'couple')
 where id = '96000000-0000-4000-8000-000000000002';
select is((select kind::text from public.collab_spaces where id = '96000000-0000-4000-8000-000000000002'),
          'couple', 'Cambiar el tipo del catálogo actualiza también el enum');

update public.collab_spaces set kind = 'business' where id = '96000000-0000-4000-8000-000000000001';
select is((select kind_id from public.collab_spaces where id = '96000000-0000-4000-8000-000000000001'),
          pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'business'),
          'Cambiar solo el enum (código antiguo) vuelve a enlazar el tipo sembrado de la dueña');

select throws_ok(
  $$ update public.collab_spaces set kind_id = (select id from public.catalog_items
                                                 where user_id = 'a0a00000-0000-4000-8000-000000000001'
                                                   and kind = 'goal_type' and code = 'travel')
      where id = '96000000-0000-4000-8000-000000000001' $$,
  '23503', null, 'kind_id solo acepta elementos del tipo «space_kind»');
select throws_ok(
  $$ update public.collab_spaces set kind_id = pg_temp.item('e0e00000-0000-4000-8000-000000000005', 'space_kind', 'family')
      where id = '96000000-0000-4000-8000-000000000001' $$,
  '23503', null, 'El tipo de un espacio debe ser del catálogo de su dueño, no de otra persona');

-- Miembros del espacio de Ana: Beto activo, Carla con invitación pendiente.
insert into public.collab_members (space_id, user_id, role, status, joined_at) values
  ('96000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'owner', 'active', now()),
  ('96000000-0000-4000-8000-000000000001', 'b0b00000-0000-4000-8000-000000000002', 'member', 'active', now());
insert into public.collab_members (space_id, invited_email, role, status) values
  ('96000000-0000-4000-8000-000000000001', 'carla@test.local', 'member', 'invited');

-- ─── 3. Lo que ve y puede hacer cada quien (RLS) ────────────────────────────
-- El tipo actual del espacio de Ana (el «business» de arriba).
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
set local role authenticated;

select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001'),
          1::bigint, 'Un miembro activo lee el tipo del espacio, y solo ese elemento del catálogo de la dueña');
select is((select label from public.catalog_items where id = pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'business')),
          'Negocio', 'El miembro lee el nombre del tipo de su espacio');
select is((select count(*) from public.catalog_items where id = pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'family')),
          0::bigint, 'El miembro no lee los demás tipos de la dueña');

update public.catalog_items set label = 'Hackeado'
 where id = pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'business');
select is((select label from public.catalog_items where id = pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'business')),
          'Negocio', 'El miembro no puede renombrar el catálogo de la dueña (solo lectura)');

select throws_ok(
  $$ insert into public.collab_spaces (owner_id, name, kind, kind_id)
     values ('b0b00000-0000-4000-8000-000000000002', 'Intruso', 'family',
             (select id from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'space_kind' and code = 'business')) $$,
  '23503', null, 'Un miembro no puede crear SU espacio usando el tipo de la dueña');
select lives_ok(
  $$ insert into public.collab_spaces (owner_id, name, kind, kind_id)
     values ('b0b00000-0000-4000-8000-000000000002', 'Espacio de Beto', 'family',
             (select id from public.catalog_items where user_id = 'b0b00000-0000-4000-8000-000000000002' and kind = 'space_kind' and code = 'other')) $$,
  '… pero sí con uno de su propio catálogo');
reset role;

select pg_temp.act_as('c0c00000-0000-4000-8000-000000000003', 'carla@test.local');
set local role authenticated;
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001'),
          1::bigint, 'Quien tiene una invitación pendiente lee el tipo del espacio');
reset role;

select pg_temp.act_as('e0e00000-0000-4000-8000-000000000005', 'elena@test.local');
set local role authenticated;
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001'),
          0::bigint, 'Quien no tiene relación con el espacio no lee nada del catálogo de la dueña');
reset role;

select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;
update public.catalog_items set label = 'Mi negocio'
 where id = pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'business');
reset role;
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
set local role authenticated;
select is((select label from public.catalog_items where id = pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'business')),
          'Mi negocio', 'Cuando la dueña renombra el tipo, el miembro ve el nombre nuevo');
reset role;

-- ─── 4. Reglas de catalog_items para el tipo nuevo ──────────────────────────
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label)
     values ('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'Sin base') $$,
  '23514', null, 'Un tipo de espacio necesita su comportamiento');
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label, behavior)
     values ('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'Raro', 'salary') $$,
  '23514', null, 'Un tipo de espacio no admite el comportamiento de un tipo de ingreso');
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label, behavior)
     values ('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'Grupo de viaje', 'family') $$,
  '23505', null, 'No se repite el nombre de un tipo de espacio (ni con otro comportamiento)');
select throws_ok(
  $$ delete from public.catalog_items where id = pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'space_kind', 'business') $$,
  '23503', null, 'Un tipo de espacio en uso no se puede borrar (se archiva)');

-- ─── 5. Estructura ──────────────────────────────────────────────────────────
select has_trigger('public', 'collab_spaces', 'trg_collab_spaces_sync_kind', 'collab_spaces mantiene sincronizados el enum y el catálogo');
select has_trigger('public', 'collab_spaces', 'trg_catalog_kind', 'collab_spaces valida el tipo de su referencia a catálogos');
select has_trigger('public', 'collab_spaces', 'trg_collab_kind_owner', 'collab_spaces exige que el tipo sea del dueño');
select has_function('public', 'can_read_space_kind', array['uuid'], 'Existe la función que deja leer el tipo de sus espacios a los miembros');
select ok(not has_function_privilege('anon', 'public.can_read_space_kind(uuid)', 'execute'),
          'anon no puede ejecutar can_read_space_kind');

select * from finish();
rollback;
