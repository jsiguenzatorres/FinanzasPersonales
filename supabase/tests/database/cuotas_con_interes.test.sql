-- ===========================================================================
-- NovaCashtera — Pruebas (pgTAP): compras a cuotas CON intereses (migración 20261224150000)
-- ===========================================================================
-- Se ejecutan con `supabase test db`. Todo corre dentro de una transacción que
-- termina en ROLLBACK: no deja datos.
--
-- Personajes (dominio @test.local):
--   Ana   titular de la tarjeta y del plan.
--   Beto  otro usuario normal: no debe ver ni tocar nada de Ana.
--
-- Las fechas del plan principal se calculan a partir de hoy (el registro exige que el corte ya haya
-- llegado): el primer corte es hoy menos 2 meses, así que las cuotas 1 a 3 ya se facturaron y la 4 no.
-- El día de fin de mes (31 de enero, 29 de febrero) se prueba aparte con fechas fijas.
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

-- Corte de la cuota k (1 = la primera) de un plan: un mes más cada una, siempre desde el primer corte.
create function pg_temp.corte(p_first date, p_k int) returns date
language sql as $$ select (p_first + ((p_k - 1) * interval '1 month'))::date $$;

-- ─── Datos de prueba (como superusuario: sin RLS) ───────────────────────────
-- ids: a0a = Ana · b0b = Beto
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0a00000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ana@test.local', now(), '{"provider":"email"}', '{"display_name":"Ana"}', now(), now()),
  ('b0b00000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'beto@test.local', now(), '{"provider":"email"}', '{"display_name":"Beto"}', now(), now());

insert into public.credit_cards (id, user_id, bank_name, card_name, credit_limit, cut_day, payment_due_day, current_balance) values
  ('cc000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Banco Ejemplo', 'Visa de Ana', 5000, 15, 5, 0);

-- La compra: $1,200 de capital cargados a la tarjeta (no toca ninguna cuenta bancaria).
insert into public.transactions (id, user_id, card_id, kind, amount, transaction_date, description) values
  ('7a000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001',
   'cc000000-0000-4000-8000-000000000001', 'cc_charge', 1200, current_date - 70, 'Refrigeradora Ejemplo');
select is((select current_balance from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          1200::numeric, 'El cargo por el capital sube la deuda de la tarjeta');

-- ─── 1. Plan con intereses: la restricción de montos ─────────────────────────
insert into public.cc_installment_plans (id, user_id, card_id, transaction_id, description, total_amount,
                                         installments_count, installment_amount, interest_rate_annual, first_billing_date) values
  ('91000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001',
   'cc000000-0000-4000-8000-000000000001', '7a000000-0000-4000-8000-000000000001',
   'Refrigeradora Ejemplo', 1200, 12, 113.47, 24, (current_date - interval '2 months')::date);
select is((select status from public.cc_installment_plans where id = '91000000-0000-4000-8000-000000000001'),
          'active', 'Se registra el plan de $1,200 al 24 % en 12 cuotas de $113.47 (activo)');
select throws_ok(
  $$ insert into public.cc_installment_plans (user_id, card_id, description, total_amount, installments_count,
                                              installment_amount, interest_rate_annual, first_billing_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000001',
             'Cuota que no cubre el capital', 1200, 12, 90, 24, '2027-01-15') $$,
  '23514', null, 'Con intereses, la cuota por el número de cuotas debe cubrir al menos el capital');
select throws_ok(
  $$ insert into public.cc_installment_plans (user_id, card_id, description, total_amount, installments_count,
                                              installment_amount, interest_rate_annual, first_billing_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000001',
             'Sin intereses que no cuadra', 100, 3, 40, 0, '2027-01-15') $$,
  '23514', null, 'Sin intereses sigue siendo estricto: cuota × cuotas ≈ total');
select lives_ok(
  $$ insert into public.cc_installment_plans (user_id, card_id, description, total_amount, installments_count,
                                              installment_amount, first_billing_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000001',
             'Sin intereses de siempre', 90, 3, 30, '2027-01-15') $$,
  'Un plan sin intereses se registra igual que antes (tasa 0 por defecto)');

-- ─── 2. Un interés cargado a la tarjeta no necesita cuenta ───────────────────
select throws_ok(
  $$ insert into public.transactions (user_id, kind, amount, transaction_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'interest_paid', 10, current_date) $$,
  '23514', null, 'Un interés necesita tarjeta o cuenta: sin ninguna de las dos no se acepta');
select throws_ok(
  $$ insert into public.transactions (user_id, card_id, kind, amount, transaction_date)
     values ('a0a00000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000001', 'expense', 10, current_date) $$,
  '23514', null, 'Un gasto sigue necesitando una cuenta (solo el interés puede ser solo de la tarjeta)');

-- ─── 3. Registrar el interés de las cuotas ya facturadas ─────────────────────
create function pg_temp.items(p_first date, p_numbers int[], p_amounts numeric[]) returns jsonb
language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'number', n, 'billing_date', pg_temp.corte(p_first, n), 'amount', p_amounts[i]) order by i), '[]'::jsonb)
    from unnest(p_numbers) with ordinality as t(n, i)
