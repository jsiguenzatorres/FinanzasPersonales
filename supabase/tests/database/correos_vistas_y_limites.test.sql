-- ===========================================================================
-- NovaCashtera — Pruebas (pgTAP): correos mensuales, vistas guardadas y límites
-- (migración 20261224170000)
-- ===========================================================================
-- Se ejecutan con `supabase test db`. Todo corre dentro de una transacción que
-- termina en ROLLBACK: no deja datos.
--
-- Personajes (dominio @test.local): Ana, titular; Beto, otro usuario.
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

-- Lo mismo que hace el servidor antes de enviar: cuántas filas logró reservar.
create function pg_temp.reserve(p_period text) returns bigint language plpgsql as $$
declare n bigint;
begin
  update public.statement_recipients set last_sent_period = p_period
   where last_sent_period is null or last_sent_period < p_period;
  get diagnostics n = row_count;
  return n;
end $$;

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0a00000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ana@test.local', now(), '{"provider":"email"}', '{"display_name":"Ana"}', now(), now()),
  ('b0b00000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'beto@test.local', now(), '{"provider":"email"}', '{"display_name":"Beto"}', now(), now());

insert into public.credit_cards (id, user_id, bank_name, card_name, credit_limit, cut_day, payment_due_day) values
  ('ca000000-0000-4000-8000-000000000001', 'a0a00000-0000-4000-8000-000000000001', 'Banco Ejemplo', 'Uno', 1000, 15, 5),
  ('ca000000-0000-4000-8000-000000000002', 'b0b00000-0000-4000-8000-000000000002', 'Banco Ejemplo', 'Dos', 1000, 15, 5);

-- ─── 1. Interruptores ───────────────────────────────────────────────────────
select ok((select send_debtor_statements and send_monthly_report and monthly_report_period is null
             from public.user_settings where user_id = 'a0a00000-0000-4000-8000-000000000001'),
          'Los dos envíos nacen encendidos y sin mes enviado');

-- ─── 2. Destinatarios: el dueño solo enciende o apaga ───────────────────────
select pg_temp.act_as('a0a00000-0000-4000-8000-000000000001', 'ana@test.local');
set local role authenticated;

select lives_ok($$
  insert into public.statement_recipients (user_id, email, enabled)
  values ('a0a00000-0000-4000-8000-000000000001', 'persona@test.local', false)
$$, 'El dueño agrega a una persona');
select lives_ok($$ update public.statement_recipients set enabled = true $$, '… y la enciende');
select throws_ok($$ update public.statement_recipients set unsubscribed_at = null $$,
  '42501', null, 'No puede deshacer la baja de la otra persona');
select throws_ok($$ update public.statement_recipients set last_sent_period = null $$,
  '42501', null, '… ni borrar el último envío');
select throws_ok($$ delete from public.statement_recipients $$,
  '42501', null, '… ni borrar la fila para volver a empezar');
select throws_ok($$
  insert into public.statement_recipients (user_id, email, unsubscribed_at)
  values ('a0a00000-0000-4000-8000-000000000001', 'otra@test.local', now())
$$, '42501', null, 'Tampoco escribirla al crearla');
select throws_ok($$
  insert into public.statement_recipients (user_id, email) values ('a0a00000-0000-4000-8000-000000000001', 'Persona@Test.local')
$$, '23514', null, 'El correo va en minúsculas: cambiar una letra no crea a otra persona');
select throws_ok($$
  insert into public.statement_recipients (user_id, email) values ('b0b00000-0000-4000-8000-000000000002', 'x@test.local')
$$, '42501', null, 'No se crea a nombre de otro usuario');

-- El servidor reserva el mes una sola vez.
reset role;
select is(pg_temp.reserve('2026-12'), 1::bigint, 'La primera reserva del mes gana');
select is(pg_temp.reserve('2026-12'), 0::bigint, '… y la segunda no encuentra nada que enviar');
select throws_ok($$ update public.statement_recipients set last_sent_period = '2026-13' $$,
  '23514', null, 'Un mes que no existe no se guarda');

-- ─── 3. Vistas guardadas ────────────────────────────────────────────────────
set local role authenticated;
select lives_ok($$
  insert into public.saved_views (user_id, screen, name, query)
  values ('a0a00000-0000-4000-8000-000000000001', 'home', 'Mi vista', 'g=payment')
$$, 'Se guarda una vista');
select throws_ok($$
  insert into public.saved_views (user_id, screen, name)
  values ('a0a00000-0000-4000-8000-000000000001', 'home', ' mi VISTA ')
$$, '23505', null, 'No se repite el nombre en la misma pantalla');
select throws_ok($$
  insert into public.saved_views (user_id, screen, name) values ('a0a00000-0000-4000-8000-000000000001', 'otra', 'X')
$$, '23514', null, 'Solo en pantallas conocidas');

-- ─── 4. Límites ─────────────────────────────────────────────────────────────
select lives_ok($$
  insert into public.spending_limits (user_id, card_id, amount)
  values ('a0a00000-0000-4000-8000-000000000001', 'ca000000-0000-4000-8000-000000000001', 300)
$$, 'Se pone un límite a una tarjeta propia');
select throws_ok($$
  insert into public.spending_limits (user_id, card_id, amount)
  values ('a0a00000-0000-4000-8000-000000000001', 'ca000000-0000-4000-8000-000000000001', 100)
$$, '23505', null, 'Uno solo por tarjeta');
select throws_ok($$
  insert into public.spending_limits (user_id, card_id, amount)
  values ('a0a00000-0000-4000-8000-000000000001', 'ca000000-0000-4000-8000-000000000002', 100)
$$, null, null, 'No a la tarjeta de otro usuario');
select throws_ok($$
  insert into public.spending_limits (user_id, amount) values ('a0a00000-0000-4000-8000-000000000001', 100)
$$, '23514', null, 'Debe ser de una tarjeta o de una cuenta');

-- Así los guarda la app: crear o cambiar en una sola instrucción.
select lives_ok($$
  insert into public.spending_limits (user_id, card_id, account_id, amount, alert_pct)
  values ('a0a00000-0000-4000-8000-000000000001', 'ca000000-0000-4000-8000-000000000001', null, 450, 90)
  on conflict (card_id) do update set user_id = excluded.user_id, card_id = excluded.card_id,
    account_id = excluded.account_id, amount = excluded.amount, alert_pct = excluded.alert_pct
$$, 'Cambiar un límite lo reemplaza');
select is((select amount from public.spending_limits), 450.00::numeric, '… y queda uno solo con el monto nuevo');
select lives_ok($$
  insert into public.statement_recipients (user_id, email, enabled)
  values ('a0a00000-0000-4000-8000-000000000001', 'persona@test.local', false)
  on conflict (user_id, email) do nothing
$$, 'Apagar a una persona que ya existe no falla');
select lives_ok($$
  update public.user_settings set send_monthly_report = false, send_debtor_statements = false
   where user_id = 'a0a00000-0000-4000-8000-000000000001'
$$, 'El usuario apaga sus envíos');

-- ─── 5. Aislamiento ─────────────────────────────────────────────────────────
reset role;
select pg_temp.act_as('b0b00000-0000-4000-8000-000000000002', 'beto@test.local');
set local role authenticated;
select is((select count(*) from public.statement_recipients), 0::bigint, 'Otro usuario no ve los destinatarios');
select is((select count(*) from public.saved_views), 0::bigint, '… ni las vistas');
select is((select count(*) from public.spending_limits), 0::bigint, '… ni los límites');

reset role;
select * from finish();
rollback;
