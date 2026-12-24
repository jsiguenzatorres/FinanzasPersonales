-- ===========================================================================
-- NovaCashtera — Pruebas (pgTAP): catálogos, contactos, tarjetas de débito/crédito
-- y compras a cuotas (migraciones 20261224100000 … 20261224100800)
-- ===========================================================================
-- Se ejecutan con `supabase test db`. Todo corre dentro de una transacción que
-- termina en ROLLBACK: no deja datos.
--
-- Personajes (dominio @test.local):
--   Ana    titular con perfil; casi todo se prueba con ella.
--   Beto   otro usuario normal: no debe ver ni tocar nada de Ana.
--   Carla  usuaria nueva sin catálogos (prueba de la reparación ensure_my_catalogs).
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

create function pg_temp.act_as_anon() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('request.jwt.claim.email', '', true);
end $$;

-- Id de un elemento sembrado de un catálogo de Ana (por tipo y código).
create function pg_temp.item(p_user uuid, p_kind text, p_code text) returns uuid
language sql as $$
  select id from public.catalog_items where user_id = p_user and kind = p_kind and code = p_code
$$;

-- ─── Datos de prueba (como superusuario: sin RLS) ───────────────────────────
-- ids: a0a = Ana · b0b = Beto · c0c = Carla
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0a00000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ana@test.local', now(), '{"provider":"email"}', '{"display_name":"Ana"}', now(), now()),
  ('b0b00000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'beto@test.local', now(), '{"provider":"email"}', '{"display_name":"Beto"}', now(), now()),
  ('c0c00000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'carla@test.local', now(), '{"provider":"email"}', '{"display_name":"Carla"}', now(), now());

-- ─── 1. Siembra de catálogos al crearse el usuario ───────────────────────────
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001'),
          66::bigint, 'Un usuario nuevo recibe sus 66 elementos de catálogo');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'income_type'),
          8::bigint, '… 8 tipos de ingreso (los del enum)');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'bank'),
          8::bigint, '… 8 bancos');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'loan_category'),
          12::bigint, '… 12 categorías de destino');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'loan_delivery_mode'),
          7::bigint, '… 7 modalidades de entrega');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'relationship'),
          13::bigint, '… 13 parentescos');

select lives_ok($$ select public.seed_user_catalogs('a0a00000-0000-4000-8000-000000000001') $$,
                'Sembrar de nuevo no falla');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001'),
          66::bigint, 'La siembra es idempotente: no duplica');

-- ─── 2. Reglas de catalog_items ─────────────────────────────────────────────
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label)
     values ('a0a00000-0000-4000-8000-000000000001', 'bank', 'banco agrícola') $$,
  '23505', null, 'No se repite un nombre activo en la misma lista (sin distinguir mayúsculas)');
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label)
     values ('a0a00000-0000-4000-8000-000000000001', 'loan_delivery_mode', 'Sin comportamiento') $$,
  '23514', null, 'Una modalidad de entrega exige el comportamiento interno en que se apoya');
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label, behavior)
     values ('a0a00000-0000-4000-8000-000000000001', 'bank', 'Banco con comportamiento', 'cash') $$,
  '23514', null, 'Un banco no puede traer comportamiento');
select throws_ok(
  $$ update public.catalog_items set behavior = 'cash'
      where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'loan_delivery_mode' and code = 'transfer' $$,
  '23514', null, 'No se puede cambiar el comportamiento de un elemento ya creado');
select throws_ok(
  $$ update public.catalog_items set kind = 'relationship'
      where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'bank' and code = 'azul' $$,
  '23514', null, 'No se puede cambiar el tipo de un elemento');
select lives_ok(
  $$ insert into public.catalog_items (user_id, kind, label, behavior)
     values ('a0a00000-0000-4000-8000-000000000001', 'loan_delivery_mode', '  Depósito en ventanilla  ', 'transfer') $$,
  'Se puede agregar una modalidad propia apoyada en una de las 7');
