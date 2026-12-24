-- ===========================================================================
-- NovaCashtera — Categorías de gasto de viaje configurables (paso «expandir»)
-- ===========================================================================
-- trip_expenses.category es un enum de Postgres (trip_expense_category, 8 valores
-- fijos): agregar una categoría propia exige cambiar la base. Igual que los tipos
-- de ingreso, de meta, de activo y de deuda (20261224100600 y 20261224110000), se
-- pasa al catálogo por el método de dos pasos (expandir / contraer):
--
--   PASO 1 — ESTA MIGRACIÓN (expandir): se agrega trip_expenses.category_id →
--     catalog_items y el trigger genérico sync_enum_catalog() mantiene sincronizados
--     el enum y el id en los dos sentidos (una categoría propia, p. ej. «Propinas»,
--     se apoya en uno de los 8 valores internos). La versión actual de la app sigue
--     funcionando sin tocarla, así que puede aplicarse ANTES de publicar la nueva.
--
--   PASO 2 — migración futura (contraer): cuando ninguna pantalla lea el enum, se
--     hace NOT NULL category_id y se elimina el enum. NO se incluye aquí.
--
-- Ninguna lógica ni reporte depende de estos valores (solo son etiquetas) y los
-- gastos de viaje son del dueño (la política te_owner), así que un catálogo
-- personal basta. Los tipos de espacio compartido (collab_kind) NO se pasan al
-- catálogo a propósito: son un dato del espacio que ven todos sus miembros, y el
-- catálogo es de cada usuario.
-- ===========================================================================

-- ─── Nuevo tipo de catálogo ─────────────────────────────────────────────────
alter table public.catalog_items drop constraint if exists catalog_items_kind_check;
alter table public.catalog_items add constraint catalog_items_kind_check
  check (kind in ('bank', 'income_type', 'loan_category', 'loan_delivery_mode', 'relationship',
                  'goal_type', 'asset_type', 'liability_type', 'trip_expense_category'));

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
  or (kind in ('bank', 'loan_category', 'relationship') and behavior is null)
);

comment on column public.catalog_items.behavior is
  'Valor interno al que se apoya el elemento cuando hay lógica o reportes asociados: loan_delivery_mode → forma de entrega; income_type, goal_type, asset_type, liability_type y trip_expense_category → valor del enum correspondiente. NULL en el resto.';

-- ─── Siembra de valores por defecto (misma función, con las categorías de viaje) ──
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
    (p_user, 'trip_expense_category', 'other',      'Otro',        'other',      8)
  on conflict do nothing;
end;
$$;

-- Usuarios que ya existen.
select public.seed_user_catalogs(id) from public.users;

-- ─── Columna nueva y sincronía con el enum ──────────────────────────────────
alter table public.trip_expenses
  add column category_id uuid references public.catalog_items(id);

create index idx_te_category_id on public.trip_expenses (category_id) where category_id is not null;

-- Los gastos existentes se enlazan con la categoría sembrada de su mismo valor.
update public.trip_expenses e
   set category_id = c.id
  from public.catalog_items c
 where c.user_id = e.user_id and c.kind = 'trip_expense_category' and c.code = e.category::text;

create trigger trg_trip_expenses_sync_category
  before insert or update on public.trip_expenses
  for each row execute function public.sync_enum_catalog('category', 'category_id', 'trip_expense_category');

create trigger trg_catalog_kind
  before insert or update on public.trip_expenses
  for each row execute function public.enforce_catalog_kind('category_id:trip_expense_category');

comment on column public.trip_expenses.category_id is
  'Categoría del gasto de viaje del catálogo del usuario. `category` (enum) se deduce de su comportamiento mientras no se complete el paso «contraer».';

-- Guarda «mismo dueño» para la referencia nueva (la función la descubre sola).
select public.install_same_owner_guards();
