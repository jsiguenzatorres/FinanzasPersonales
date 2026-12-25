-- Eliminar la cuenta borra todo lo del usuario y nada de los demás (20261226100000_delete_account_and_ai_switch.sql).
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, now(), '{}',
       jsonb_build_object('display_name', email), now(), now()
  from (values ('a11ce000-0000-4000-8000-000000000001', 'alice@test.local'),
               ('b0b00000-0000-4000-8000-000000000002', 'bob@test.local'),
               ('ad000000-0000-4000-8000-000000000003', 'admin@test.local')) as u (id, email);
select set_config('request.jwt.claims', '{"role":"service_role"}', true),
       set_config('request.jwt.claim.role', 'service_role', true);
update public.users set is_superadmin = true where id = 'ad000000-0000-4000-8000-000000000003';

-- Lo mismo para Alice y para Bob, con todas las referencias que impedirían borrar en cualquier orden.
create function pg_temp.seed(p_uid uuid) returns void language plpgsql as $$
declare
  v_item uuid; v_account uuid; v_card uuid; v_category uuid; v_budget uuid; v_tx uuid;
begin
  insert into public.catalog_items (user_id, kind, label)
    values (p_uid, 'bank', 'Cooperativa Ejemplo') returning id into v_item;
  insert into public.accounts (user_id, name, type, bank_id) values (p_uid, 'Cuenta', 'checking', v_item) returning id into v_account;
  insert into public.credit_cards (user_id, bank_name, card_name, card_type, bank_id, debit_account_id)
    values (p_uid, 'Banco Ejemplo', 'Débito', 'debit', v_item, v_account);
  insert into public.credit_cards (user_id, bank_name, card_name, credit_limit, cut_day, payment_due_day, bank_id)
    values (p_uid, 'Banco Ejemplo', 'Crédito', 1000, 5, 20, v_item) returning id into v_card;
  insert into public.categories (user_id, name, money_class) values (p_uid, 'Propia', 'need') returning id into v_category;
  insert into public.budgets (user_id, mode, period_start, period_end)
    values (p_uid, 'flexible', date '2026-12-01', date '2026-12-31') returning id into v_budget;
  insert into public.budget_categories (budget_id, category_id, allocated_amount) values (v_budget, v_category, 100);
  insert into public.transactions (user_id, account_id, category_id, kind, status, amount, transaction_date)
    values (p_uid, v_account, v_category, 'expense', 'cleared', 10, date '2026-12-10') returning id into v_tx;
  insert into public.transactions (user_id, card_id, category_id, kind, status, amount, transaction_date)
    values (p_uid, v_card, v_category, 'cc_charge', 'cleared', 20, date '2026-12-11');
  insert into public.family_loans (user_id, person_name, person_email, original_amount, balance, delivery_date, delivery_method)
    values (p_uid, 'Alice', 'alice@test.local', 100, 100, date '2026-12-01', 'cash');
  -- Un borrado anterior, que deja su copia en el registro.
  insert into public.transactions (user_id, account_id, kind, status, amount, transaction_date)
    values (p_uid, v_account, 'expense', 'cleared', 5, date '2026-12-12') returning id into v_tx;
  delete from public.transactions where id = v_tx;
end $$;
select pg_temp.seed('a11ce000-0000-4000-8000-000000000001'), pg_temp.seed('b0b00000-0000-4000-8000-000000000002');

-- Filas de una persona en todas las tablas que la reconocen por user_id.
create function pg_temp.rows_of(p_uid uuid) returns bigint language plpgsql as $$
declare v_table text; v_n bigint; v_total bigint := 0;
begin
  for v_table in
    select c.table_name from information_schema.columns c
      join information_schema.tables t using (table_schema, table_name)
     where c.table_schema = 'public' and c.column_name = 'user_id' and t.table_type = 'BASE TABLE'
  loop
    execute format('select count(*) from public.%I where user_id = $1', v_table) into v_n using p_uid;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end $$;

insert into public.collab_spaces (id, owner_id, name, kind) values
  ('5ace0000-0000-4000-8000-000000000002', 'b0b00000-0000-4000-8000-000000000002', 'Casa de Bob', 'family');
insert into public.collab_members (space_id, user_id, invited_email, role, status) values
  ('5ace0000-0000-4000-8000-000000000002', 'a11ce000-0000-4000-8000-000000000001', 'alice@test.local', 'member', 'active');

create temp table before_bob as select pg_temp.rows_of('b0b00000-0000-4000-8000-000000000002') as n;
select ok(pg_temp.rows_of('a11ce000-0000-4000-8000-000000000001') > 8, 'Alice tiene datos en varias tablas');
select ok(exists (select 1 from public.audit_log where user_id = 'a11ce000-0000-4000-8000-000000000001'), 'y un borrado registrado');

select lives_ok($$ select public.delete_account('a11ce000-0000-4000-8000-000000000001') $$, 'la cuenta de Alice se elimina');
select is(pg_temp.rows_of('a11ce000-0000-4000-8000-000000000001'), 0::bigint, 'no queda ninguna fila suya');
select is((select count(*) from public.users where id = 'a11ce000-0000-4000-8000-000000000001'), 0::bigint, 'ni su perfil');
select is((select count(*) from auth.users where id = 'a11ce000-0000-4000-8000-000000000001'), 0::bigint, 'ni su acceso');
select is((select count(*) from public.audit_log where user_id is null), 0::bigint, 'ni copias sueltas en el registro de borrados');
select is(pg_temp.rows_of('b0b00000-0000-4000-8000-000000000002'), (select n from before_bob), 'lo de Bob sigue completo');
select is((select count(*) from public.family_loans where person_email = 'alice@test.local'), 1::bigint,
          'el préstamo que Bob le hizo a Alice sigue siendo de Bob');

select throws_ok($$ select public.delete_account('ad000000-0000-4000-8000-000000000003') $$, '42501', null, 'una cuenta de administrador no se elimina');
select throws_ok($$ select public.delete_account('a11ce000-0000-4000-8000-000000000001') $$, 'P0002', null, 'una cuenta que no existe da error');

select ok(not has_function_privilege('authenticated', 'public.delete_account(uuid)', 'execute'), 'un usuario no puede llamarla');
select ok(not has_function_privilege('anon', 'public.delete_account(uuid)', 'execute'), 'ni una visita');
select ok((select ai_enabled from public.user_settings where user_id = 'b0b00000-0000-4000-8000-000000000002'), 'la IA empieza encendida');

-- Quien solo usa el portal no tiene perfil: se borra su acceso y los préstamos siguen siendo de quien los registró.
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at)
values ('90e57000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'invitado@test.local', now(), '{}', '{"portal_guest": true}', now(), now());
insert into public.family_loans (user_id, person_name, person_email, original_amount, balance, delivery_date, delivery_method)
values ('b0b00000-0000-4000-8000-000000000002', 'Invitado', 'invitado@test.local', 100, 100, date '2026-12-01', 'cash');
select ok(not exists (select 1 from public.users where id = '90e57000-0000-4000-8000-000000000004'), 'el invitado del portal no tiene perfil');
select lives_ok($$ select public.delete_account('90e57000-0000-4000-8000-000000000004') $$, 'el invitado del portal puede eliminar su acceso');
select ok(not exists (select 1 from auth.users where id = '90e57000-0000-4000-8000-000000000004'), 'y su correo ya no está en los accesos');
select is((select count(*)::int from public.family_loans where person_email = 'invitado@test.local'), 1, 'el préstamo se queda con quien lo registró');

select * from finish();
rollback;