select is((select label from public.catalog_items
            where user_id = 'a0a00000-0000-4000-8000-000000000001' and label like '%ventanilla%'),
          'Depósito en ventanilla', 'El nombre se guarda sin espacios sobrantes');

-- ─── 3. Bancos: texto ⇄ catálogo, renombrar, borrar lo que está en uso ───────
insert into public.accounts (id, user_id, name, type, bank_name) values
  ('a0000000-0000-4000-8000-0000000000a1', 'a0a00000-0000-4000-8000-000000000001', 'Cuenta de Ana', 'checking', 'BAC Credomatic');
select is((select bank_id from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1'),
          pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'bank', 'bac'),
          'Código antiguo: el banco escrito como texto se enlaza con el catálogo');

insert into public.accounts (id, user_id, name, type, bank_id) values
  ('a0000000-0000-4000-8000-0000000000a2', 'a0a00000-0000-4000-8000-000000000001', 'Ahorro de Ana', 'savings',
   pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'bank', 'agricola'));
select is((select bank_name from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a2'),
          'Banco Agrícola', 'Al elegir el banco del catálogo, el texto copia su nombre');

update public.catalog_items set label = 'BAC Renombrado'
 where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'bank' and code = 'bac';
select is((select bank_name from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1'),
          'BAC Renombrado', 'Renombrar un banco actualiza el texto de sus cuentas');
select is((select bank_id from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1'),
          pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'bank', 'bac'),
          '… y la cuenta sigue enlazada');

select throws_ok(
  $$ delete from public.catalog_items
      where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'bank' and code = 'agricola' $$,
  '23503', null, 'No se borra un banco que está en uso (se archiva)');
select lives_ok(
  $$ delete from public.catalog_items
      where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'bank' and code = 'azul' $$,
  'Un banco sin uso sí se puede borrar');

select throws_ok(
  $$ insert into public.accounts (user_id, name, type, bank_id)
     values ('b0b00000-0000-4000-8000-000000000002', 'Cuenta de Beto', 'checking',
             (select id from public.catalog_items
               where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'bank' and code = 'davivienda')) $$,
  '23503', null, 'Una cuenta no puede usar el banco del catálogo de otro usuario');
select throws_ok(
  $$ insert into public.accounts (user_id, name, type, bank_id)
     values ('a0a00000-0000-4000-8000-000000000001', 'Cuenta rara', 'checking',
             (select id from public.catalog_items
               where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'income_type' and code = 'salary')) $$,
  '23503', null, 'bank_id solo acepta elementos del tipo «bank»');

-- ─── 4. Préstamos familiares: categoría y modalidad ──────────────────────────
insert into public.family_loans (id, user_id, person_name, relationship, original_amount, balance, delivery_date,
                                 delivery_method, origin_account_id, category) values
  ('f1000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Hermano de prueba', 'Hermano/a',
   100, 100, '2026-12-01', 'cash', 'a0000000-0000-4000-8000-0000000000a1', 'Alimentos');
select is((select delivery_mode_id from public.family_loans where id = 'f1000000-0000-4000-8000-000000000001'),
          pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'loan_delivery_mode', 'cash'),
          'Código antiguo: delivery_method se enlaza con su modalidad');
select is((select category_id from public.family_loans where id = 'f1000000-0000-4000-8000-000000000001'),
          pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'loan_category', 'alimentos'),
          'Código antiguo: la categoría escrita como texto se enlaza con el catálogo');

insert into public.family_loans (id, user_id, person_name, original_amount, balance, delivery_date,
                                 delivery_mode_id, origin_account_id, category_id) values
  ('f1000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001', 'Prima de prueba', 50, 50, '2026-12-02',
   pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'loan_delivery_mode', 'transfer'),
   'a0000000-0000-4000-8000-0000000000a1',
   pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'loan_category', 'ropa'));
select is((select delivery_method from public.family_loans where id = 'f1000000-0000-4000-8000-000000000002'),
          'transfer', 'Código nuevo: delivery_method (valor interno) sale de la modalidad elegida');
