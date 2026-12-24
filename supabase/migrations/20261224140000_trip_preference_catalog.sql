-- ===========================================================================
-- NovaCashtera — Preferencias de viaje configurables
-- ===========================================================================
-- Las 8 preferencias con las que se arma el itinerario de Neto (playas, naturaleza,
-- museos y cultura…) estaban fijas en el código. Pasan al catálogo del usuario.
--
-- A diferencia de los demás catálogos NO hay columna ni enum que migrar: una
-- preferencia no se guarda en ninguna tabla propia, solo dentro del itinerario ya
-- generado (trips.ai_itinerary, jsonb). Por eso esta migración solo:
--   · admite el tipo 'trip_preference' en catalog_items (sin comportamiento: el
--     nombre del elemento ES la frase que lee el modelo, así que renombrarla cambia
--     lo que Neto entiende), y
--   · siembra las 8 de siempre para cada usuario, con la misma frase que ya se le
--     enviaba al modelo (por eso 4 nombres ganan palabras: «Naturaleza y aire libre»,
--     «Gastronomía local», «Aventura y deportes», «Relajación y descanso»).
-- Los códigos sembrados son los mismos valores de antes ('playas', 'naturaleza'…),
-- así los itinerarios ya guardados siguen reconociéndose. No cambia ninguna tabla
-- existente ni hay nada que contraer después.
-- ===========================================================================

-- ─── Nuevo tipo de catálogo ─────────────────────────────────────────────────
alter table public.catalog_items drop constraint if exists catalog_items_kind_check;
alter table public.catalog_items add constraint catalog_items_kind_check
  check (kind in ('bank', 'income_type', 'loan_category', 'loan_delivery_mode', 'relationship',
                  'goal_type', 'asset_type', 'liability_type', 'trip_expense_category', 'space_kind',
                  'trip_preference'));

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
  or (kind in ('bank', 'loan_category', 'relationship', 'trip_preference') and behavior is null)
);

-- ─── Siembra de valores por defecto (misma función, con las preferencias de viaje) ──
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
    (p_user, 'space_kind', 'other',     'Otro',                 'other',     5),
    -- Preferencias de viaje: el nombre es la frase que lee Neto al armar el itinerario
    (p_user, 'trip_preference', 'playas',         'Playas',                  null, 1),
    (p_user, 'trip_preference', 'naturaleza',     'Naturaleza y aire libre', null, 2),
    (p_user, 'trip_preference', 'museos_cultura', 'Museos y cultura',        null, 3),
    (p_user, 'trip_preference', 'gastronomia',    'Gastronomía local',       null, 4),
    (p_user, 'trip_preference', 'vida_nocturna',  'Vida nocturna',           null, 5),
    (p_user, 'trip_preference', 'aventura',       'Aventura y deportes',     null, 6),
    (p_user, 'trip_preference', 'compras',        'Compras',                 null, 7),
    (p_user, 'trip_preference', 'relajacion',     'Relajación y descanso',   null, 8)
  on conflict do nothing;
end;
$$;

-- Usuarios que ya existen (8 elementos nuevos cada uno).
select public.seed_user_catalogs(id) from public.users;
