-- ===========================================================================
-- NovaCashtera — Tipos de espacio compartido configurables (paso «expandir»)
-- ===========================================================================
-- collab_spaces.kind es un enum de Postgres (collab_kind, 5 valores fijos). Igual
-- que los tipos de ingreso, meta, activo y deuda y las categorías de gasto de
-- viaje, se pasa al catálogo por el método de dos pasos (expandir / contraer):
--
--   PASO 1 — ESTA MIGRACIÓN (expandir): se agrega collab_spaces.kind_id →
--     catalog_items y el trigger genérico sync_enum_catalog() mantiene el enum y
--     el id sincronizados en los dos sentidos. La versión actual de la app sigue
--     funcionando sin tocarla, así que puede aplicarse ANTES de publicar la nueva.
--
--   PASO 2 — migración futura (contraer): cuando ninguna pantalla lea el enum, se
--     hace NOT NULL kind_id y se elimina el enum. NO se incluye aquí.
--
-- Diferencia con los demás catálogos: el espacio lo ven TODOS sus miembros y el
-- catálogo es de cada usuario. Se resuelve así:
--   · El tipo elegido es del catálogo de QUIEN CREA el espacio (su dueño); solo el
--     dueño puede cambiarlo (la política cs_owner_modify ya lo exige).
--   · Una política nueva de SELECT deja a los miembros activos y a quien tiene una
--     invitación pendiente LEER únicamente los elementos que usan los espacios a
--     los que pertenecen (can_read_space_kind, SECURITY DEFINER para no reentrar en
--     las políticas de collab_members, el mismo patrón de has_pending_collab_invite).
--     Así renombrar un tipo se ve en todos los miembros, sin exponer el resto del
--     catálogo del dueño.
--   · Como un miembro ahora PUEDE ver un elemento ajeno, una guarda nueva
--     (enforce_collab_kind_owner) exige que el tipo sea del dueño del espacio: sin
--     ella un miembro podría crear su propio espacio usando el tipo de otro.
--     (La guarda genérica trg_same_owner no sirve aquí: exige una columna user_id y
--     collab_spaces usa owner_id.)
-- ===========================================================================

-- ─── Nuevo tipo de catálogo ─────────────────────────────────────────────────
alter table public.catalog_items drop constraint if exists catalog_items_kind_check;
alter table public.catalog_items add constraint catalog_items_kind_check
  check (kind in ('bank', 'income_type', 'loan_category', 'loan_delivery_mode', 'relationship',
                  'goal_type', 'asset_type', 'liability_type', 'trip_expense_category', 'space_kind'));

alter table public.catalog_items drop constraint chk_catalog_behavior;
alter table public.catalog_items add constraint chk_catalog_behavior check (
  (kind = 'loan_delivery_mode'
     and coalesce(behavior in ('cash', 'transfer', 'debit', 'credit_purchase', 'credit_cash_advance', 'bitcoin', 'crypto'), false))
  or (kind = 'income_type'
     and coalesce(behavior in ('salary', 'freelance', 'rental', 'investment_yield', 'loan_payment', 'business', 'eventual', 'other'), false))
  or (kind = 'goal_type'
     and coalesce(behavior in ('emergency_fund', 'savings', 'debt_payoff', 'purchase', 'travel', 'education', 'retirement', 'other'), false))
  or (kind = 'asset_type'
     and coalesce(behavior in ('cash', 'investment', 'real_estate', 'vehicle', 'collectible', 'crypto', 'other'), false))
  or (kind = 'liability_type'
     and coalesce(behavior in ('credit_card', 'personal_loan', 'mortgage', 'auto_loan', 'student_loan', 'other'), false))
  or (kind = 'trip_expense_category'
     and coalesce(behavior in ('transport', 'lodging', 'food', 'activities', 'shopping', 'fees', 'insurance', 'other'), false))
  or (kind = 'space_kind'
     and coalesce(behavior in ('couple', 'family', 'roommates', 'business', 'other'), false))
  or (kind in ('bank', 'loan_category', 'relationship') and behavior is null)
);

comment on column public.catalog_items.behavior is
  'Valor interno al que se apoya el elemento cuando hay lógica o reportes asociados: loan_delivery_mode → forma de entrega; income_type, goal_type, asset_type, liability_type, trip_expense_category y space_kind → valor del enum correspondiente. NULL en el resto.';

