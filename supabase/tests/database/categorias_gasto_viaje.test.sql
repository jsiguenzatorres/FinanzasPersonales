-- ===========================================================================
-- NovaCashtera — Pruebas (pgTAP): categorías de gasto de viaje como catálogo
-- (migración 20261224120000)
-- ===========================================================================
-- Se ejecutan con `supabase test db`. Todo corre dentro de una transacción que
-- termina en ROLLBACK: no deja datos.
--
-- Personajes (dominio @test.local):
--   Ana   titular con perfil; casi todo se prueba con ella.
--   Beto  otro usuario normal: no debe ver ni usar nada de Ana.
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

-- Id de un elemento sembrado de un catálogo de Ana (por tipo y código).
create function pg_temp.item(p_kind text, p_code text) returns uuid
language sql as $$
  select id from public.catalog_items
   where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = p_kind and code = p_code
$$;

-- ─── Datos de prueba (como superusuario: sin RLS) ───────────────────────────
-- ids: a0a = Ana · b0b = Beto
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0a00000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ana@test.local', now(), '{"provider":"email"}', '{"display_name":"Ana"}', now(), now()),
  ('b0b00000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'beto@test.local', now(), '{"provider":"email"}', '{"display_name":"Beto"}', now(), now());

insert into public.trips (id, user_id, destination, start_date, end_date, budget) values
  ('94000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Destino Ejemplo', '2026-12-20', '2026-12-27', 1000),
  ('94000000-0000-4000-8000-000000000002', 'b0b00000-0000-4000-8000-000000000002', 'Destino de Beto', '2026-12-20', '2026-12-27', 500);

-- ─── 1. Siembra ─────────────────────────────────────────────────────────────
select is((select count(*) from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'trip_expense_category'),
          8::bigint, 'Un usuario nuevo recibe las 8 categorías de gasto de viaje (las del enum)');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001'),
          87::bigint, '… y su catálogo completo suma 87 elementos');
select is((select label from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'trip_expense_category' and code = 'fees'),
          'Trámites', 'Las categorías sembradas llevan el nombre en español');

-- ─── 2. Gastos de viaje: catálogo ⇄ enum ────────────────────────────────────
insert into public.trip_expenses (id, user_id, trip_id, category, description, amount_local, currency_local, expense_date) values
  ('95000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
   'lodging', 'Hotel', 300, 'USD', '2026-12-21');
select is((select category_id from public.trip_expenses where id = '95000000-0000-4000-8000-000000000001'),
          pg_temp.item('trip_expense_category', 'lodging'),
          'Código antiguo: la categoría (enum) se enlaza con el catálogo');

insert into public.catalog_items (id, user_id, kind, label, behavior) values
  ('ca000000-0000-4000-8000-0000000000c1', 'a0a00000-0000-4000-8000-000000000001', 'trip_expense_category', 'Propinas', 'other');
insert into public.trip_expenses (id, user_id, trip_id, category, category_id, description, amount_local, currency_local, expense_date) values
  ('95000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
   'food', 'ca000000-0000-4000-8000-0000000000c1', 'Propina', 10, 'USD', '2026-12-22');
select is((select category::text from public.trip_expenses where id = '95000000-0000-4000-8000-000000000002'),
          'other', 'Una categoría propia se apoya en un valor del enum (manda el catálogo)');

update public.trip_expenses set category_id = pg_temp.item('trip_expense_category', 'transport')
 where id = '95000000-0000-4000-8000-000000000002';
select is((select category::text from public.trip_expenses where id = '95000000-0000-4000-8000-000000000002'),
          'transport', 'Cambiar la categoría del catálogo actualiza también el enum');

update public.trip_expenses set category = 'insurance' where id = '95000000-0000-4000-8000-000000000001';
select is((select category_id from public.trip_expenses where id = '95000000-0000-4000-8000-000000000001'),
          pg_temp.item('trip_expense_category', 'insurance'),
          'Cambiar solo el enum (código antiguo) vuelve a enlazar la categoría sembrada');

select throws_ok(
  $$ update public.trip_expenses set category_id = (select id from public.catalog_items
                                                     where user_id = 'a0a00000-0000-4000-8000-000000000001'
                                                       and kind = 'goal_type' and code = 'travel')
      where id = '95000000-0000-4000-8000-000000000001' $$,
  '23503', null, 'category_id solo acepta elementos del tipo «trip_expense_category»');

-- ─── 3. Reglas de catalog_items para el tipo nuevo ──────────────────────────
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label)
     values ('a0a00000-0000-4000-8000-000000000001', 'trip_expense_category', 'Sin base') $$,
  '23514', null, 'Una categoría de viaje necesita su comportamiento');
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label, behavior)
     values ('a0a00000-0000-4000-8000-000000000001', 'trip_expense_category', 'Raro', 'salary') $$,
  '23514', null, 'Una categoría de viaje no admite el comportamiento de un tipo de ingreso');
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label, behavior)
     values ('a0a00000-0000-4000-8000-000000000001', 'trip_expense_category', 'Propinas', 'food') $$,
  '23505', null, 'No se repite el nombre de una categoría de viaje (ni con otro comportamiento)');
-- «Propinas» quedó sin uso al cambiar el gasto 2 a «transport»: un gasto nuevo vuelve a usarla.
insert into public.trip_expenses (id, user_id, trip_id, category, category_id, description, amount_local, currency_local, expense_date) values
  ('95000000-0000-4000-8000-000000000003', 'a0a00000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000001',
   'other', 'ca000000-0000-4000-8000-0000000000c1', 'Otra propina', 5, 'USD', '2026-12-23');
select throws_ok(
  $$ delete from public.catalog_items where id = 'ca000000-0000-4000-8000-0000000000c1' $$,
  '23503', null, 'Una categoría de viaje en uso no se puede borrar (se archiva)');

-- ─── 4. Aislamiento entre usuarios ──────────────────────────────────────────
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
set local role authenticated;

select is((select count(*) from public.catalog_items where kind = 'trip_expense_category'),
          8::bigint, 'Beto ve solo sus propias 8 categorías de gasto de viaje');
select throws_ok(
  $$ insert into public.trip_expenses (user_id, trip_id, category, category_id, description, amount_local, currency_local, expense_date)
     values ('b0b00000-0000-4000-8000-000000000002', '94000000-0000-4000-8000-000000000002', 'other',
             'ca000000-0000-4000-8000-0000000000c1', 'Intento', 5, 'USD', '2026-12-22') $$,
  '23503', null, 'Beto no puede usar una categoría de viaje de Ana');

reset role;

-- ─── 5. Estructura ──────────────────────────────────────────────────────────
select has_trigger('public', 'trip_expenses', 'trg_trip_expenses_sync_category', 'trip_expenses mantiene sincronizados el enum y el catálogo');
select has_trigger('public', 'trip_expenses', 'trg_catalog_kind', 'trip_expenses valida el tipo de su referencia a catálogos');
select has_trigger('public', 'trip_expenses', 'trg_same_owner', 'trip_expenses tiene la guarda de referencias');

select * from finish();
rollback;
