-- ===========================================================================
-- NovaCashtera — Catálogos editables por usuario (catalog_items)
-- ===========================================================================
-- Hasta ahora varias listas de los formularios estaban fijas en el código o en
-- un enum de Postgres: tipos de ingreso, bancos, categoría de destino y
-- modalidad de entrega de los préstamos, parentesco. El usuario necesita poder
-- renombrarlas, ocultarlas y agregar las suyas (también desde el propio
-- formulario). Esta tabla las guarda todas, una fila por elemento y usuario.
--
-- Diseño (ver PLAN-DE-TRABAJO.md, «Configuración de la app y catálogos
-- configurables»):
--   · Cada usuario tiene SU copia, sembrada con los valores por defecto al
--     crearse (seed_user_catalogs) y para los usuarios que ya existen. Todo es
--     editable: no hay filas «del sistema» compartidas que haya que ocultar.
--   · `kind` dice de qué lista es. `code` es una clave interna estable de los
--     valores sembrados (no cambia aunque el usuario renombre la etiqueta).
--   · `behavior` es el valor interno al que se apoya el elemento cuando el
--     sistema tiene lógica asociada: la modalidad de entrega de un préstamo
--     (efectivo, tarjeta…) decide si se pide cuenta o tarjeta y qué movimiento
--     se genera, y el tipo de ingreso se sigue guardando en el enum
--     income_type mientras la app y los reportes se migran. Un elemento propio
--     se apoya en uno de esos valores («Depósito en ventanilla» → transfer).
--   · kind, code, behavior y user_id NO cambian después de crear el elemento:
--     cambiar el comportamiento de algo ya usado alteraría lo registrado.
--   · Lo que está en uso no se borra, se archiva: las llaves foráneas que lo
--     referencian (NO ACTION) lo impiden, y el borrado en cascada al eliminar
--     la cuenta del usuario sigue funcionando.
-- ===========================================================================

create table public.catalog_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  kind        text not null
    check (kind in ('bank', 'income_type', 'loan_category', 'loan_delivery_mode', 'relationship')),
  code        text,
  label       text not null,
  behavior    text,
  sort_order  integer not null default 1000,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint chk_catalog_label check (char_length(btrim(label)) between 1 and 60),
  constraint chk_catalog_code  check (code is null or char_length(code) between 1 and 40),
  -- coalesce(..., false): con behavior NULL el IN da NULL y un CHECK deja pasar los NULL.
  constraint chk_catalog_behavior check (
    (kind = 'loan_delivery_mode'
       and coalesce(behavior in ('cash', 'transfer', 'debit', 'credit_purchase', 'credit_cash_advance', 'bitcoin', 'crypto'), false))
    or (kind = 'income_type'
       and coalesce(behavior in ('salary', 'freelance', 'rental', 'investment_yield', 'loan_payment', 'business', 'eventual', 'other'), false))
    or (kind in ('bank', 'loan_category', 'relationship') and behavior is null)
  )
);

-- Un valor sembrado no se duplica aunque el usuario lo renombre (la siembra es idempotente).
create unique index uq_catalog_user_kind_code
  on public.catalog_items (user_id, kind, code)
  where code is not null;

-- Sin dos elementos activos con el mismo nombre en la misma lista (sin distinguir mayúsculas).
create unique index uq_catalog_user_kind_label
  on public.catalog_items (user_id, kind, lower(btrim(label)))
  where archived_at is null;

create index idx_catalog_user_kind
  on public.catalog_items (user_id, kind, sort_order, label);

create trigger trg_catalog_items_updated_at
  before update on public.catalog_items
  for each row execute function public.set_updated_at();

create or replace function public.catalog_items_immutable_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id
     or new.kind is distinct from old.kind
     or new.code is distinct from old.code
     or new.behavior is distinct from old.behavior then
    raise exception 'user_id, kind, code y behavior de un elemento de catálogo no se pueden cambiar; crea otro elemento'
      using errcode = '23514';
  end if;
  new.label := btrim(new.label);
  return new;
end;
$$;

create trigger trg_catalog_items_immutable
  before update on public.catalog_items
  for each row execute function public.catalog_items_immutable_columns();

create or replace function public.catalog_items_trim_label()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.label := btrim(new.label);
  return new;
end;
$$;

create trigger trg_catalog_items_trim
  before insert on public.catalog_items
  for each row execute function public.catalog_items_trim_label();

alter table public.catalog_items enable row level security;