select is((select category from public.family_loans where id = 'f1000000-0000-4000-8000-000000000002'),
          'Ropa', 'Código nuevo: el texto de la categoría sale del catálogo');

update public.catalog_items set label = 'Vestuario'
 where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'loan_category' and code = 'ropa';
select is((select category from public.family_loans where id = 'f1000000-0000-4000-8000-000000000002'),
          'Vestuario', 'Renombrar una categoría de destino actualiza el texto de sus préstamos');

insert into public.family_loans (id, user_id, person_name, original_amount, balance, delivery_date,
                                 delivery_mode_id, origin_account_id) values
  ('f1000000-0000-4000-8000-000000000003', 'a0a00000-0000-4000-8000-000000000001', 'Hermano de prueba', 20, 20, '2026-12-03',
   (select id from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001' and label = 'Depósito en ventanilla'),
   'a0000000-0000-4000-8000-0000000000a1');
select is((select delivery_method from public.family_loans where id = 'f1000000-0000-4000-8000-000000000003'),
          'transfer', 'Una modalidad propia se comporta como la modalidad interna en que se apoya');

select throws_ok(
  $$ insert into public.family_loans (user_id, person_name, original_amount, balance, delivery_date,
                                      delivery_method, delivery_mode_id, origin_account_id)
     values ('a0a00000-0000-4000-8000-000000000001', 'Incoherente', 10, 10, '2026-12-04', 'cash',
             (select id from public.catalog_items
               where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'loan_delivery_mode' and code = 'transfer'),
             'a0000000-0000-4000-8000-0000000000a1') $$,
  '23514', null, 'delivery_method y la modalidad elegida no pueden contradecirse');
select throws_ok(
  $$ insert into public.family_loans (user_id, person_name, original_amount, balance, delivery_date,
                                      delivery_method, origin_account_id, category_id)
     values ('a0a00000-0000-4000-8000-000000000001', 'Tipo equivocado', 10, 10, '2026-12-04', 'cash',
             'a0000000-0000-4000-8000-0000000000a1',
             (select id from public.catalog_items
               where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'bank' and code = 'bac')) $$,
  '23503', null, 'category_id solo acepta elementos del tipo «loan_category»');

-- ─── 5. Contactos ───────────────────────────────────────────────────────────
reset role;
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;

select throws_ok(
  $$ insert into public.contacts (user_id, kind, entity_type, full_name)
     values ('a0a00000-0000-4000-8000-000000000001', 'debtor', 'person', 'Sin parentesco') $$,
  '23514', null, 'Una persona que me debe exige parentesco');
select lives_ok(
  $$ insert into public.contacts (user_id, kind, entity_type, full_name)
     values ('a0a00000-0000-4000-8000-000000000001', 'creditor', 'person', 'Amigo que me prestó') $$,
  'Un acreedor puede no tener parentesco (puede ser solo un amigo)');
select lives_ok(
  $$ insert into public.contacts (user_id, kind, entity_type, full_name)
     values ('a0a00000-0000-4000-8000-000000000001', 'debtor', 'institution', 'Cooperativa Ejemplo') $$,
  'Una institución no necesita parentesco');
select lives_ok(
  $$ insert into public.contacts (id, user_id, kind, entity_type, full_name, email, phone, relationship_id)
     values ('c0000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'debtor', 'person',
             '  Amigo Uno  ', '  AMIGO@Test.Local ', ' 7000-0000 ',
             (select id from public.catalog_items
               where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'relationship' and code = 'friend')) $$,
  'Se crea un contacto deudor completo');
select is((select email from public.contacts where id = 'c0000000-0000-4000-8000-000000000001'),
          'amigo@test.local', 'El correo del contacto se guarda en minúsculas y sin espacios');
select is((select full_name from public.contacts where id = 'c0000000-0000-4000-8000-000000000001'),
          'Amigo Uno', 'El nombre se guarda sin espacios sobrantes');
select throws_ok(
  $$ insert into public.contacts (user_id, kind, entity_type, full_name, email)
     values ('a0a00000-0000-4000-8000-000000000001', 'creditor', 'person', 'Correo inválido', 'no-es-un-correo') $$,
  '23514', null, 'Un correo mal formado se rechaza');

reset role;
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
set local role authenticated;

select is((select count(*) from public.contacts), 0::bigint, 'Beto no ve ningún contacto de Ana');
select throws_ok(
  $$ insert into public.contacts (user_id, kind, entity_type, full_name)
     values ('a0a00000-0000-4000-8000-000000000001', 'creditor', 'person', 'Intruso') $$,
  '42501', null, 'Beto no puede crear contactos a nombre de Ana');
select is((select count(*) from public.catalog_items), 66::bigint, 'Beto ve solo sus propios 66 elementos de catálogo');
select is((select count(*) from public.catalog_items where user_id = 'a0a00000-0000-4000-8000-000000000001'),
          0::bigint, 'Beto no ve el catálogo de Ana');
select throws_ok(
  $$ insert into public.catalog_items (user_id, kind, label)
     values ('a0a00000-0000-4000-8000-000000000001', 'bank', 'Banco intruso') $$,
  '42501', null, 'Beto no puede agregar elementos al catálogo de Ana');
select throws_ok(
  $$ insert into public.contacts (user_id, kind, entity_type, full_name, relationship_id)
     values ('b0b00000-0000-4000-8000-000000000002', 'debtor', 'person', 'Contacto de Beto',
             '00000000-0000-4000-8000-000000000000') $$,
  '23503', null, 'El parentesco tiene que existir y ser de quien lo usa');

reset role;
-- Un préstamo de Beto no puede apuntar a un contacto de Ana.
select throws_ok(
  $$ insert into public.family_loans (user_id, person_name, original_amount, balance, delivery_date,
                                      delivery_method, contact_id)
     values ('b0b00000-0000-4000-8000-000000000002', 'Préstamo de Beto', 10, 10, '2026-12-05', 'cash',
             'c0000000-0000-4000-8000-000000000001') $$,
  '23503', null, 'Un préstamo no puede enlazar un contacto de otro usuario');

-- ─── 6. «Crear contactos desde mis préstamos y deudas» ───────────────────────
insert into public.loan_portfolio (user_id, borrower_name, borrower_email, principal, interest_rate_monthly, term_months,
                                   start_date, payment_day, balance_pending) values
  ('a0a00000-0000-4000-8000-000000000001', 'Cliente Uno', ' CLIENTE@test.local ', 100, 2, 6, '2026-12-01', 5, 100);
insert into public.debts (user_id, name, creditor, type, original_amount, current_balance, interest_rate_annual, start_date) values
  ('a0a00000-0000-4000-8000-000000000001', 'Crédito personal', 'Banco Ejemplo', 'personal_loan', 500, 500, 12, '2026-12-01');

reset role;
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;

select is((select public.create_contacts_from_existing()), 4,
          'Crea un contacto por cada persona o acreedor distinto (hermano, prima, cliente, banco)');
select is((select public.create_contacts_from_existing()), 0, 'Ejecutarlo otra vez no crea duplicados');
select is((select count(*) from public.family_loans where contact_id is null), 0::bigint,
          'Todos los préstamos quedaron enlazados a un contacto');
select is((select count(distinct contact_id) from public.family_loans where person_name = 'Hermano de prueba'), 1::bigint,
          'Dos préstamos de la misma persona comparten un solo contacto');
select is((select count(*) from public.loan_portfolio where contact_id is null), 0::bigint,
          'La cartera quedó enlazada');
select is((select count(*) from public.debts where contact_id is null), 0::bigint,
          'Las deudas quedaron enlazadas');
select is((select c.kind from public.contacts c join public.debts d on d.contact_id = c.id where d.creditor = 'Banco Ejemplo'),
          'creditor', 'El acreedor de una deuda queda como acreedor');
select is((select i.label from public.contacts c join public.catalog_items i on i.id = c.relationship_id
            where c.full_name = 'Hermano de prueba'),
          'Hermano/a', 'El parentesco escrito en el préstamo se respeta');
select is((select i.label from public.contacts c join public.catalog_items i on i.id = c.relationship_id
            where c.full_name = 'Prima de prueba'),
          'Otro', 'Sin parentesco conocido queda «Otro»');

-- ─── 7. Tarjetas: crédito, saldo inicial y débito ────────────────────────────
reset role;
-- Sin sesión: las guardas «mismo dueño» aceptan también al usuario autenticado (auth.uid()),
-- así que hay que limpiar el JWT que dejaron las secciones anteriores.
select pg_temp.act_as_anon();
insert into public.credit_cards (id, user_id, bank_name, card_name, credit_limit, cut_day, payment_due_day, current_balance) values
  ('cc000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'BAC Renombrado', 'Visa de Ana', 1000, 15, 5, 100);
select is((select opening_balance from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          100::numeric, 'Una tarjeta nueva toma el saldo que escribe la app como saldo inicial');
select is((select card_type from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          'credit', 'Por defecto una tarjeta es de crédito');
select is((select bank_id from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'bank', 'bac'),
          'El banco de la tarjeta se enlaza con el catálogo');

update public.credit_cards set current_balance = 150 where id = 'cc000000-0000-4000-8000-000000000001';
select is((select opening_balance from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          150::numeric, 'Un cambio manual del saldo actual se absorbe en el saldo inicial');

insert into public.transactions (id, user_id, card_id, kind, amount, transaction_date, description) values
  ('7a000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001',
   'cc000000-0000-4000-8000-000000000001', 'cc_charge', 25, '2026-12-10', 'Compra con tarjeta');
select is((select current_balance from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          175::numeric, 'Un cargo sube el saldo actual (saldo inicial + movimientos)');
select is((select opening_balance from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          150::numeric, '… y NO toca el saldo inicial (el trigger de movimientos no se confunde con una edición manual)');

update public.credit_cards set opening_balance = 160 where id = 'cc000000-0000-4000-8000-000000000001';
select is((select current_balance from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          185::numeric, 'Corregir el saldo inicial mueve el saldo actual lo mismo (+10)');

-- La fórmula con que la migración dedujo el saldo inicial de las tarjetas que ya existían
-- no debe mover ningún saldo.
update public.credit_cards c
   set opening_balance = c.current_balance - coalesce((
         select sum(public.cc_balance_delta(t.kind, t.amount))
           from public.transactions t
          where t.card_id = c.id and t.status in ('cleared', 'reconciled') and t.deleted_at is null), 0)
 where c.id = 'cc000000-0000-4000-8000-000000000001';
select is((select opening_balance from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          160::numeric, 'La deducción del saldo inicial devuelve el mismo valor');
select is((select current_balance from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          185::numeric, '… y el saldo actual queda igual');

select throws_ok(
  $$ insert into public.credit_cards (user_id, bank_name, card_name, card_type)
     values ('a0a00000-0000-4000-8000-000000000001', 'BAC Renombrado', 'Débito sin cuenta', 'debit') $$,
  '23514', null, 'Una tarjeta de débito exige la cuenta asociada');
select throws_ok(
  $$ insert into public.credit_cards (user_id, bank_name, card_name, card_type, debit_account_id, credit_limit)
     values ('a0a00000-0000-4000-8000-000000000001', 'BAC Renombrado', 'Débito con límite', 'debit',
             'a0000000-0000-4000-8000-0000000000a1', 500) $$,
  '23514', null, 'Una tarjeta de débito no tiene límite de crédito');
select throws_ok(
  $$ insert into public.credit_cards (user_id, bank_name, card_name, credit_limit, cut_day, payment_due_day, debit_account_id)
     values ('a0a00000-0000-4000-8000-000000000001', 'BAC Renombrado', 'Crédito con cuenta', 500, 1, 20,
             'a0000000-0000-4000-8000-0000000000a1') $$,
  '23514', null, 'Una tarjeta de crédito no lleva cuenta de débito');
select throws_ok(
  $$ insert into public.credit_cards (user_id, bank_name, card_name, credit_limit)
     values ('a0a00000-0000-4000-8000-000000000001', 'BAC Renombrado', 'Crédito sin cortes', 500) $$,
  '23514', null, 'Una tarjeta de crédito exige día de corte y de pago');
select throws_ok(
  $$ insert into public.credit_cards (user_id, bank_name, card_name, card_type, debit_account_id)
     values ('b0b00000-0000-4000-8000-000000000002', 'BAC Renombrado', 'Débito ajeno', 'debit',
             'a0000000-0000-4000-8000-0000000000a1') $$,
  '23503', null, 'La cuenta de una tarjeta de débito tiene que ser del mismo usuario');

insert into public.credit_cards (id, user_id, bank_name, card_name, card_type, debit_account_id) values
  ('cc000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001', 'Banco Agrícola', 'Débito de Ana', 'debit',
   'a0000000-0000-4000-8000-0000000000a1');
select is((select card_type from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000002'),
          'debit', 'Se crea la tarjeta de débito asociada a una cuenta');

insert into public.transactions (id, user_id, account_id, card_id, kind, amount, transaction_date, description) values
  ('7a000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001',
   'a0000000-0000-4000-8000-0000000000a1', 'cc000000-0000-4000-8000-000000000002', 'expense', 30, '2026-12-11', 'Compra con débito');
select is((select balance from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1'),
          -30::numeric, 'Un gasto con débito descuenta el dinero de la cuenta asociada');
select is((select current_balance from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000002'),
          0::numeric, '… y la tarjeta de débito no acumula deuda');
select throws_ok(
  $$ insert into public.transactions (user_id, card_id, kind, amount, transaction_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000002', 'cc_charge', 10, '2026-12-11') $$,
  '23514', null, 'Una tarjeta de débito no genera cargos de crédito');
select throws_ok(
  $$ insert into public.transactions (user_id, account_id, card_id, kind, amount, transaction_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a2',
             'cc000000-0000-4000-8000-000000000002', 'expense', 10, '2026-12-11') $$,
  '23514', null, 'El gasto con débito debe salir de la cuenta asociada a la tarjeta');

reset role;
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;
select is((select (liabilities_breakdown ->> 'credit_cards')::numeric from public.v_net_worth_current),
          185::numeric, 'El patrimonio neto cuenta como pasivo solo la deuda de la tarjeta de crédito');

-- ─── 8. Compras a cuotas sin intereses ───────────────────────────────────────
reset role;
insert into public.cc_installment_plans (id, user_id, card_id, transaction_id, description, total_amount,
                                         installments_count, installment_amount, first_billing_date) values
  ('91000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001',
   'cc000000-0000-4000-8000-000000000001', '7a000000-0000-4000-8000-000000000001',
   'Ventilador', 90, 3, 30, '2027-01-15');
select is((select status from public.cc_installment_plans where id = '91000000-0000-4000-8000-000000000001'),
          'active', 'Se registra el plan de 3 cuotas de $30 (activo)');
select throws_ok(
  $$ insert into public.cc_installment_plans (user_id, card_id, description, total_amount, installments_count,
                                              installment_amount, first_billing_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000002',
             'En débito', 90, 3, 30, '2027-01-15') $$,
  '23514', null, 'Las cuotas solo aplican a tarjetas de crédito');
select throws_ok(
  $$ insert into public.cc_installment_plans (user_id, card_id, description, total_amount, installments_count,
                                              installment_amount, first_billing_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000001',
             'Una sola cuota', 90, 1, 90, '2027-01-15') $$,
  '23514', null, 'Un plan necesita al menos 2 cuotas');
select throws_ok(
  $$ insert into public.cc_installment_plans (user_id, card_id, description, total_amount, installments_count,
                                              installment_amount, first_billing_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000001',
             'No cuadra', 100, 3, 30, '2027-01-15') $$,
  '23514', null, 'La cuota por el número de cuotas debe cuadrar con el total (salvo redondeo)');
select lives_ok(
  $$ insert into public.cc_installment_plans (user_id, card_id, description, total_amount, installments_count,
                                              installment_amount, first_billing_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000001',
             'Con redondeo', 100, 3, 33.33, '2027-01-15') $$,
  '100 en 3 cuotas (33.33 + 33.33 + 33.34) es válido: la última absorbe el redondeo');
select throws_ok(
  $$ insert into public.cc_installment_plans (user_id, card_id, transaction_id, description, total_amount,
                                              installments_count, installment_amount, first_billing_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000001',
             '7a000000-0000-4000-8000-000000000001', 'Misma compra', 90, 3, 30, '2027-01-15') $$,
  '23505', null, 'Una compra tiene un solo plan de cuotas');

reset role;
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
set local role authenticated;
select is((select count(*) from public.cc_installment_plans), 0::bigint, 'Beto no ve los planes de cuotas de Ana');
select is((select count(*) from public.credit_cards), 0::bigint, 'Beto no ve las tarjetas de Ana');
select throws_ok(
  $$ insert into public.cc_installment_plans (user_id, card_id, description, total_amount, installments_count,
                                              installment_amount, first_billing_date)
     values ('b0b00000-0000-4000-8000-000000000002', 'cc000000-0000-4000-8000-000000000001',
             'Plan plantado', 90, 3, 30, '2027-01-15') $$,
  '23503', null, 'Beto no puede colgar un plan de cuotas de la tarjeta de Ana');
update public.cc_installment_plans set status = 'cancelled';
reset role;
select is((select status from public.cc_installment_plans where id = '91000000-0000-4000-8000-000000000001'),
          'active', 'Beto no puede modificar los planes de Ana (no los ve)');

-- ─── 9. Tipos de ingreso: catálogo ⇄ enum ────────────────────────────────────
reset role;
insert into public.income_entries (id, user_id, type, source_name, gross_amount, net_amount, income_date) values
  ('1c000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'salary', 'Empresa', 500, 450, '2026-12-01');
select is((select income_type_id from public.income_entries where id = '1c000000-0000-4000-8000-000000000001'),
          pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'income_type', 'salary'),
          'Código antiguo: el tipo (enum) se enlaza con el catálogo');

insert into public.catalog_items (id, user_id, kind, label, behavior) values
  ('ca000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'income_type', 'Comisiones', 'freelance');
insert into public.income_entries (id, user_id, income_type_id, source_name, gross_amount, net_amount, income_date) values
  ('1c000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001',
   'ca000000-0000-4000-8000-000000000001', 'Ventas', 80, 80, '2026-12-02');
select is((select type::text from public.income_entries where id = '1c000000-0000-4000-8000-000000000002'),
          'freelance', 'Un tipo propio («Comisiones») se apoya en un valor del enum para los reportes');

update public.income_entries set income_type_id = 'ca000000-0000-4000-8000-000000000001'
 where id = '1c000000-0000-4000-8000-000000000001';
select is((select type::text from public.income_entries where id = '1c000000-0000-4000-8000-000000000001'),
          'freelance', 'Cambiar el tipo del catálogo actualiza también el enum');

update public.income_entries set type = 'rental' where id = '1c000000-0000-4000-8000-000000000001';
select is((select income_type_id from public.income_entries where id = '1c000000-0000-4000-8000-000000000001'),
          pg_temp.item('a0a00000-0000-4000-8000-000000000001', 'income_type', 'rental'),
          'Cambiar solo el enum (código antiguo) vuelve a enlazar el tipo sembrado');

select throws_ok(
  $$ insert into public.income_entries (user_id, income_type_id, source_name, gross_amount, net_amount, income_date)
     values ('a0a00000-0000-4000-8000-000000000001',
             (select id from public.catalog_items
               where user_id = 'a0a00000-0000-4000-8000-000000000001' and kind = 'bank' and code = 'bac'),
             'Tipo equivocado', 10, 10, '2026-12-02') $$,
  '23503', null, 'income_type_id solo acepta elementos del tipo «income_type»');

-- ─── 10. Nombres propios para categorías del sistema ─────────────────────────
insert into public.categories (id, user_id, name) values
  ('ca7e0000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Categoría propia de Ana');

reset role;
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;

select lives_ok(
  $$ insert into public.user_category_overrides (user_id, category_id, name)
     values ('a0a00000-0000-4000-8000-000000000001',
             (select id from public.categories where is_system order by name limit 1), '  Mi nombre  ') $$,
  'Ana renombra para ella una categoría del sistema');
select is((select name from public.user_category_overrides), 'Mi nombre', 'El nombre se guarda sin espacios sobrantes');
select throws_ok(
  $$ insert into public.user_category_overrides (user_id, category_id, name)
     values ('a0a00000-0000-4000-8000-000000000001', 'ca7e0000-0000-4000-8000-000000000001', 'No debe') $$,
  '23514', null, 'Las categorías propias no se renombran por esta vía');

reset role;
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
set local role authenticated;
select is((select count(*) from public.user_category_overrides), 0::bigint, 'Beto no ve los nombres propios de Ana');

-- ─── 11. Reparación de catálogos y permisos de las funciones ─────────────────
reset role;
delete from public.catalog_items where user_id = 'c0c00000-0000-4000-8000-000000000003';
select is((select count(*) from public.catalog_items where user_id = 'c0c00000-0000-4000-8000-000000000003'), 0::bigint,
          'Carla queda sin catálogos (simula un fallo al sembrar)');
select pg_temp.act_as('c0c00000-0000-4000-8000-000000000003', 'carla@test.local');
set local role authenticated;
select lives_ok($$ select public.ensure_my_catalogs() $$, 'Carla repara sus catálogos desde la app');
select is((select count(*) from public.catalog_items), 66::bigint, '… y recupera los 66 elementos');
select lives_ok($$ select public.ensure_my_catalogs() $$, 'Repararlos otra vez no falla');
select is((select count(*) from public.catalog_items), 66::bigint, '… ni duplica');

reset role;
select ok(has_function_privilege('authenticated', 'public.ensure_my_catalogs()', 'execute'),
          'authenticated puede ejecutar ensure_my_catalogs()');
select ok(not has_function_privilege('anon', 'public.ensure_my_catalogs()', 'execute'),
          'anon no puede ejecutar ensure_my_catalogs()');
select ok(has_function_privilege('authenticated', 'public.create_contacts_from_existing()', 'execute'),
          'authenticated puede ejecutar create_contacts_from_existing()');
select ok(not has_function_privilege('anon', 'public.create_contacts_from_existing()', 'execute'),
          'anon no puede ejecutar create_contacts_from_existing()');
select ok(not has_function_privilege('authenticated', 'public.seed_user_catalogs(uuid)', 'execute'),
          'authenticated no puede sembrar el catálogo de otro usuario');

-- ─── 12. Estructura ─────────────────────────────────────────────────────────
select has_trigger('public', 'catalog_items', 'trg_catalog_items_immutable', 'catalog_items protege sus columnas fijas');
select has_trigger('public', 'contacts', 'trg_same_owner', 'contacts tiene la guarda de referencias');
select has_trigger('public', 'credit_cards', 'trg_same_owner', 'credit_cards tiene la guarda de referencias');
select has_trigger('public', 'cc_installment_plans', 'trg_same_owner', 'cc_installment_plans tiene la guarda de referencias');
select has_trigger('public', 'family_loans', 'trg_catalog_kind', 'family_loans valida el tipo de sus referencias a catálogos');
select has_trigger('public', 'income_entries', 'trg_catalog_kind', 'income_entries valida el tipo de su referencia a catálogos');

select * from finish();
rollback;
