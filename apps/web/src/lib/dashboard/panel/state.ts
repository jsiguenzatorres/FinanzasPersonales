import {
  DEBT_SCOPES,
  FACT_DIMENSIONS,
  PIVOT_MEASURES,
  TIME_GRAINS,
  availableGrains,
  defaultGrain,
  isIsoDate,
  periodOf,
  type DebtScope,
  type Fact,
  type FactDimension,
  type FactFilters,
  type PeriodSelection,
  type PivotDimension,
  type PivotMeasure,
  type TimeGrain,
} from '@flowfinance/shared/utils';
import { hasInstallments } from '@/lib/installments/terms';
import { ME_KEY } from './facts';

/** Todo lo que el usuario puede elegir en el panel. Cada tarjeta se calcula a partir de este único estado. */
export interface PanelState {
  /** Movimientos propios, los hechos para familiares o amigos, o todos. */
  scope: DebtScope;
  period: PeriodSelection;
  /** En qué partes se divide el tiempo; null = la que conviene al período. */
  grain: TimeGrain | null;
  measure: PivotMeasure;
  groupBy: FactDimension;
  /** Segundo nivel del resumen. */
  detailBy: PivotDimension | null;
  columnBy: PivotDimension | null;
  filters: FactFilters;
}

/** Períodos que se ofrecen, en el orden de los botones. */
export const PERIOD_UNITS = [
  'week',
  'month',
  'bimester',
  'quarter',
  'fourmonth',
  'semester',
  'year',
] as const satisfies readonly TimeGrain[];

export const DIMENSION_LABELS: Record<PivotDimension, string> = {
  category: 'Categoría',
  group: 'Grupo',
  moneyClass: 'Necesidad o deseo',
  payment: 'Fuente utilizada',
  terms: 'Forma de pago',
  merchant: 'Comercio',
  weekday: 'Día de la semana',
  space: 'Espacio',
  person: 'Persona',
  flow: 'Gasto o ingreso',
  time: 'Período',
};

/** Variables por las que se puede agrupar y filtrar, en el orden en que se ofrecen. */
export const GROUP_DIMENSIONS = [
  'category',
  'group',
  'payment',
  'terms',
  'merchant',
  'moneyClass',
  'weekday',
  'space',
  'person',
  'flow',
] as const satisfies readonly FactDimension[];

/** Solo se ofrecen las variables que separan algo: con un único espacio, sin cuotas o viendo solo lo propio, sobran. */
export function usefulDimensions(
  labels: Record<FactDimension, Record<string, string>>,
  scope: DebtScope,
): FactDimension[] {
  return GROUP_DIMENSIONS.filter((dimension) => {
    if (dimension === 'space') return Object.keys(labels.space).length > 1;
    if (dimension === 'terms') return hasInstallments(Object.keys(labels.terms));
    return dimension !== 'person' || scope !== 'own';
  });
}

export const MEASURE_LABELS: Record<PivotMeasure, string> = {
  expense: 'Gastos',
  income: 'Ingresos',
  net: 'Balance',
  count: 'N.º de movimientos',
  average: 'Gasto promedio',
};

/** El orden y los nombres de «de quién»; primero lo propio, que es lo que se ve al entrar. */
export const PANEL_SCOPES: readonly { value: DebtScope; label: string }[] = [
  { value: 'own', label: 'Propio' },
  { value: 'family', label: 'Familiares o amigos' },
  { value: 'all', label: 'Todo' },
];

export function scopeFacts(facts: readonly Fact[], scope: DebtScope): readonly Fact[] {
  if (scope === 'all') return facts;
  return facts.filter((fact) => (fact.person === ME_KEY) === (scope === 'own'));
}

/** Cambia de vista. Al pasar a familiares se agrupa por persona, que es lo primero que se quiere saber. */
export function withScope(state: PanelState, scope: DebtScope): PanelState {
  const groupBy = scope === 'family' && state.scope !== 'family' ? 'person' : state.groupBy;
  return normalize({ ...state, scope, groupBy });
}

export function initialState(today: string): PanelState {
  return {
    scope: 'own',
    period: periodOf(today, 'month'),
    grain: null,
    measure: 'expense',
    groupBy: 'category',
    detailBy: null,
    columnBy: null,
    filters: {},
  };
}

/** La división del tiempo que se usa: la elegida si cabe en el período; si no, la que conviene. */
export function effectiveGrain(state: PanelState): TimeGrain {
  return state.grain && availableGrains(state.period).includes(state.grain)
    ? state.grain
    : defaultGrain(state.period);
}

