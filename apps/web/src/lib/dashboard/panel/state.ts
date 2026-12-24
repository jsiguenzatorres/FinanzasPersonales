import {
  FACT_DIMENSIONS,
  PIVOT_MEASURES,
  TIME_GRAINS,
  availableGrains,
  defaultGrain,
  isIsoDate,
  periodOf,
  type FactDimension,
  type FactFilters,
  type PeriodSelection,
  type PivotDimension,
  type PivotMeasure,
  type TimeGrain,
} from '@flowfinance/shared/utils';

/** Todo lo que el usuario puede elegir en el panel. Cada tarjeta se calcula a partir de este único estado. */
export interface PanelState {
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
  payment: 'Cuenta o tarjeta',
  merchant: 'Comercio',
  weekday: 'Día de la semana',
  space: 'Espacio',
  flow: 'Gasto o ingreso',
  time: 'Período',
};

/** Variables por las que se puede agrupar y filtrar, en el orden en que se ofrecen. */
export const GROUP_DIMENSIONS = [
  'category',
  'group',
  'payment',
  'merchant',
  'moneyClass',
  'weekday',
  'space',
  'flow',
] as const satisfies readonly FactDimension[];

export const MEASURE_LABELS: Record<PivotMeasure, string> = {
  expense: 'Gastos',
  income: 'Ingresos',
  net: 'Balance',
  count: 'N.º de movimientos',
  average: 'Gasto promedio',
};

export function initialState(today: string): PanelState {
  return {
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
export function parseState(params: URLSearchParams, today: string): PanelState {
  const state = initialState(today);

  const [unit, from, to] = (params.get('p') ?? '').split('~');
  if (unit === 'custom' && isIsoDate(from) && isIsoDate(to) && from <= to) {
    state.period = { unit: 'custom', from, to };
  } else {
    const grain = oneOf(TIME_GRAINS, unit ?? null);
    if (grain) state.period = periodOf(isIsoDate(from) ? from : today, grain);
  }

  const dimensions: readonly PivotDimension[] = [...GROUP_DIMENSIONS, 'time'];
  state.grain = oneOf(TIME_GRAINS, params.get('d'));
  state.measure = oneOf(PIVOT_MEASURES, params.get('m')) ?? state.measure;
  state.groupBy = oneOf(GROUP_DIMENSIONS, params.get('g')) ?? state.groupBy;
  state.detailBy = oneOf(dimensions, params.get('g2'));
  state.columnBy = oneOf(dimensions, params.get('c'));
  for (const dimension of FACT_DIMENSIONS) {
    const values = [...new Set(params.getAll(`f.${dimension}`).filter(Boolean))];
    if (values.length > 0) state.filters[dimension] = values;
  }
  return normalize(state);
}

/** Escribe solo lo que difiere del inicio, así la dirección queda limpia si no se ha tocado nada. */
export function serializeState(state: PanelState, today: string): URLSearchParams {
  const base = initialState(today);
  const params = new URLSearchParams();
  const { unit, from, to } = state.period;
  if (unit === 'custom') params.set('p', `custom~${from}~${to}`);
  else if (from === periodOf(today, unit).from) {
    // El período en curso se guarda sin fecha: mañana seguirá siendo «este mes».
    if (unit !== base.period.unit) params.set('p', unit);
  } else params.set('p', `${unit}~${from}`);

  if (state.grain) params.set('d', state.grain);
  if (state.measure !== base.measure) params.set('m', state.measure);
  if (state.groupBy !== base.groupBy) params.set('g', state.groupBy);
  if (state.detailBy) params.set('g2', state.detailBy);
  if (state.columnBy) params.set('c', state.columnBy);
  for (const dimension of FACT_DIMENSIONS) {
    for (const value of state.filters[dimension] ?? []) params.append(`f.${dimension}`, value);
  }
  return params;
}

/** Una variable no puede estar a la vez en dos lugares del resumen: gana la agrupación principal. */
export function normalize(state: PanelState): PanelState {
  const detailBy = state.detailBy === state.groupBy ? null : state.detailBy;
  const columnBy =
    state.columnBy === state.groupBy || state.columnBy === detailBy ? null : state.columnBy;
  return { ...state, detailBy, columnBy };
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
