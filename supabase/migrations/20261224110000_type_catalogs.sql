-- ===========================================================================
-- NovaCashtera — Tipos de meta, de activo y de deuda/pasivo configurables (paso «expandir»)
-- ===========================================================================
-- Las metas (goals.type), los activos manuales (manual_assets.type), los pasivos
-- manuales (manual_liabilities.type) y las deudas (debts.type) guardan su tipo en
-- enums de Postgres (goal_type, asset_type, liability_type). Agregar un tipo propio
-- exige cambiar la base, así que se pasan al catálogo por el mismo método seguro
-- de dos pasos que los tipos de ingreso (20261224100600):
--
--   PASO 1 — ESTA MIGRACIÓN (expandir): se agregan goal_type_id / asset_type_id /
--     liability_type_id → catalog_items y un trigger mantiene sincronizados los
--     dos campos en los dos sentidos:
--       · si se elige un tipo del catálogo, el enum se deduce de su `behavior`
--         (un tipo propio, p. ej. «Moto», se apoya en uno de los valores internos);
--       · si solo se escribe el enum (código antiguo), se enlaza el tipo sembrado.
--     La versión actual de la app sigue funcionando sin tocarla, así que esta
--     migración puede aplicarse ANTES de publicar la versión nueva.
--
--   PASO 2 — migración futura (contraer): cuando ninguna pantalla lea el enum, se
--     hace NOT NULL el id y se eliminan los enums. NO se incluye aquí a propósito.
--
-- Los tipos de deuda y de pasivo manual comparten un solo catálogo («liability_type»):
-- ambos usan el mismo enum liability_type. Ninguna lógica depende de estos valores:
-- son solo etiquetas, así que no hay riesgo para reportes.
-- ===========================================================================

-- ─── Nuevos tipos de catálogo ───────────────────────────────────────────────
alter table public.catalog_items drop constraint if exists catalog_items_kind_check;
alter table public.catalog_items add constraint catalog_items_kind_check
  check (kind in ('bank', 'income_type', 'loan_category', 'loan_delivery_mode', 'relationship',
                  'goal_type', 'asset_type', 'liability_type'));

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
  or (kind in ('bank', 'loan_category', 'relationship') and behavior is null)
);

comment on column public.catalog_items.behavior is
  'Valor interno al que se apoya el elemento cuando hay lógica o reportes asociados: loan_delivery_mode → forma de entrega; income_type, goal_type, asset_type y liability_type → valor del enum correspondiente. NULL en el resto.';

-- ─── Siembra de valores por defecto (misma función, con los tipos nuevos) ────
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
    (p_user, 'liability_type', 'other',         'Otra',                 'other',         5)
  on conflict do nothing;
end;
$$;

-- Usuarios que ya existen.
select public.seed_user_catalogs(id) from public.users;

-- ─── Columnas nuevas ────────────────────────────────────────────────────────
alter table public.goals
  add column goal_type_id uuid references public.catalog_items(id);
alter table public.manual_assets
  add column asset_type_id uuid references public.catalog_items(id);
alter table public.manual_liabilities
  add column liability_type_id uuid references public.catalog_items(id);
alter table public.debts
  add column liability_type_id uuid references public.catalog_items(id);

create index idx_goals_type_id on public.goals (goal_type_id) where goal_type_id is not null;
create index idx_manual_assets_type_id on public.manual_assets (asset_type_id) where asset_type_id is not null;
create index idx_manual_liabilities_type_id on public.manual_liabilities (liability_type_id) where liability_type_id is not null;
create index idx_debts_type_id on public.debts (liability_type_id) where liability_type_id is not null;

-- ─── Trigger genérico: enum e id siempre coherentes ─────────────────────────
-- Argumentos: 'columna_enum', 'columna_id', 'kind'. Es la misma lógica de
-- sync_income_type() pero para cualquier tabla con user_id.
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
     where c.user_id = (v_new ->> 'user_id')::uuid
       and c.kind = v_kind
       and c.code = (v_new ->> v_enum_col)
     limit 1;
    new := jsonb_populate_record(new, jsonb_build_object(v_id_col, v_linked));
  end if;
  return new;
end;
$$;

comment on function public.sync_enum_catalog() is
  'Trigger BEFORE INSERT/UPDATE: el enum (p. ej. goals.type) y su id de catálogo (goal_type_id) siempre coherentes. Argumentos: columna_enum, columna_id, kind. Desaparece en el paso «contraer».';

-- Los datos existentes se enlazan con el elemento sembrado de su mismo valor.
-- (El relleno se hace antes de instalar los triggers de sincronización: no los necesita.)
update public.goals g
   set goal_type_id = c.id
  from public.catalog_items c
 where c.user_id = g.user_id and c.kind = 'goal_type' and c.code = g.type::text;

update public.manual_assets a
   set asset_type_id = c.id
  from public.catalog_items c
 where c.user_id = a.user_id and c.kind = 'asset_type' and c.code = a.type::text;

update public.manual_liabilities l
   set liability_type_id = c.id
  from public.catalog_items c
 where c.user_id = l.user_id and c.kind = 'liability_type' and c.code = l.type::text;

update public.debts d
   set liability_type_id = c.id
  from public.catalog_items c
 where c.user_id = d.user_id and c.kind = 'liability_type' and c.code = d.type::text;

create trigger trg_goals_sync_type
  before insert or update on public.goals
  for each row execute function public.sync_enum_catalog('type', 'goal_type_id', 'goal_type');
create trigger trg_manual_assets_sync_type
  before insert or update on public.manual_assets
  for each row execute function public.sync_enum_catalog('type', 'asset_type_id', 'asset_type');
create trigger trg_manual_liabilities_sync_type
  before insert or update on public.manual_liabilities
  for each row execute function public.sync_enum_catalog('type', 'liability_type_id', 'liability_type');
create trigger trg_debts_sync_type
  before insert or update on public.debts
  for each row execute function public.sync_enum_catalog('type', 'liability_type_id', 'liability_type');

-- El elemento elegido tiene que ser del tipo de catálogo correcto.
create trigger trg_catalog_kind
  before insert or update on public.goals
  for each row execute function public.enforce_catalog_kind('goal_type_id:goal_type');
create trigger trg_catalog_kind
  before insert or update on public.manual_assets
  for each row execute function public.enforce_catalog_kind('asset_type_id:asset_type');
create trigger trg_catalog_kind
  before insert or update on public.manual_liabilities
  for each row execute function public.enforce_catalog_kind('liability_type_id:liability_type');
create trigger trg_catalog_kind
  before insert or update on public.debts
  for each row execute function public.enforce_catalog_kind('liability_type_id:liability_type');

comment on column public.goals.goal_type_id is
  'Tipo de meta del catálogo del usuario. `type` (enum) se deduce de su comportamiento mientras no se complete el paso «contraer».';
comment on column public.manual_assets.asset_type_id is
  'Tipo de activo del catálogo del usuario. `type` (enum) se deduce de su comportamiento.';
comment on column public.manual_liabilities.liability_type_id is
  'Tipo de pasivo del catálogo del usuario. `type` (enum) se deduce de su comportamiento.';
comment on column public.debts.liability_type_id is
  'Tipo de deuda del catálogo del usuario. `type` (enum) se deduce de su comportamiento.';

-- Guardas «mismo dueño» para las referencias nuevas (la función las descubre sola).
select public.install_same_owner_guards();