$$;

select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;

select is(public.post_installment_interest(
            '91000000-0000-4000-8000-000000000001',
            pg_temp.items((current_date - interval '2 months')::date, array[1, 2, 3], array[24.00, 22.21, 20.39])),
          3, 'Se registran los intereses de las 3 cuotas ya facturadas');
select is((select count(*) from public.cc_installment_interest_postings), 3::bigint, '… una fila de registro por cuota');
select is((select count(*) from public.transactions
            where kind = 'interest_paid' and card_id = 'cc000000-0000-4000-8000-000000000001'),
          3::bigint, '… y un movimiento interest_paid de la tarjeta por cuota');
select is((select sum(amount) from public.transactions where kind = 'interest_paid'), 66.60::numeric,
          '… por $24.00 + $22.21 + $20.39');
select is((select current_balance from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          1266.60::numeric, 'La deuda de la tarjeta sube por el interés facturado (1,200 + 66.60)');
select ok((select bool_and(account_id is null and category_id is null and status = 'cleared')
             from public.transactions where kind = 'interest_paid'),
          'El interés no sale de ninguna cuenta, no tiene categoría y queda cobrado');
select is((select description from public.transactions where kind = 'interest_paid'
            order by transaction_date limit 1),
          'Interés cuota 1/12 — Refrigeradora Ejemplo', 'La descripción dice qué cuota es y de qué compra');
select is((select transaction_date from public.transactions where kind = 'interest_paid'
            order by transaction_date limit 1),
          pg_temp.corte((current_date - interval '2 months')::date, 1), 'El movimiento lleva la fecha del corte de su cuota');
select ok((select bool_and(transaction_id is not null) from public.cc_installment_interest_postings),
          'Cada registro apunta a su movimiento');

select is(public.post_installment_interest(
            '91000000-0000-4000-8000-000000000001',
            pg_temp.items((current_date - interval '2 months')::date, array[1, 2, 3], array[24.00, 22.21, 20.39])),
          0, 'Repetir el registro no crea nada (idempotente)');
select is((select current_balance from public.credit_cards where id = 'cc000000-0000-4000-8000-000000000001'),
          1266.60::numeric, '… y la deuda de la tarjeta no cambia');
select is(public.post_installment_interest('91000000-0000-4000-8000-000000000001', '[]'::jsonb), 0,
          'Una lista vacía no hace nada');

-- ─── 4. Lo que se rechaza ────────────────────────────────────────────────────
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001',
       pg_temp.items((current_date - interval '2 months')::date, array[4], array[18.50])) $$,
  '23514', null, 'No se registra el interés de una cuota que todavía no se factura');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001',
       jsonb_build_array(jsonb_build_object('number', 1, 'billing_date', '2020-01-01', 'amount', 5))) $$,
  '23514', null, 'La fecha tiene que ser la del corte de esa cuota');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001',
       jsonb_build_array(jsonb_build_object('number', 13, 'billing_date', current_date, 'amount', 5))) $$,
  '23514', null, 'No existe una cuota 13 en un plan de 12');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001',
       jsonb_build_array(jsonb_build_object('number', 0, 'billing_date', current_date, 'amount', 5))) $$,
  '23514', null, 'No existe la cuota 0');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001',
       jsonb_build_array(jsonb_build_object('number', 1.5, 'billing_date', current_date, 'amount', 5))) $$,
  '23514', null, 'El número de cuota es entero');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001',
       pg_temp.items((current_date - interval '2 months')::date, array[1], array[0])) $$,
  '23514', null, 'El interés no puede ser 0');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001',
       pg_temp.items((current_date - interval '2 months')::date, array[1], array[-3])) $$,
  '23514', null, 'El interés no puede ser negativo');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001',
       pg_temp.items((current_date - interval '2 months')::date, array[1], array[24.005])) $$,
  '23514', null, 'El interés se expresa en centavos');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001',
       pg_temp.items((current_date - interval '2 months')::date, array[1], array[5000])) $$,
  '23514', null, 'El interés de una cuota no puede superar el capital de la compra');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001', '{"number": 1}'::jsonb) $$,
  '22023', null, 'Los intereses llegan como lista');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001', '[{"number": 1}]'::jsonb) $$,
  '22023', null, 'Cada interés trae número, fecha y monto');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001',
       (select jsonb_agg(jsonb_build_object('number', 1, 'billing_date', current_date, 'amount', 1))
          from generate_series(1, 13))) $$,
  '23514', null, 'No puede haber más intereses que cuotas');