create policy "catalog_items_owner" on public.catalog_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

comment on table public.catalog_items is
  'Listas editables por usuario (bancos, tipos de ingreso, categoría de destino y modalidad de entrega de préstamos, parentesco). Cada usuario tiene su copia sembrada con seed_user_catalogs().';
comment on column public.catalog_items.code is
  'Clave interna estable de los valores sembrados (NULL en los propios). No cambia al renombrar.';
comment on column public.catalog_items.behavior is
  'Valor interno al que se apoya el elemento cuando hay lógica asociada: loan_delivery_mode → forma de entrega; income_type → valor del enum income_type. NULL en el resto.';

-- ─── Referencias a un elemento de catálogo: el tipo tiene que coincidir ───────
-- Argumentos del trigger: 'columna:kind', uno por referencia. Corre con los
-- permisos de quien escribe, así que RLS ya oculta los elementos ajenos (la
-- pertenencia al mismo usuario la comprueba además trg_same_owner).
create or replace function public.enforce_catalog_kind()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_arg  text;
  v_col  text;
  v_kind text;
  v_ref  uuid;
  v_new  jsonb := to_jsonb(new);
  v_old  jsonb;
begin
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
  end if;

  foreach v_arg in array tg_argv loop
    v_col  := split_part(v_arg, ':', 1);
    v_kind := split_part(v_arg, ':', 2);
    v_ref  := nullif(v_new ->> v_col, '')::uuid;

    if v_ref is null then
      continue;
    end if;
    if tg_op = 'UPDATE' and (v_old ->> v_col) is not distinct from (v_new ->> v_col) then
      continue;
    end if;

    if not exists (select 1 from public.catalog_items c where c.id = v_ref and c.kind = v_kind) then
      raise exception 'La referencia % de % no es un elemento de catálogo de tipo % (o no existe)',
        v_col, tg_table_name, v_kind
        using errcode = '23503';
    end if;
  end loop;

  return new;
end;
$$;

comment on function public.enforce_catalog_kind() is
  'Trigger BEFORE INSERT/UPDATE: cada argumento "columna:kind" debe apuntar a un catalog_items de ese tipo.';