function oneOf<T extends string>(options: readonly T[], value: string | null): T | null {
  return options.includes(value as T) ? (value as T) : null;
}

/** Lee el estado de la dirección de la página. Lo que no se entiende se ignora y queda en su valor inicial. */
export function parseState(
  params: URLSearchParams,
  today: string,
  base: PanelState = initialState(today),
): PanelState {
  const state = { ...base, filters: { ...base.filters } };

  const [unit, from, to] = (params.get('p') ?? '').split('~');
  if (unit === 'custom' && isIsoDate(from) && isIsoDate(to) && from <= to) {
    state.period = { unit: 'custom', from, to };
  } else {
    const grain = oneOf(TIME_GRAINS, unit ?? null);
    if (grain) state.period = periodOf(isIsoDate(from) ? from : today, grain);
  }

  state.scope = oneOf(DEBT_SCOPES, params.get('o')) ?? state.scope;
  const dimensions: readonly PivotDimension[] = [...GROUP_DIMENSIONS, 'time'];
  state.grain = oneOf(TIME_GRAINS, params.get('d'));
  state.measure = oneOf(PIVOT_MEASURES, params.get('m')) ?? state.measure;
  state.groupBy = oneOf(GROUP_DIMENSIONS, params.get('g')) ?? state.groupBy;
  if (params.has('g2')) state.detailBy = oneOf(dimensions, params.get('g2'));
  if (params.has('c')) state.columnBy = oneOf(dimensions, params.get('c'));
  for (const dimension of FACT_DIMENSIONS) {
    const values = [...new Set(params.getAll(`f.${dimension}`).filter(Boolean))];
    if (values.length > 0) state.filters[dimension] = values;
  }
  return normalize(state);
}

/** Escribe solo lo que difiere del inicio, así la dirección queda limpia si no se ha tocado nada. */
export function serializeState(
  state: PanelState,
  today: string,
  base: PanelState = initialState(today),
): URLSearchParams {
  const params = new URLSearchParams();
  if (state.scope !== base.scope) params.set('o', state.scope);
  const { unit, from, to } = state.period;
  if (unit === 'custom') params.set('p', `custom~${from}~${to}`);
  else if (from === periodOf(today, unit).from) {
    // El período en curso se guarda sin fecha: mañana seguirá siendo «este mes».
    if (unit !== base.period.unit) params.set('p', unit);
  } else params.set('p', `${unit}~${from}`);

  if (state.grain) params.set('d', state.grain);
  if (state.measure !== base.measure) params.set('m', state.measure);
  if (state.groupBy !== base.groupBy) params.set('g', state.groupBy);
  // «no»: quitó a propósito un nivel con el que la pantalla se abre.
  if (state.detailBy !== base.detailBy) params.set('g2', state.detailBy ?? 'no');
  if (state.columnBy !== base.columnBy) params.set('c', state.columnBy ?? 'no');
  for (const dimension of FACT_DIMENSIONS) {
    for (const value of state.filters[dimension] ?? []) params.append(`f.${dimension}`, value);
  }
  return params;
}

/**
 * Una variable no puede estar a la vez en dos lugares del resumen: gana la agrupación principal. Viendo solo lo propio
 * no hay personas que separar, así que «Persona» se quita de todas partes.
 */
export function normalize(state: PanelState): PanelState {
  const own = state.scope === 'own';
  const groupBy = own && state.groupBy === 'person' ? 'category' : state.groupBy;
  const usable = (dimension: PivotDimension | null, ...taken: (PivotDimension | null)[]) =>
    taken.includes(dimension) || (own && dimension === 'person') ? null : dimension;
  const detailBy = usable(state.detailBy, groupBy);
  const columnBy = usable(state.columnBy, groupBy, detailBy);
  let { filters } = state;
  if (own && filters.person) {
    const { person: _removed, ...rest } = filters;
    filters = rest;
  }
  return { ...state, groupBy, detailBy, columnBy, filters };
}

/** Agrega o quita un valor del filtro de una variable. */
export function toggleFilter(
  filters: FactFilters,
  dimension: FactDimension,
  value: string,
): FactFilters {
  const current = filters[dimension] ?? [];
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  const { [dimension]: _removed, ...rest } = filters;
  return next.length > 0 ? { ...rest, [dimension]: next } : rest;
}

export function countFilters(filters: FactFilters): number {
  return FACT_DIMENSIONS.reduce((sum, dimension) => sum + (filters[dimension]?.length ?? 0), 0);
}