-- Un plan sin intereses no registra intereses
select throws_ok(
  format($$ select public.post_installment_interest(%L, '[]'::jsonb) $$,
         (select id from public.cc_installment_plans where description = 'Sin intereses de siempre')),
  '23514', null, 'Un plan sin intereses no registra intereses');

-- Todo o nada: una lista con un interés válido y uno inválido no deja nada a medias
reset role;
insert into public.cc_installment_plans (id, user_id, card_id, description, total_amount,
                                         installments_count, installment_amount, interest_rate_annual, first_billing_date) values
  ('91000000-0000-4000-8000-000000000002', 'a0a00000-0000-4000-8000-000000000001',
   'cc000000-0000-4000-8000-000000000001', 'Plan para probar todo o nada', 600, 6, 105, 18, '2020-01-15');
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000002',
       jsonb_build_array(
         jsonb_build_object('number', 1, 'billing_date', '2020-01-15', 'amount', 9.00),
         jsonb_build_object('number', 99, 'billing_date', '2020-01-15', 'amount', 9.00))) $$,
  '23514', null, 'Una lista con un interés inválido se rechaza completa');
select is((select count(*) from public.cc_installment_interest_postings
            where plan_id = '91000000-0000-4000-8000-000000000002'),
          0::bigint, '… y no deja registrado ni el interés válido de esa lista');

-- ─── 5. Fin de mes: el corte del 31 usa el último día de los meses cortos ────
reset role;
insert into public.cc_installment_plans (id, user_id, card_id, description, total_amount,
                                         installments_count, installment_amount, interest_rate_annual, first_billing_date) values
  ('91000000-0000-4000-8000-000000000003', 'a0a00000-0000-4000-8000-000000000001',
   'cc000000-0000-4000-8000-000000000001', 'Corte del 31', 300, 3, 103, 12, '2020-01-31');
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000003',
       jsonb_build_array(jsonb_build_object('number', 2, 'billing_date', '2020-02-28', 'amount', 2.00))) $$,
  '23514', null, 'Con corte del 31, la cuota 2 cae el 29 de febrero de 2020 (año bisiesto), no el 28');
