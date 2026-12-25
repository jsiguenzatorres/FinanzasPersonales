-- Una meta puede seguir una deuda concreta y su avance sale del saldo (20261226110000_goals_linked_to_debt.sql).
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

insert into public.debts (id, user_id, name, creditor, type, original_amount, current_balance, currency, interest_rate_annual, start_date)
values ('deb00000-0000-4000-8000-000000000001', 'a11ce000-0000-4000-8000-000000000001', 'Crédito', 'Banco Ejemplo', 'personal_loan', 2000, 1000, 'USD', 10, date '2026-01-01'),
       ('deb00000-0000-4000-8000-000000000002', 'b0b00000-0000-4000-8000-000000000002', 'De Bob', 'Banco Ejemplo', 'personal_loan', 2000, 1000, 'USD', 10, date '2026-01-01'),
       ('deb00000-0000-4000-8000-000000000003', 'a11ce000-0000-4000-8000-000000000001', 'Pagada', 'Banco Ejemplo', 'personal_loan', 2000, 0, 'USD', 10, date '2026-01-01');
insert into public.credit_cards (id, user_id, bank_name, card_name, credit_limit, cut_day, payment_due_day, current_balance, opening_balance)
values ('ca4d0000-0000-4000-8000-000000000001', 'a11ce000-0000-4000-8000-000000000001', 'Banco Ejemplo', 'Crédito', 1000, 5, 20, 400, 400);
insert into public.manual_liabilities (id, user_id, name, type, amount)
values ('1ab00000-0000-4000-8000-000000000001', 'a11ce000-0000-4000-8000-000000000001', 'Otra', 'other', 300);

