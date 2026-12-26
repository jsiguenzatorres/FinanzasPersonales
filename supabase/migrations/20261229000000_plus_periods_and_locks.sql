-- ===========================================================================
-- Plus por periodos pagados y candados en la base (MD/FLOWFINANCE-SPEC.md §6)
-- ===========================================================================
--   · users.plus_until   hasta cuándo dura el Plus pagado o regalado. `plan` sigue sirviendo para darlo sin vencimiento.
--   · plan_payments      cada pago o regalo confirmado, venga de donde venga. Solo lo escribe el servidor.
--   · app_flags          el interruptor de los candados (`plus_locks`), apagado.
--   · políticas          con el interruptor encendido, Gratis tampoco crea cosas de Plus llamando directo a la API.
--
-- Aditiva: no cambia ningún dato existente y, con el interruptor apagado, nada se comporta distinto.
-- Hay que aplicarla ANTES de publicar la versión de la app que lee `plus_until`.
-- ===========================================================================

alter table public.users add column plus_until timestamptz;

comment on column public.users.plus_until is
  'Hasta cuándo dura el Plus pagado o regalado. Solo lo cambia el servidor.';

-- ─── Nadie se alarga el Plus desde la API ───────────────────────────────────
-- La misma función de 20261223120200, con `plus_until` añadido.
create or replace function public.protect_privileged_user_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' then
    if new.is_superadmin is distinct from old.is_superadmin then
      new.is_superadmin := old.is_superadmin;
    end if;
    if new.plan is distinct from old.plan then
      new.plan := old.plan;
    end if;
    if new.plus_until is distinct from old.plus_until then
      new.plus_until := old.plus_until;
    end if;
    if new.email is distinct from old.email then
      new.email := old.email;
    end if;
  end if;
  return new;
end;
$$;

-- ─── Pagos y regalos ────────────────────────────────────────────────────────
create table public.plan_payments (
  id                          uuid primary key default gen_random_uuid(),
  user_id                     uuid not null references public.users(id) on delete cascade,
  provider                    text not null
    check (provider in ('wompi', 'paypal', 'pagadito', 'n1co', 'bitcoin', 'transfer', 'gift')),
  -- El identificador del cobro en el proveedor: un aviso repetido no suma dos veces.
  reference                   text not null check (char_length(reference) between 1 and 200),
  months                      smallint not null check (months between 1 and 24),
  amount                      numeric(15,2),
  currency                    char(3) not null default 'USD' references public.currencies(code),
  covers_from                 timestamptz not null,
  covers_until                timestamptz not null,
  created_at                  timestamptz not null default now(),
  unique (provider, reference),
  constraint chk_pp_amount check ((provider = 'gift' and amount is null) or (provider <> 'gift' and amount is not null and amount > 0))
);

create index idx_plan_payments_user on public.plan_payments (user_id, created_at desc);

alter table public.plan_payments enable row level security;

create policy "plan_payments_owner_read" on public.plan_payments
  for select to authenticated using (auth.uid() = user_id);

revoke all on public.plan_payments from anon, authenticated;
grant select on public.plan_payments to authenticated;

-- Anota un pago confirmado y alarga el Plus desde hoy o desde donde ya llegaba. Devuelve hasta cuándo queda.
create or replace function public.add_plus_months(
  p_user_id uuid,
  p_provider text,
  p_reference text,
  p_months integer,
  p_amount numeric default null
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current timestamptz;
  v_from    timestamptz;
  v_until   timestamptz;
  v_paid    public.plan_payments%rowtype;
begin
  -- El bloqueo de la fila hace que dos pagos a la vez se sumen.
  select u.plus_until into v_current
    from public.users u
   where u.id = p_user_id and u.deleted_at is null
     for update;
  if not found then
    raise exception 'No existe ese usuario' using errcode = 'P0002';
  end if;

  -- La referencia es la del cobro (la transacción), no la del enlace ni la de la suscripción: cada renovación trae otra.
  select * into v_paid from public.plan_payments p where p.provider = p_provider and p.reference = p_reference;
  if found then
    if v_paid.user_id <> p_user_id or v_paid.months <> p_months or v_paid.amount is distinct from p_amount then
      raise exception 'Esa referencia ya está anotada con otra cuenta, plazo o monto' using errcode = '23505';
    end if;
    return v_current;
  end if;

  v_from := greatest(coalesce(v_current, now()), now());
  -- Los meses se suman en el calendario de El Salvador.
  v_until := ((v_from at time zone 'America/El_Salvador') + make_interval(months => p_months))
             at time zone 'America/El_Salvador';
  insert into public.plan_payments (user_id, provider, reference, months, amount, covers_from, covers_until)
  values (p_user_id, p_provider, p_reference, p_months, p_amount, v_from, v_until);
  update public.users set plus_until = v_until where id = p_user_id;
  return v_until;
end;
$$;

revoke all on function public.add_plus_months(uuid, text, text, integer, numeric) from public, anon, authenticated;
grant execute on function public.add_plus_months(uuid, text, text, integer, numeric) to service_role;

-- ─── Interruptores del servidor ─────────────────────────────────────────────
create table public.app_flags (
  name                        text primary key,
  enabled                     boolean not null default false,
  updated_at                  timestamptz not null default now()
);

create trigger trg_app_flags_updated_at
  before update on public.app_flags
  for each row execute function public.set_updated_at();

-- Sin políticas: solo el servidor y las funciones de abajo.
alter table public.app_flags enable row level security;
revoke all on public.app_flags from anon, authenticated;

insert into public.app_flags (name) values ('plus_locks'), ('launch_gift_given');

-- El regalo de 3 meses a quien ya usaba la app. Se llama una sola vez, el día que se empieza a cobrar.
create or replace function public.grant_launch_gift()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid;
  v_count integer := 0;
begin
  update public.app_flags set enabled = true where name = 'launch_gift_given' and not enabled;
  if not found then
    return 0;
  end if;
  for v_user in select u.id from public.users u where u.deleted_at is null loop
    perform public.add_plus_months(v_user, 'gift', 'lanzamiento:' || v_user, 3);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.grant_launch_gift() from public, anon, authenticated;
grant execute on function public.grant_launch_gift() to service_role;

-- ─── Candados ───────────────────────────────────────────────────────────────
create or replace function public.plus_locks_on()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select f.enabled from public.app_flags f where f.name = 'plus_locks'), false);
$$;