-- ─── Siembra de valores por defecto ─────────────────────────────────────────
-- Idempotente: si el elemento ya existe (por código o por nombre) no hace nada.
create or replace function public.seed_user_catalogs(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.catalog_items (user_id, kind, code, label, behavior, sort_order) values
    -- Tipos de ingreso: mismos valores del enum income_type
    (p_user, 'income_type', 'salary',           'Ingreso laboral',              'salary',           1),
    (p_user, 'income_type', 'freelance',        'Freelance / Proyectos',        'freelance',        2),
    (p_user, 'income_type', 'rental',           'Renta de inmuebles',           'rental',           3),
    (p_user, 'income_type', 'investment_yield', 'Rendimientos / Inversiones',   'investment_yield', 4),
    (p_user, 'income_type', 'loan_payment',     'Abono de préstamo',            'loan_payment',     5),
    (p_user, 'income_type', 'business',         'Negocio propio',               'business',         6),
    (p_user, 'income_type', 'eventual',         'Eventual',                     'eventual',         7),
    (p_user, 'income_type', 'other',            'Otro',                         'other',            8),
    -- Bancos
    (p_user, 'bank', 'bac',         'BAC Credomatic',   null, 1),
    (p_user, 'bank', 'agricola',    'Banco Agrícola',   null, 2),
    (p_user, 'bank', 'cuscatlan',   'Banco Cuscatlán',  null, 3),
    (p_user, 'bank', 'davivienda',  'Davivienda',       null, 4),
    (p_user, 'bank', 'promerica',   'Banco Promerica',  null, 5),
    (p_user, 'bank', 'hipotecario', 'Banco Hipotecario', null, 6),
    (p_user, 'bank', 'azul',        'Banco Azul',       null, 7),
    (p_user, 'bank', 'otro',        'Otro',             null, 8),
    -- Categoría de destino de un préstamo familiar
    (p_user, 'loan_category', 'alimentos',      'Alimentos',               null, 1),
    (p_user, 'loan_category', 'reparacion_hogar', 'Reparación hogar',      null, 2),
    (p_user, 'loan_category', 'reparacion_carro', 'Reparación carro',      null, 3),
    (p_user, 'loan_category', 'colegiatura',    'Colegiatura',             null, 4),
    (p_user, 'loan_category', 'servicios',      'Recibos / servicios',     null, 5),
    (p_user, 'loan_category', 'medicos',        'Gastos médicos',          null, 6),
    (p_user, 'loan_category', 'deudas',         'Deudas / créditos',       null, 7),
    (p_user, 'loan_category', 'ropa',           'Ropa',                    null, 8),
    (p_user, 'loan_category', 'evento',         'Evento / celebración',    null, 9),
    (p_user, 'loan_category', 'negocio',        'Herramientas / negocio',  null, 10),
    (p_user, 'loan_category', 'viaje',          'Viaje / transporte',      null, 11),
    (p_user, 'loan_category', 'otro',           'Otro',                    null, 12),
    -- Modalidad de entrega de un préstamo familiar (cada una se apoya en su valor interno)
    (p_user, 'loan_delivery_mode', 'cash',                'Efectivo',                              'cash',                1),
    (p_user, 'loan_delivery_mode', 'transfer',            'Transferencia',                         'transfer',            2),
    (p_user, 'loan_delivery_mode', 'debit',               'Débito',                                'debit',               3),
    (p_user, 'loan_delivery_mode', 'credit_purchase',     'Compra con tarjeta para el familiar',   'credit_purchase',     4),
    (p_user, 'loan_delivery_mode', 'credit_cash_advance', 'Retiro de efectivo con tarjeta',        'credit_cash_advance', 5),
    (p_user, 'loan_delivery_mode', 'bitcoin',             'Bitcoin',                               'bitcoin',             6),
    (p_user, 'loan_delivery_mode', 'crypto',              'Otra criptomoneda',                     'crypto',              7),
    -- Parentesco de un contacto
    (p_user, 'relationship', 'spouse',      'Esposo/a',                null, 1),
    (p_user, 'relationship', 'child',       'Hijo/a',                  null, 2),
    (p_user, 'relationship', 'father',      'Padre',                   null, 3),
    (p_user, 'relationship', 'mother',      'Madre',                   null, 4),
    (p_user, 'relationship', 'sibling',     'Hermano/a',               null, 5),
    (p_user, 'relationship', 'grandparent', 'Abuelo/a',                null, 6),
    (p_user, 'relationship', 'uncle_aunt',  'Tío/a',                   null, 7),
    (p_user, 'relationship', 'cousin',      'Primo/a',                 null, 8),
    (p_user, 'relationship', 'friend',      'Amigo/a',                 null, 9),
    (p_user, 'relationship', 'coworker',    'Compañero/a de trabajo',  null, 10),
    (p_user, 'relationship', 'landlord',    'Propietario/a',           null, 11),
    (p_user, 'relationship', 'neighbor',    'Vecino/a',                null, 12),
    (p_user, 'relationship', 'other',       'Otro',                    null, 13)
  on conflict do nothing;
end;
$$;

comment on function public.seed_user_catalogs(uuid) is
  'Siembra (idempotente) los valores por defecto de los catálogos de un usuario.';

-- Solo la usan el trigger de alta de usuario, la migración y ensure_my_catalogs().
revoke all on function public.seed_user_catalogs(uuid) from public, anon, authenticated;

-- Al crearse el perfil del usuario. Un fallo al sembrar NUNCA debe impedir el registro:
-- se avisa y la app lo repara con ensure_my_catalogs() en la primera visita.
create or replace function public.seed_catalogs_on_user_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform public.seed_user_catalogs(new.id);
  exception when others then
    raise warning 'No se pudieron sembrar los catálogos de %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function public.seed_catalogs_on_user_insert() from public, anon, authenticated;

create trigger trg_users_seed_catalogs
  after insert on public.users
  for each row execute function public.seed_catalogs_on_user_insert();

-- Reparación desde la app: siembra solo si el usuario no tiene ningún elemento (así no
-- vuelve a crear un valor por defecto que borró a propósito).
create or replace function public.ensure_my_catalogs()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return;
  end if;
  if not exists (select 1 from public.catalog_items where user_id = v_uid) then
    perform public.seed_user_catalogs(v_uid);
  end if;
end;
$$;

revoke all on function public.ensure_my_catalogs() from public, anon;
grant execute on function public.ensure_my_catalogs() to authenticated;

-- Usuarios que ya existen.
select public.seed_user_catalogs(id) from public.users;

-- Las guardas de referencia entre usuarios (trg_same_owner) para las columnas que
-- apuntan a catalog_items se instalan al final del paquete (20261224100800).
