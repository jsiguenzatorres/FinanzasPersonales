-- Marcar un gasto como de la actividad no mueve saldos, y solo lo puede hacer su dueño (mod-19-fiscal.md §3).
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
insert into public.accounts (id, user_id, name, type, currency, balance)
values ('acc00000-0000-4000-8000-000000000001', 'a11ce000-0000-4000-8000-000000000001', 'Cuenta', 'checking', 'USD', 500);
insert into public.credit_cards (id, user_id, bank_name, card_name, credit_limit, cut_day, payment_due_day)
values ('ca4d0000-0000-4000-8000-000000000001', 'a11ce000-0000-4000-8000-000000000001', 'Banco Ejemplo', 'Crédito', 1000, 5, 20);
insert into public.transactions (id, user_id, kind, amount, currency, transaction_date, account_id, card_id, status)
values ('70000000-0000-4000-8000-000000000001', 'a11ce000-0000-4000-8000-000000000001', 'expense', 40, 'USD', date '2026-12-01', 'acc00000-0000-4000-8000-000000000001', null, 'cleared'),
       ('70000000-0000-4000-8000-000000000002', 'a11ce000-0000-4000-8000-000000000001', 'cc_charge', 60, 'USD', date '2026-12-01', null, 'ca4d0000-0000-4000-8000-000000000001', 'cleared');

create function pg_temp.saldos() returns text language sql security definer as $$
  select (select balance from public.accounts where id = 'acc00000-0000-4000-8000-000000000001') || '/' ||
         (select current_balance from public.credit_cards where id = 'ca4d0000-0000-4000-8000-000000000001');
$$;
create temp table antes as select pg_temp.saldos() as saldos;
grant select on antes to authenticated;

select set_config('request.jwt.claim.sub', 'a11ce000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a11ce000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
set local role authenticated;
update public.transactions set is_tax_deductible = true;
select is((select count(*)::int from public.transactions where is_tax_deductible), 2, 'su dueña los marca');
select is(pg_temp.saldos(), (select saldos from antes), 'y los saldos de la cuenta y la tarjeta no cambian');
select lives_ok($$ insert into public.tax_records (user_id, fiscal_year, fiscal_period, type, amount)
  values ('a11ce000-0000-4000-8000-000000000001', 2026, 'declarada', 'income_declaration', 0) $$, 'puede decir que ya declaró');
select lives_ok($$ insert into public.attachments (user_id, entity_type, entity_id, storage_path, file_type)
  values ('a11ce000-0000-4000-8000-000000000001', 'tax_year', '00000000-0000-4000-8000-000000002026', 'a/b.pdf', 'document') $$, 'y guardar un documento del año');

select set_config('request.jwt.claim.sub', 'b0b00000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"b0b00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}', true);
update public.transactions set is_tax_deductible = false;
select is((select count(*)::int from public.attachments where entity_id = '00000000-0000-4000-8000-000000002026'), 0, 'otra persona no ve sus documentos aunque el año sea el mismo');
reset role;
select is((select count(*)::int from public.transactions where is_tax_deductible), 2, 'ni desmarca sus gastos');

select * from finish();
rollback;