-- Verdadero si los candados están puestos y la persona de la sesión no tiene Plus.
create or replace function public.plus_locked()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.plus_locks_on() and not exists (
    select 1 from public.users u
     where u.id = auth.uid()
       and (u.is_superadmin or u.plan <> 'free' or u.plus_until > now())
  );
$$;

revoke all on function public.plus_locks_on() from public, anon;
revoke all on function public.plus_locked() from public, anon;
grant execute on function public.plus_locks_on() to authenticated, service_role;
grant execute on function public.plus_locked() to authenticated, service_role;

-- Crear y cambiar: lo ya registrado se sigue viendo, abonando y borrando. Restrictivas: solo pueden cerrar.
create policy plus_only_insert on public.loan_portfolio
  as restrictive for insert to authenticated with check (not (select public.plus_locked()));
create policy plus_only_insert on public.investments
  as restrictive for insert to authenticated with check (not (select public.plus_locked()));
create policy plus_only_insert on public.investment_transactions
  as restrictive for insert to authenticated with check (not (select public.plus_locked()));
create policy plus_only_insert on public.attachments
  as restrictive for insert to authenticated
  with check (entity_type <> 'tax_year' or not (select public.plus_locked()));

-- Sin Plus tampoco se cambia una inversión ya creada ni se convierte otro archivo en documento del año.
-- Los borrados en cascada y los «set null» de las llaves foráneas no pasan por RLS.
create policy plus_only_update on public.investments
  as restrictive for update to authenticated using (true) with check (not (select public.plus_locked()));
create policy plus_only_update on public.investment_transactions
  as restrictive for update to authenticated using (true) with check (not (select public.plus_locked()));
create policy plus_only_update on public.attachments
  as restrictive for update to authenticated
  using (true) with check (entity_type <> 'tax_year' or not (select public.plus_locked()));

-- Un préstamo con interés sí se actualiza sin Plus (abonos, apagar recordatorios, borrar), así que aquí solo se cierra
-- lo que serviría para reciclar uno viejo como nuevo: sus condiciones y sacarlo de la papelera.
create or replace function public.keep_loan_terms_for_plus()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' and public.plus_locked() then
    raise exception 'Esto es parte del plan Plus' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_lp_terms_plus
  before update on public.loan_portfolio
  for each row
  when (
    old.principal is distinct from new.principal
    or old.interest_rate_monthly is distinct from new.interest_rate_monthly
    or old.interest_type is distinct from new.interest_type
    or old.term_months is distinct from new.term_months
    or old.start_date is distinct from new.start_date
    or old.amortization is distinct from new.amortization
    or (old.deleted_at is not null and new.deleted_at is null)
  )
  execute function public.keep_loan_terms_for_plus();

-- Marcar un gasto como de la actividad es del módulo de renta. No se rechaza el movimiento: solo queda sin la marca,
-- para no romper registros que la copian (un reembolso de un gasto ya marcado, por ejemplo).
create or replace function public.keep_tax_flag_for_plus()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or old.is_tax_deductible is not true)
     and coalesce(auth.role(), '') = 'authenticated'
     and public.plus_locked() then
    new.is_tax_deductible := false;
  end if;
  return new;
end;
$$;

create trigger trg_transactions_tax_flag_plus
  before insert or update of is_tax_deductible on public.transactions
  for each row when (new.is_tax_deductible) execute function public.keep_tax_flag_for_plus();

select public.install_second_step_policies();
select public.install_same_owner_guards();
