-- ===========================================================================
-- NovaCashtera — Pruebas (pgTAP): tipos de meta, de activo y de deuda/pasivo como catálogo
-- (migración 20261224110000)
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

-- ─── 1. Siembra ─────────────────────────────────────────────────────────────
select is((select count(*) from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'goal_type'),
          8::bigint, 'Un usuario nuevo recibe 8 tipos de meta (los del enum)');
select is((select count(*) from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'asset_type'),
          5::bigint, '… 5 tipos de activo (los que ofrece el formulario)');
select is((select count(*) from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'liability_type'),
          5::bigint, '… y 5 tipos de deuda o pasivo');

-- ─── 2. Metas: catálogo ⇄ enum ──────────────────────────────────────────────
insert into public.goals (id, user_id, name, type, target_amount) values
  ('90000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Retiro', 'retirement', 1000);
select is((select goal_type_id from public.goals where id = '90000000-0000-4000-8000-000000000001'),
          pg_temp.item('goal_type', 'retirement'),
          'Código antiguo: el tipo de meta (enum) se enlaza con el catálogo');

insert into public.catalog_items (id, user_id, kind, label, behavior) values
  ('ca000000-0000-4000-8000-0000000000a1', 'a0a00000-0000-4000-8000-000000000001', 'goal_type', 'Comprar una moto', 'purchase');
insert into public.goals (id, user_id, name, type, goal_type_id, target_amount) values
  ('90000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001', 'Moto', 'other',
   'ca000000-0000-4000-8000-0000000000a1', 2500);
select is((select type::text from public.goals where id = '90000000-0000-4000-8000-000000000002'),
          'purchase', 'Un tipo propio se apoya en un valor del enum (manda el catálogo)');

update public.goals set goal_type_id = 'ca000000-0000-4000-8000-0000000000a1'
 where id = '90000000-0000-4000-8000-000000000001';
select is((select type::text from public.goals where id = '90000000-0000-4000-8000-000000000001'),
          'purchase', 'Cambiar el tipo del catálogo actualiza también el enum');

update public.goals set type = 'education' where id = '90000000-0000-4000-8000-000000000001';
select is((select goal_type_id from public.goals where id = '90000000-0000-4000-8000-000000000001'),
          pg_temp.item('goal_type', 'education'),
          'Cambiar solo el enum (código antiguo) vuelve a enlazar el tipo sembrado');

select throws_ok(
  $$ update public.goals set goal_type_id = (select id from public.catalog_items
                                              where user_id = 'a0a00000-0000-4000-8000-000000000001'
                                                and kind = 'asset_type' and code = 'vehicle')
      where id = '90000000-0000-4000-8000-000000000001' $$,
  '23503', null, 'goal_type_id solo acepta elementos del tipo «goal_type»');

-- ─── 3. Activos y pasivos manuales ──────────────────────────────────────────
insert into public.manual_assets (id, user_id, name, type, asset_type_id, value) values
  ('91000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Carro', 'other',
   pg_temp.item('asset_type', 'vehicle'), 7000);
select is((select type::text from public.manual_assets where id = '91000000-0000-4000-8000-000000000001'),
          'vehicle', 'Un activo con tipo del catálogo guarda el enum coherente');

insert into public.manual_assets (id, user_id, name, type, value) values
  ('91000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001', 'Casa', 'real_estate', 90000);
select is((select asset_type_id from public.manual_assets where id = '91000000-0000-4000-8000-000000000002'),
          pg_temp.item('asset_type', 'real_estate'),
          'Un activo creado solo con el enum se enlaza con el catálogo');

select throws_ok(
  $$ update public.manual_assets set asset_type_id = (select id from public.catalog_items
                                                       where user_id = 'a0a00000-0000-4000-8000-000000000001'
                                                         and kind = 'liability_type' and code = 'mortgage')
      where id = '91000000-0000-4000-8000-000000000002' $$,
  '23503', null, 'asset_type_id solo acepta elementos del tipo «asset_type»');

insert into public.manual_liabilities (id, user_id, name, type, liability_type_id, amount) values
  ('92000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Beca', 'other',
   pg_temp.item('liability_type', 'student_loan'), 3000);
select is((select type::text from public.manual_liabilities where id = '92000000-0000-4000-8000-000000000001'),
          'student_loan', 'Un pasivo con tipo del catálogo guarda el enum coherente');

