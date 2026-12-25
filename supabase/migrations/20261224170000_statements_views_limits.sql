-- ===========================================================================
-- NovaCashtera — Correos mensuales, vistas guardadas y límites de gasto
-- ===========================================================================
--   · statement_recipients  a quién se le envía cada mes su estado de cuenta y
--                           quién pidió no recibirlo.
--   · user_settings         dos interruptores: estados de cuenta a deudores y
--                           reporte mensual propio.
--   · saved_views           reportes que el usuario guardó para volver con un toque.
--   · spending_limits       tope de gasto al mes en una tarjeta o cuenta.
--
-- Es aditiva: no modifica ninguna fila y la versión actual de la app sigue
-- funcionando. Hay que aplicarla ANTES de publicar la versión que usa estas tablas.
-- Aplicarla no envía correos: los envía la app, y solo cuando se publique.
-- ===========================================================================

-- ─── Estados de cuenta por correo ───────────────────────────────────────────
create table public.statement_recipients (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.users(id) on delete cascade,
  email             text not null,
  enabled           boolean not null default true,
  unsubscribed_at   timestamptz,
  last_sent_period  text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint uq_statement_recipients unique (user_id, email),
  constraint chk_sr_email check (email = lower(btrim(email)) and char_length(email) between 3 and 320),
  constraint chk_sr_period check (last_sent_period ~ '^\d{4}-(0[1-9]|1[0-2])$')
);

comment on table public.statement_recipients is
  'Personas que reciben cada mes el estado de cuenta de lo que le deben al usuario.';
comment on column public.statement_recipients.enabled is
  'Lo decide el usuario (quien prestó).';
comment on column public.statement_recipients.unsubscribed_at is
  'La persona pidió no recibirlo. Solo lo cambia el servidor: quien prestó no puede deshacerlo.';
comment on column public.statement_recipients.last_sent_period is
  'Último mes enviado (AAAA-MM). Se reserva antes de enviar para no repetir un correo.';

create trigger trg_statement_recipients_updated_at
  before update on public.statement_recipients
  for each row execute function public.set_updated_at();

alter table public.statement_recipients enable row level security;

create policy "statement_recipients_owner_select" on public.statement_recipients
  for select to authenticated using (auth.uid() = user_id);
create policy "statement_recipients_owner_insert" on public.statement_recipients
  for insert to authenticated with check (auth.uid() = user_id);
create policy "statement_recipients_owner_update" on public.statement_recipients
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- El dueño solo enciende o apaga. No puede tocar la baja de la otra persona, ni borrar la fila para volver a empezar.
revoke all on public.statement_recipients from anon, authenticated;
grant select on public.statement_recipients to authenticated;
grant insert (user_id, email, enabled) on public.statement_recipients to authenticated;
grant update (enabled) on public.statement_recipients to authenticated;

-- ─── Interruptores ──────────────────────────────────────────────────────────
alter table public.user_settings
  add column send_debtor_statements boolean not null default true,
  add column send_monthly_report    boolean not null default true,
  add column monthly_report_period  text,
  add constraint chk_us_report_period check (monthly_report_period ~ '^\d{4}-(0[1-9]|1[0-2])$');

comment on column public.user_settings.send_debtor_statements is
  'Enviar cada mes su estado de cuenta a quienes le deben y tienen correo.';
comment on column public.user_settings.send_monthly_report is
  'Recibir cada mes el reporte del mes anterior.';
comment on column public.user_settings.monthly_report_period is
  'Último mes enviado (AAAA-MM). Se reserva antes de enviar para no repetir un correo.';

-- ─── Vistas guardadas ───────────────────────────────────────────────────────
create table public.saved_views (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  screen      text not null,
  name        text not null,
  query       text not null default '',
  created_at  timestamptz not null default now(),
  constraint chk_sv_screen check (screen in ('home', 'expenses')),
  constraint chk_sv_name check (char_length(btrim(name)) between 1 and 40),
  constraint chk_sv_query check (char_length(query) <= 4000)
);

comment on table public.saved_views is
  'Vistas de los reportes que el usuario guardó. query es lo mismo que va en la dirección de la página.';

create unique index uq_saved_views_name on public.saved_views (user_id, screen, lower(btrim(name)));

alter table public.saved_views enable row level security;

create policy "saved_views_owner" on public.saved_views
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ─── Límite de gasto por tarjeta o cuenta ───────────────────────────────────
create table public.spending_limits (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  card_id     uuid references public.credit_cards(id) on delete cascade,
  account_id  uuid references public.accounts(id) on delete cascade,
  amount      numeric(15,2) not null,
  alert_pct   smallint not null default 80,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint chk_sl_source check (num_nonnulls(card_id, account_id) = 1),
  constraint chk_sl_amount check (amount > 0),
  constraint chk_sl_alert check (alert_pct between 1 and 100),
  constraint uq_spending_limits_card unique (card_id),
  constraint uq_spending_limits_account unique (account_id)
);

comment on table public.spending_limits is
  'Cuánto quiere gastar el usuario al mes, como máximo, en una tarjeta o cuenta. En la moneda de esa tarjeta o cuenta.';

create index idx_spending_limits_user on public.spending_limits (user_id);

create trigger trg_spending_limits_updated_at
  before update on public.spending_limits
  for each row execute function public.set_updated_at();

alter table public.spending_limits enable row level security;

create policy "spending_limits_owner" on public.spending_limits
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Guarda «mismo dueño» para card_id y account_id (la función las descubre sola).
select public.install_same_owner_guards();