-- ─── Siembra de valores por defecto (misma función, con los tipos de espacio) ──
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
    (p_user, 'relationship', 'other',       'Otro',                    null, 13),
    -- Tipos de meta: mismos valores del enum goal_type
    (p_user, 'goal_type', 'emergency_fund', 'Fondo de emergencia', 'emergency_fund', 1),
    (p_user, 'goal_type', 'savings',        'Ahorro',              'savings',        2),
    (p_user, 'goal_type', 'debt_payoff',    'Pago de deuda',       'debt_payoff',    3),
    (p_user, 'goal_type', 'purchase',       'Compra grande',       'purchase',       4),
    (p_user, 'goal_type', 'travel',         'Viaje',               'travel',         5),
    (p_user, 'goal_type', 'education',      'Educación',           'education',      6),
    (p_user, 'goal_type', 'retirement',     'Retiro',              'retirement',     7),
    (p_user, 'goal_type', 'other',          'Otra',                'other',          8),
    -- Tipos de activo manual: los que ofrece el formulario (efectivo e inversión nacen de cuentas e inversiones)
    (p_user, 'asset_type', 'real_estate', 'Bienes raíces',            'real_estate', 1),
    (p_user, 'asset_type', 'vehicle',     'Vehículo',                 'vehicle',     2),
    (p_user, 'asset_type', 'collectible', 'Colección / Joyería',      'collectible', 3),
    (p_user, 'asset_type', 'crypto',      'Cripto (fuera de cuentas)', 'crypto',     4),
    (p_user, 'asset_type', 'other',       'Otro',                     'other',       5),
    -- Tipos de deuda y de pasivo manual (la tarjeta de crédito tiene su propio flujo)
    (p_user, 'liability_type', 'personal_loan', 'Préstamo personal',    'personal_loan', 1),
    (p_user, 'liability_type', 'mortgage',      'Hipoteca',             'mortgage',      2),
    (p_user, 'liability_type', 'auto_loan',     'Préstamo de auto',     'auto_loan',     3),
    (p_user, 'liability_type', 'student_loan',  'Préstamo estudiantil', 'student_loan',  4),
    (p_user, 'liability_type', 'other',         'Otra',                 'other',         5),
    -- Categorías de gasto de viaje: mismos valores del enum trip_expense_category
    (p_user, 'trip_expense_category', 'transport',  'Transporte',  'transport',  1),
    (p_user, 'trip_expense_category', 'lodging',    'Hospedaje',   'lodging',    2),
    (p_user, 'trip_expense_category', 'food',       'Comida',      'food',       3),
    (p_user, 'trip_expense_category', 'activities', 'Actividades', 'activities', 4),
    (p_user, 'trip_expense_category', 'shopping',   'Compras',     'shopping',   5),
    (p_user, 'trip_expense_category', 'fees',       'Trámites',    'fees',       6),
    (p_user, 'trip_expense_category', 'insurance',  'Seguro',      'insurance',  7),
    (p_user, 'trip_expense_category', 'other',      'Otro',        'other',      8),
    -- Tipos de espacio compartido: mismos valores del enum collab_kind
    (p_user, 'space_kind', 'couple',    'Pareja',               'couple',    1),
    (p_user, 'space_kind', 'family',    'Familia',              'family',    2),
    (p_user, 'space_kind', 'roommates', 'Compañeros de cuarto', 'roommates', 3),
    (p_user, 'space_kind', 'business',  'Negocio',              'business',  4),
    (p_user, 'space_kind', 'other',     'Otro',                 'other',     5)
  on conflict do nothing;
end;
$$;

-- Usuarios que ya existen.
select public.seed_user_catalogs(id) from public.users;

-- ─── sync_enum_catalog también para tablas cuyo dueño es owner_id ───────────
-- Igual que antes, pero el dueño sale de user_id o, si la tabla no lo tiene, de
-- owner_id (collab_spaces). Sin esto, al cambiar solo el enum el vínculo se
-- buscaría con un dueño nulo y quedaría vacío.
create or replace function public.sync_enum_catalog()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_enum_col text := tg_argv[0];
  v_id_col   text := tg_argv[1];
  v_kind     text := tg_argv[2];
  v_new      jsonb := to_jsonb(new);
  v_old      jsonb;
  v_id_new   uuid;
  v_id_old   uuid;
  v_behavior text;
  v_linked   uuid;
