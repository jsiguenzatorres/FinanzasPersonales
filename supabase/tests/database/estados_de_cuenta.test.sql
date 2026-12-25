-- Estados de cuenta de tarjetas (20261225110000_card_statements.sql). Todo termina en ROLLBACK.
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
end $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/El_Salvador')::date $$;
create function pg_temp.balance(p_card text) returns numeric language sql as
$$ select current_balance from public.credit_cards where card_name = p_card $$;

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, now(), '{}', '{}', now(), now()
  from (values ('a0a00000-0000-4000-8000-000000000001', 'ana@test.local'),
               ('b0b00000-0000-4000-8000-000000000002', 'beto@test.local')) as u (id, email);

insert into public.accounts (id, user_id, name, type) values
  ('ac000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Cuenta', 'checking');
insert into public.credit_cards (id, user_id, bank_name, card_name, credit_limit, cut_day, payment_due_day, opening_balance, created_at) values
  ('cc000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Banco Ejemplo', 'Clásica', 5000, 15, 5, 500, now() - interval '6 months'),
  ('cc000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001', 'Banco Ejemplo', 'Nueva', 5000, 15, 5, 300, now());
insert into public.credit_cards (id, user_id, bank_name, card_name, card_type, debit_account_id) values
  ('cc000000-0000-4000-8000-000000000003', 'a0a00000-0000-4000-8000-000000000001', 'Banco Ejemplo', 'Débito', 'debit', 'ac000000-0000-4000-8000-000000000001');

-- Una compra a cuotas con interés: $24 de la primera cuota, facturada en el corte de hace 10 días.
insert into public.transactions (id, user_id, card_id, kind, amount, transaction_date, description) values
  ('de000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000001',
   'cc_charge', 1200, pg_temp.today() - 20, 'Refrigeradora');
insert into public.cc_installment_plans (id, user_id, card_id, transaction_id, description, total_amount, installments_count,
                                         installment_amount, interest_rate_annual, first_billing_date) values
  ('f1a00000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000001',
   'de000000-0000-4000-8000-000000000001', 'Refrigeradora', 1200, 12, 113.47, 24, pg_temp.today() - 10);

select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;
select public.post_installment_interest('f1a00000-0000-4000-8000-000000000001',
  jsonb_build_array(jsonb_build_object('number', 1, 'billing_date', pg_temp.today() - 10, 'amount', 24)));
select is(pg_temp.balance('Clásica'), 1724.00, 'punto de partida: 500 + 1200 + 24 de interés de la cuota');

-- El banco cobró 40 de interés en total (24 ya estaban) y 5 de comisión.
select is(
  public.save_card_statement('cc000000-0000-4000-8000-000000000001', pg_temp.today() - 10, pg_temp.today() + 10, 650, 40, 40, 5)
    - 'id',
  '{"interest_added": 16.00, "interest_known": 24.00, "fees_added": 5, "in_opening_balance": false}'::jsonb,
  'solo agrega el interés que faltaba');
select is(pg_temp.balance('Clásica'), 1745.00, 'la deuda sube 16 de interés y 5 de comisión');

select lives_ok($$ select public.save_card_statement('cc000000-0000-4000-8000-000000000001', pg_temp.today() - 10,
                     pg_temp.today() + 10, 650, 40, 40, 5) $$, 'guardarlo dos veces no falla');
select is(pg_temp.balance('Clásica'), 1745.00, 'ni cobra dos veces');
select is((select count(*) from public.cc_statements), 1::bigint, 'hay uno solo por corte');

select public.save_card_statement('cc000000-0000-4000-8000-000000000001', pg_temp.today() - 10, pg_temp.today() + 10, 650, 40, 54, 0);
select is(pg_temp.balance('Clásica'), 1754.00, 'corregirlo ajusta el interés y quita la comisión');
select public.save_card_statement('cc000000-0000-4000-8000-000000000001', pg_temp.today() - 10, pg_temp.today() + 10, 650, 40, 10, 5);
select is(pg_temp.balance('Clásica'), 1729.00, 'si el banco cobró menos que las cuotas, no resta; la comisión vuelve');
select is((select count(*) from public.transactions where kind in ('interest_paid', 'fee')), 3::bigint,
          'corregir reutiliza los movimientos en vez de crear otros');

-- Una tarjeta registrada después del corte: su deuda inicial ya incluía esos cobros.
select is(
  (public.save_card_statement('cc000000-0000-4000-8000-000000000002', pg_temp.today() - 10, pg_temp.today() + 10, 300, 15, 12, 3)
    ->> 'in_opening_balance')::boolean, true, 'avisa que ya estaba en la deuda inicial');
select is(pg_temp.balance('Nueva'), 300.00, 'y no la suma otra vez');

select throws_ok($$ select public.save_card_statement('cc000000-0000-4000-8000-000000000003', pg_temp.today() - 10, pg_temp.today(), 1, 1, 0, 0) $$,
  '23514', null, 'una tarjeta de débito no tiene estado de cuenta');
select throws_ok($$ select public.save_card_statement('cc000000-0000-4000-8000-000000000001', pg_temp.today() + 1, pg_temp.today() + 9, 1, 1, 0, 0) $$,
  '23514', null, 'ni un corte que no ha llegado');
select throws_ok($$ select public.save_card_statement('cc000000-0000-4000-8000-000000000001', pg_temp.today() - 10, pg_temp.today() - 11, 1, 1, 0, 0) $$,
  '23514', null, 'ni un pago antes del corte');
select throws_ok($$ select public.save_card_statement('cc000000-0000-4000-8000-000000000001', pg_temp.today() - 10, pg_temp.today(), 1, 2, 0, 0) $$,
  '23514', null, 'ni un mínimo mayor que el pago de contado');
select throws_ok($$ select public.save_card_statement('cc000000-0000-4000-8000-000000000001', pg_temp.today() - 10, pg_temp.today(), 1, 1, -1, 0) $$,
  '23514', null, 'ni un monto negativo');
select throws_ok($$ select public.save_card_statement('cc000000-0000-4000-8000-000000000001', pg_temp.today() - 10, pg_temp.today(), null, 1, 0, 0) $$,
  '23514', null, 'ni un monto vacío');
reset role;

-- Beto no puede tocar nada de Ana
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
set local role authenticated;
select throws_ok($$ select public.save_card_statement('cc000000-0000-4000-8000-000000000001', pg_temp.today() - 10, pg_temp.today(), 1, 1, 0, 0) $$,
  '23503', null, 'nadie guarda estados de cuenta en una tarjeta ajena');
select is((select count(*) from public.cc_statements), 0::bigint, 'ni ve los ajenos');
reset role;
create temp table t_statement as select id from public.cc_statements where card_id = 'cc000000-0000-4000-8000-000000000001';
grant select on t_statement to authenticated;
set local role authenticated;
select throws_ok('select public.delete_card_statement((select id from t_statement))', '23503', null, 'ni borra los ajenos');
reset role;

select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;
select lives_ok('select public.delete_card_statement((select id from t_statement))', 'Ana quita el suyo');
select is(pg_temp.balance('Clásica'), 1724.00, 'y la deuda vuelve a como estaba, con el interés de la cuota');
reset role;

select * from finish();
rollback;