select lives_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000003',
       jsonb_build_array(
         jsonb_build_object('number', 2, 'billing_date', '2020-02-29', 'amount', 2.00),
         jsonb_build_object('number', 3, 'billing_date', '2020-03-31', 'amount', 1.00))) $$,
  '… y la cuota 3 vuelve al 31 de marzo sin arrastrar el ajuste');

-- ─── 6. Borrar un movimiento o un plan ───────────────────────────────────────
delete from public.transactions
 where kind = 'interest_paid' and description like 'Interés cuota 1/12%';
reset role;
select ok((select transaction_id is null from public.cc_installment_interest_postings
            where plan_id = '91000000-0000-4000-8000-000000000001' and installment_number = 1),
          'Si se borra el movimiento del interés, el registro queda sin movimiento (set null)');
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;
select is(public.post_installment_interest(
            '91000000-0000-4000-8000-000000000001',
            pg_temp.items((current_date - interval '2 months')::date, array[1], array[24.00])),
          0, '… y ese interés no se vuelve a registrar');

-- Ana no puede borrar los registros a mano (permitiría registrar dos veces el mismo interés)
delete from public.cc_installment_interest_postings;
select ok((select count(*) from public.cc_installment_interest_postings) >= 3,
          'Ana no puede borrar los registros de intereses (no hay política de borrado)');

-- ─── 7. Aislamiento entre usuarios ───────────────────────────────────────────
reset role;
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
set local role authenticated;
select is((select count(*) from public.cc_installment_interest_postings), 0::bigint,
          'Beto no ve los registros de intereses de Ana');
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001',
       pg_temp.items((current_date - interval '2 months')::date, array[1], array[24.00])) $$,
  '23503', null, 'Beto no puede registrar intereses en el plan de Ana');
select throws_ok(
  $$ insert into public.cc_installment_interest_postings (user_id, plan_id, installment_number, billing_date, amount)
     values ('b0b00000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000001', 9, current_date, 5) $$,
  '23503', null, 'Beto no puede colgar un registro del plan de Ana');
select throws_ok(
  $$ insert into public.cc_installment_interest_postings (user_id, plan_id, installment_number, billing_date, amount)
     values ('a0a00000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', 9, current_date, 5) $$,
  '23503', null, 'Beto no puede escribir registros a nombre de Ana (la guarda lo detiene antes que la política)');

-- Sin sesión no se puede ejecutar
reset role;
select pg_temp.act_as_anon();
set local role anon;
select throws_ok(
  $$ select public.post_installment_interest('91000000-0000-4000-8000-000000000001', '[]'::jsonb) $$,
  '42501', null, 'Sin sesión no se puede registrar intereses');
reset role;

-- ─── 8. Borrar el plan borra sus registros, no los movimientos ───────────────
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;
delete from public.cc_installment_plans where id = '91000000-0000-4000-8000-000000000003';
reset role;
select is((select count(*) from public.cc_installment_interest_postings
            where plan_id = '91000000-0000-4000-8000-000000000003'),
          0::bigint, 'Al borrar el plan se van sus registros de intereses');
select is((select count(*) from public.transactions where description like 'Interés cuota%Corte del 31'),
          2::bigint, '… pero los movimientos de interés ya cobrados se quedan (son parte de la deuda)');

-- ─── 9. Guardas «mismo dueño» ────────────────────────────────────────────────
select ok('cc_installment_plans' = any (public.same_owner_parent_tables()),
          'El plan de cuotas es un padre personal protegido por las guardas de «mismo dueño»');
select has_trigger('public', 'cc_installment_interest_postings', 'trg_same_owner',
                   'Los registros de interés tienen la guarda de «mismo dueño»');
select has_function('public', 'post_installment_interest', array['uuid', 'jsonb'],
                    'Existe post_installment_interest(plan, intereses)');

select * from finish();
rollback;