-- ─── 4. Deudas (mismo catálogo que los pasivos) ─────────────────────────────
insert into public.catalog_items (id, user_id, kind, label, behavior) values
  ('ca000000-0000-4000-8000-0000000000a2', 'a0a00000-0000-4000-8000-000000000001', 'liability_type', 'Préstamo familiar', 'personal_loan');
insert into public.debts (id, user_id, name, creditor, type, liability_type_id, original_amount, current_balance,
                          interest_rate_annual, start_date) values
  ('93000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Préstamo', 'Persona Ejemplo', 'other',
   'ca000000-0000-4000-8000-0000000000a2', 500, 500, 0, '2026-12-01');
select is((select type::text from public.debts where id = '93000000-0000-4000-8000-000000000001'),
          'personal_loan', 'Una deuda con tipo propio se apoya en un valor del enum');

insert into public.debts (id, user_id, name, creditor, type, original_amount, current_balance,
                          interest_rate_annual, start_date) values
  ('93000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001', 'Casa', 'Banco Ejemplo', 'mortgage',
   50000, 50000, 8, '2026-12-01');
select is((select liability_type_id from public.debts where id = '93000000-0000-4000-8000-000000000002'),
          pg_temp.item('liability_type', 'mortgage'),
          'Una deuda creada solo con el enum se enlaza con el catálogo');

select throws_ok(
  $$ update public.debts set liability_type_id = (select id from public.catalog_items
                                                   where user_id = 'a0a00000-0000-4000-8000-000000000001'
                                                     and kind = 'goal_type' and code = 'savings')
      where id = '93000000-0000-4000-8000-000000000002' $$,
  '23503', null, 'liability_type_id solo acepta elementos del tipo «liability_type»');

-- ─── 5. Reglas de catalog_items para los tipos nuevos ───────────────────────
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label)
     values ('a0a00000-0000-4000-8000-000000000001', 'goal_type', 'Sin base') $$,
  '23514', null, 'Un tipo de meta necesita su comportamiento');
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label, behavior)
     values ('a0a00000-0000-4000-8000-000000000001', 'goal_type', 'Raro', 'salary') $$,
  '23514', null, 'Un tipo de meta no admite el comportamiento de un tipo de ingreso');
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label, behavior)
     values ('a0a00000-0000-4000-8000-000000000001', 'asset_type', 'Raro', 'mortgage') $$,
  '23514', null, 'Un tipo de activo no admite el comportamiento de una deuda');
select throws_ok(
  $$ delete from public.catalog_items where id = 'ca000000-0000-4000-8000-0000000000a1' $$,
  '23503', null, 'Un tipo de meta en uso no se puede borrar (se archiva)');

-- ─── 6. Aislamiento entre usuarios ──────────────────────────────────────────
insert into public.goals (id, user_id, name, type, target_amount) values
  ('90000000-0000-4000-8000-0000000000b1', 'b0b00000-0000-4000-8000-000000000002', 'Meta de Beto', 'savings', 100);

select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
set local role authenticated;

select is((select count(*) from public.catalog_items where kind in ('goal_type', 'asset_type', 'liability_type')),
          18::bigint, 'Beto ve solo sus propios 18 tipos de meta, activo y deuda');
select throws_ok(
  $$ update public.goals set goal_type_id = 'ca000000-0000-4000-8000-0000000000a1'
      where id = '90000000-0000-4000-8000-0000000000b1' $$,
  '23503', null, 'Beto no puede usar un tipo de meta de Ana');

reset role;

-- ─── 7. Estructura ──────────────────────────────────────────────────────────
select has_trigger('public', 'goals', 'trg_goals_sync_type', 'goals mantiene sincronizados el enum y el catálogo');
select has_trigger('public', 'manual_assets', 'trg_manual_assets_sync_type', 'manual_assets mantiene sincronizados el enum y el catálogo');
select has_trigger('public', 'manual_liabilities', 'trg_manual_liabilities_sync_type', 'manual_liabilities mantiene sincronizados el enum y el catálogo');
select has_trigger('public', 'debts', 'trg_debts_sync_type', 'debts mantiene sincronizados el enum y el catálogo');
select has_trigger('public', 'goals', 'trg_catalog_kind', 'goals valida el tipo de su referencia a catálogos');
select has_trigger('public', 'goals', 'trg_same_owner', 'goals tiene la guarda de referencias');
select has_trigger('public', 'debts', 'trg_same_owner', 'debts tiene la guarda de referencias');

select * from finish();
rollback;