begin
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
  end if;
  v_id_new := nullif(v_new ->> v_id_col, '')::uuid;
  v_id_old := nullif(v_old ->> v_id_col, '')::uuid;

  if v_id_new is not null and v_id_new is distinct from v_id_old then
    -- Se eligió un elemento del catálogo: el enum se deduce de su comportamiento.
    select c.behavior into v_behavior
      from public.catalog_items c
     where c.id = v_id_new and c.kind = v_kind;
    if v_behavior is null then
      raise exception 'El tipo elegido no existe o no es tuyo'
        using errcode = '23503';
    end if;
    new := jsonb_populate_record(new, jsonb_build_object(v_enum_col, v_behavior));
  elsif (v_new ->> v_enum_col) is distinct from (v_old ->> v_enum_col)
        and v_id_new is not distinct from v_id_old then
    -- Solo cambió el enum (código antiguo): se enlaza el elemento sembrado de ese valor.
    select c.id into v_linked
      from public.catalog_items c
     where c.user_id = coalesce(nullif(v_new ->> 'user_id', '')::uuid, nullif(v_new ->> 'owner_id', '')::uuid)
       and c.kind = v_kind
       and c.code = (v_new ->> v_enum_col)
     limit 1;
    new := jsonb_populate_record(new, jsonb_build_object(v_id_col, v_linked));
  end if;
  return new;
end;
$$;

comment on function public.sync_enum_catalog() is
  'Trigger BEFORE INSERT/UPDATE: el enum (p. ej. goals.type) y su id de catálogo (goal_type_id) siempre coherentes. Argumentos: columna_enum, columna_id, kind. El dueño es user_id u owner_id. Desaparece en el paso «contraer».';

-- ─── Columna nueva y sincronía con el enum ──────────────────────────────────
alter table public.collab_spaces
  add column kind_id uuid references public.catalog_items(id);

create index idx_cs_kind_id on public.collab_spaces (kind_id) where kind_id is not null;

-- Los espacios existentes se enlazan con el tipo sembrado de su dueño. Se apaga un
-- momento el trigger de updated_at: enlazar no es una edición del espacio.
alter table public.collab_spaces disable trigger trg_cs_updated_at;
update public.collab_spaces s
   set kind_id = c.id
  from public.catalog_items c
 where c.user_id = s.owner_id and c.kind = 'space_kind' and c.code = s.kind::text;
alter table public.collab_spaces enable trigger trg_cs_updated_at;

create trigger trg_collab_spaces_sync_kind
  before insert or update on public.collab_spaces
  for each row execute function public.sync_enum_catalog('kind', 'kind_id', 'space_kind');

create trigger trg_catalog_kind
  before insert or update on public.collab_spaces
  for each row execute function public.enforce_catalog_kind('kind_id:space_kind');

-- El tipo debe ser del dueño del espacio (ver el encabezado: los miembros pueden leer el del espacio).
create or replace function public.enforce_collab_kind_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.kind_id is not distinct from old.kind_id then
    return new;
  end if;
  if not exists (
       select 1 from public.catalog_items c
        where c.id = new.kind_id and c.user_id = new.owner_id) then
    raise exception 'El tipo de espacio debe ser del catálogo del dueño del espacio'
      using errcode = '23503';
  end if;
  return new;
end;
$$;

comment on function public.enforce_collab_kind_owner() is
  'Trigger BEFORE INSERT/UPDATE en collab_spaces: kind_id debe ser un elemento del catálogo de owner_id (aunque un miembro pueda leer el del espacio).';

create trigger trg_collab_kind_owner
  before insert or update on public.collab_spaces
  for each row execute function public.enforce_collab_kind_owner();

comment on column public.collab_spaces.kind_id is
  'Tipo del espacio en el catálogo del dueño (kind = space_kind). `kind` (enum) se deduce de su comportamiento mientras no se complete el paso «contraer».';

-- ─── Los miembros leen el tipo de sus espacios ──────────────────────────────
create or replace function public.can_read_space_kind(p_item_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.collab_spaces cs
     where cs.kind_id = p_item_id
       and (cs.owner_id = auth.uid()
            or public.is_collab_member(cs.id)
            or public.has_pending_collab_invite(cs.id))
  );
$$;

comment on function public.can_read_space_kind(uuid) is
  'TRUE si el elemento de catálogo es el tipo de un espacio del que el usuario es dueño, miembro activo o invitado pendiente. SECURITY DEFINER para no reentrar en las políticas de collab_spaces ni de collab_members.';

revoke all on function public.can_read_space_kind(uuid) from public, anon;
grant execute on function public.can_read_space_kind(uuid) to authenticated;

-- Solo lectura, y solo de los elementos que usan sus espacios; escribir sigue siendo del dueño.
create policy "catalog_items_space_member_select" on public.catalog_items
  for select using (public.can_read_space_kind(id));
