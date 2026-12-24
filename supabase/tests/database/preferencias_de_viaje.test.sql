-- ===========================================================================
-- NovaCashtera — Pruebas (pgTAP): preferencias de viaje como catálogo
-- (migración 20261224140000)
-- ===========================================================================
-- Se ejecutan con `supabase test db`. Todo corre dentro de una transacción que
-- termina en ROLLBACK: no deja datos.
--
-- Personajes (dominio @test.local):
--   Ana    usuaria con sus preferencias de viaje.
--   Beto   otra usuaria: no debe ver ni tocar las de Ana.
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

-- ─── Datos de prueba (como superusuario: sin RLS) ───────────────────────────
-- ids: a0a = Ana · b0b = Beto
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0a00000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ana@test.local', now(), '{"provider":"email"}', '{"display_name":"Ana"}', now(), now()),
  ('b0b00000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'beto@test.local', now(), '{"provider":"email"}', '{"display_name":"Beto"}', now(), now());

-- ─── 1. Siembra ─────────────────────────────────────────────────────────────
select is((select count(*) from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'trip_preference'),
          8::bigint, 'Un usuario nuevo recibe las 8 preferencias de viaje de siempre');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001'),
          87::bigint, '… y su catálogo completo suma 87 elementos');
select is((select label from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'trip_preference' and code = 'naturaleza'),
          'Naturaleza y aire libre', 'El nombre sembrado es la frase que ya se le enviaba a Neto');
select is((select array_agg(code order by sort_order) from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'trip_preference'),
          array['playas', 'naturaleza', 'museos_cultura', 'gastronomia', 'vida_nocturna', 'aventura', 'compras', 'relajacion'],
          'Los códigos son los de antes: los itinerarios ya guardados siguen reconociéndose');
select is((select count(*) from public.catalog_items
            where kind = 'trip_preference' and behavior is not null),
          0::bigint, 'Las preferencias no llevan comportamiento: el nombre es la frase para el modelo');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'space_kind'),
          5::bigint, 'Los demás catálogos no se tocan (5 tipos de espacio)');

select lives_ok($$ select public.seed_user_catalogs('a0a00000-0000-4000-8000-000000000001') $$,
                'Sembrar otra vez no falla');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001'),
          87::bigint, '… ni duplica');

-- ─── 2. Lo que puede hacer cada quien (RLS y reglas) ────────────────────────
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;

select lives_ok(
  $$ insert into public.catalog_items (user_id, kind, label)
     values ('a0a00000-0000-4000-8000-000000000001', 'trip_preference', 'Senderismo en volcanes') $$,
  'Ana agrega una preferencia propia, sin comportamiento');
select is((select count(*) from public.catalog_items where kind = 'trip_preference'),
          9::bigint, 'Ana ve sus 9 preferencias');

select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label, behavior)
     values ('a0a00000-0000-4000-8000-000000000001', 'trip_preference', 'Con comportamiento', 'other') $$,
  '23514', null, 'Una preferencia de viaje no admite comportamiento');
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label)
     values ('a0a00000-0000-4000-8000-000000000001', 'trip_preference', '  PLAYAS ') $$,
  '23505', null, 'No se repite el nombre de una preferencia (sin distinguir mayúsculas)');

select lives_ok(
  $$ update public.catalog_items set label = 'Playas y snorkel'
      where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'trip_preference' and code = 'playas' $$,
  'Ana renombra una preferencia sembrada');
select is((select label from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'trip_preference' and code = 'playas'),
          'Playas y snorkel', '… y el nombre nuevo es el que lee el modelo');
select throws_ok(
  $$ update public.catalog_items set code = 'otro'
      where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'trip_preference' and code = 'playas' $$,
  '23514', null, 'El código de una preferencia sembrada no se puede cambiar');
select lives_ok(
  $$ update public.catalog_items set archived_at = now()
      where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'trip_preference' and code = 'compras' $$,
  'Ana oculta una preferencia (se archiva)');
reset role;

select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
set local role authenticated;
select is((select count(*) from public.catalog_items where kind = 'trip_preference'),
          8::bigint, 'Beto ve solo SUS 8 preferencias, no las de Ana');
update public.catalog_items set label = 'Hackeado'
 where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'trip_preference';
reset role;
select is((select count(*) from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'trip_preference' and label = 'Hackeado'),
          0::bigint, 'Beto no puede renombrar las de Ana');

select * from finish();
rollback;