select set_config('request.jwt.claim.sub', 'a11ce000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a11ce000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
set local role authenticated;

create function pg_temp.g(p_name text) returns text language sql as $$
  select format('%s/%s/%s/%s', current_amount, target_amount, status, coalesce(debt_start_balance::text, '-')) from public.goals where name = p_name;
$$;

-- Crear
select lives_ok($$ insert into public.goals (user_id, name, type, target_amount, currency, debt_id, auto_contribution_pct, current_amount, debt_start_balance)
  values ('a11ce000-0000-4000-8000-000000000001', 'credito', 'debt_payoff', 1000, 'EUR', 'deb00000-0000-4000-8000-000000000001', 10, 55, 9999) $$, 'se crea ligada a un crédito');
select is(pg_temp.g('credito'), '0.00/1000.00/active/1000.00', 'empieza en cero desde el saldo de hoy, no desde lo que diga quien la crea');
select ok((select currency = 'USD' and auto_contribution_pct is null from public.goals where name = 'credito'), 'usa la moneda de la deuda y no aparta ingresos');
select throws_ok($$ insert into public.goals (user_id, name, type, target_amount, debt_id) values ('a11ce000-0000-4000-8000-000000000001', 'x', 'debt_payoff', 10, 'deb00000-0000-4000-8000-000000000002') $$, '23503', null, 'no se puede ligar la deuda de otra persona');
select throws_ok($$ insert into public.goals (user_id, name, type, target_amount, debt_id) values ('a11ce000-0000-4000-8000-000000000001', 'x', 'debt_payoff', 10, 'deb00000-0000-4000-8000-000000000003') $$, '23514', null, 'ni una deuda sin saldo');
select throws_ok($$ insert into public.goals (user_id, name, type, target_amount, debt_id) values ('a11ce000-0000-4000-8000-000000000001', 'x', 'debt_payoff', 1000.01, 'deb00000-0000-4000-8000-000000000001') $$, '23514', null, 'ni pedir más que la deuda');
select throws_ok($$ insert into public.goals (user_id, name, type, target_amount, debt_id, credit_card_id) values ('a11ce000-0000-4000-8000-000000000001', 'x', 'debt_payoff', 10, 'deb00000-0000-4000-8000-000000000001', 'ca4d0000-0000-4000-8000-000000000001') $$, '23514', null, 'ni dos deudas a la vez');
insert into public.goals (user_id, name, type, target_amount, debt_id) values ('a11ce000-0000-4000-8000-000000000001', 'viaje', 'travel', 10, 'deb00000-0000-4000-8000-000000000001');
select is((select debt_id from public.goals where name = 'viaje'), null, 'una meta que no es de pagar deudas no guarda la liga');

-- El avance sigue al saldo
update public.debts set current_balance = 750 where id = 'deb00000-0000-4000-8000-000000000001';
select is(pg_temp.g('credito'), '250.00/1000.00/active/1000.00', 'un pago adelanta la meta');
update public.debts set current_balance = 1200 where id = 'deb00000-0000-4000-8000-000000000001';
select is(pg_temp.g('credito'), '0.00/1000.00/active/1000.00', 'si la deuda crece el avance no es negativo');
update public.goals set current_amount = 999, debt_start_balance = 5000 where name = 'credito';
select is(pg_temp.g('credito'), '0.00/1000.00/active/1000.00', 'el avance y el inicio no se escriben a mano');
update public.goals set status = 'paused' where name = 'credito';
update public.debts set current_balance = 0 where id = 'deb00000-0000-4000-8000-000000000001';
select is(pg_temp.g('credito'), '1000.00/1000.00/paused/1000.00', 'pausada avanza sin completarse');
update public.goals set status = 'active' where name = 'credito';
select is(pg_temp.g('credito'), '1000.00/1000.00/completed/1000.00', 'al reactivarla con la deuda en cero se completa');
select isnt((select completed_at from public.goals where name = 'credito'), null, 'y guarda cuándo');
update public.debts set current_balance = 100 where id = 'deb00000-0000-4000-8000-000000000001';
select is(pg_temp.g('credito'), '1000.00/1000.00/completed/1000.00', 'completada se queda completada');
update public.goals set status = 'active' where name = 'credito';
select is(pg_temp.g('credito'), '900.00/1000.00/active/1000.00', 'y al reactivarla se recalcula');

-- Tarjeta: el saldo lo mueven los movimientos
insert into public.goals (user_id, name, type, target_amount, credit_card_id) values ('a11ce000-0000-4000-8000-000000000001', 'tarjeta', 'debt_payoff', 300, 'ca4d0000-0000-4000-8000-000000000001');
insert into public.accounts (id, user_id, name, type) values ('acc00000-0000-4000-8000-000000000001', 'a11ce000-0000-4000-8000-000000000001', 'Cuenta', 'checking');
insert into public.transactions (user_id, account_id, card_id, kind, status, amount, transaction_date)
  values ('a11ce000-0000-4000-8000-000000000001', 'acc00000-0000-4000-8000-000000000001', 'ca4d0000-0000-4000-8000-000000000001', 'cc_payment', 'cleared', 150, current_date);
select is(pg_temp.g('tarjeta'), '150.00/300.00/active/400.00', 'un pago a la tarjeta adelanta la meta');
insert into public.transactions (user_id, card_id, kind, status, amount, transaction_date)
  values ('a11ce000-0000-4000-8000-000000000001', 'ca4d0000-0000-4000-8000-000000000001', 'cc_charge', 'cleared', 50, current_date);
select is(pg_temp.g('tarjeta'), '100.00/300.00/active/400.00', 'una compra nueva la atrasa');

-- Pasivo manual
insert into public.goals (user_id, name, type, target_amount, liability_id) values ('a11ce000-0000-4000-8000-000000000001', 'pasivo', 'debt_payoff', 100, '1ab00000-0000-4000-8000-000000000001');
update public.manual_liabilities set amount = 180 where id = '1ab00000-0000-4000-8000-000000000001';
select is(pg_temp.g('pasivo'), '120.00/100.00/completed/300.00', 'pagar solo una parte también es una meta');

-- Ligar y desligar una meta con abonos
insert into public.goals (user_id, name, type, target_amount) values ('a11ce000-0000-4000-8000-000000000001', 'libre', 'debt_payoff', 100);
insert into public.goal_contributions (user_id, goal_id, amount, contribution_date) select user_id, id, 40, current_date from public.goals where name = 'libre';
select is(pg_temp.g('libre'), '40.00/100.00/active/-', 'una meta sin deuda sigue sumando abonos');
update public.goals set debt_id = 'deb00000-0000-4000-8000-000000000001' where name = 'libre';
select is(pg_temp.g('libre'), '0.00/100.00/active/100.00', 'al ligarla cuenta desde el saldo de ese día');
update public.goals set debt_id = null where name = 'libre';
select is(pg_temp.g('libre'), '40.00/100.00/active/-', 'al quitar la liga vuelven sus abonos');

-- Borrar la deuda conserva lo avanzado
delete from public.debts where id = 'deb00000-0000-4000-8000-000000000001';
select is(pg_temp.g('credito'), '900.00/1000.00/active/-', 'si la deuda se borra queda lo avanzado');

reset role;
select ok(not has_function_privilege('authenticated', 'public.track_goal_debt()', 'execute'), 'las funciones no se llaman desde la API');
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok($$ select public.delete_account('a11ce000-0000-4000-8000-000000000001') $$, 'la cuenta se puede eliminar con metas ligadas');

select * from finish();
rollback;
