import { enumeratePeriods, periodStart, type DateRange, type TimeGrain } from './periods';

/**
 * Motor de la tabla dinámica del panel: filtra, agrupa y suma movimientos por las variables que elija el usuario.
 * Es puro (sin base de datos ni pantalla) y suma en centavos enteros, así que los totales siempre cuadran con las
 * partes.
 */

/** Un gasto o un ingreso, ya en la moneda base y con las variables por las que se puede agrupar. */
export interface Fact {
  id: string;
  flow: 'expense' | 'income';
  date: string;
  /** Positivo; un reembolso es un gasto negativo. */
  amount: number;
  category: string;
  /** Grupo de la categoría (su categoría principal). */
  group: string;
  moneyClass: string;
  payment: string;
  /** Cómo se paga: de una vez, en cuotas a tasa cero o en cuotas con intereses. */
  terms: string;
  merchant: string;
  space: string;
  /** Para quién fue: el usuario o el familiar a quien se lo prestó. */
  person: string;
  /** Texto con el que se reconoce el movimiento en la lista de detalle. */
  label: string;
  /** Aclaración corta para la lista de detalle: «12 cuotas a tasa cero». */
  note?: string;
}

export const FACT_DIMENSIONS = [
  'category',
  'group',
  'moneyClass',
  'payment',
  'terms',
  'merchant',
  'space',
  'person',
  'flow',
  'weekday',
] as const;
export type FactDimension = (typeof FACT_DIMENSIONS)[number];
export type PivotDimension = FactDimension | 'time';

export const PIVOT_MEASURES = ['expense', 'income', 'net', 'count', 'average'] as const;
export type PivotMeasure = (typeof PIVOT_MEASURES)[number];

/** Valores elegidos por variable; una variable sin valores no filtra. */
export type FactFilters = Partial<Record<FactDimension, string[]>>;

/** Sumas de un grupo de movimientos, en centavos. */
export interface Aggregate {
  expense: number;
  income: number;
  expenseCount: number;
  incomeCount: number;
}

export interface PivotNode {
  key: string;
  dimension: PivotDimension;
  /** Claves desde la raíz hasta este grupo, él incluido. */
  path: string[];
  total: Aggregate;
  /** Por clave de columna; vacío si la tabla no tiene columnas. */
  cells: Record<string, Aggregate>;
  children: PivotNode[];
}

export interface PivotTable {
  rows: PivotNode[];
  columns: string[];
  /** Total general y por columna. */
  total: Aggregate;
  columnTotals: Record<string, Aggregate>;
}

export interface PivotConfig {
  rows: PivotDimension[];
  column: PivotDimension | null;
  measure: PivotMeasure;
  grain: TimeGrain;
  range: DateRange;
  /** Columnas como máximo cuando no son de tiempo; el resto se junta en «Otros». */
  maxColumns?: number;
}

/** Columna que junta las que no caben. */
export const OTHER_KEY = '__other__';

const emptyAggregate = (): Aggregate => ({
  expense: 0,
  income: 0,
  expenseCount: 0,
  incomeCount: 0,
});

function add(target: Aggregate, fact: Fact): void {
  const cents = Math.round(fact.amount * 100);
  if (fact.flow === 'expense') {
    target.expense += cents;
    target.expenseCount += 1;
  } else {
    target.income += cents;
    target.incomeCount += 1;
  }
}

export function aggregate(facts: readonly Fact[]): Aggregate {
  const total = emptyAggregate();
  for (const fact of facts) add(total, fact);
  return total;
}

/** El valor que se muestra de un grupo. El promedio es por gasto registrado; sin gastos es 0. */
export function measureValue(agg: Aggregate, measure: PivotMeasure): number {
  switch (measure) {
    case 'expense':
      return agg.expense / 100;
    case 'income':
      return agg.income / 100;
    case 'net':
      return (agg.income - agg.expense) / 100;
    case 'count':
      return agg.expenseCount + agg.incomeCount;
    case 'average':
      return agg.expenseCount === 0 ? 0 : Math.round(agg.expense / agg.expenseCount) / 100;
  }
}

/** Movimientos que cuentan para la medida: un grupo sin ninguno no aparece en la tabla. */
function relevantCount(agg: Aggregate, measure: PivotMeasure): number {
  if (measure === 'expense' || measure === 'average') return agg.expenseCount;
  if (measure === 'income') return agg.incomeCount;
  return agg.expenseCount + agg.incomeCount;
}

/** A qué grupo pertenece un movimiento según una variable. */
export function memberOf(fact: Fact, dimension: PivotDimension, grain: TimeGrain): string {
  switch (dimension) {
    case 'time':
      return periodStart(fact.date, grain);
    case 'weekday':
      // 1 = lunes … 7 = domingo.
      return String(((new Date(`${fact.date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1);
    default:
      return fact[dimension];
  }
}

export function factsInRange(facts: readonly Fact[], range: DateRange): Fact[] {
  return facts.filter((f) => f.date >= range.from && f.date <= range.to);
}

/**
 * Aplica los filtros. `except` deja fuera el filtro de una variable: el gráfico por categoría, por ejemplo, sigue
 * mostrando todas las categorías (con la elegida resaltada) aunque lo demás del panel ya esté filtrado por una.
 */
export function filterFacts(
  facts: readonly Fact[],
  filters: FactFilters,
  except?: FactDimension,
): Fact[] {
  const active = FACT_DIMENSIONS.filter(
    (dimension) => dimension !== except && (filters[dimension]?.length ?? 0) > 0,
  ).map((dimension) => ({ dimension, values: new Set(filters[dimension]) }));
  if (active.length === 0) return [...facts];
  return facts.filter((fact) =>
    active.every(({ dimension, values }) => values.has(memberOf(fact, dimension, 'day'))),
  );
}

export interface Group {
  key: string;
  total: Aggregate;
}

/** Agrupa por una variable, del valor mayor al menor (el tiempo y los días de la semana, en su orden natural). */
export function groupFacts(
  facts: readonly Fact[],
  dimension: PivotDimension,
  measure: PivotMeasure,
  grain: TimeGrain = 'month',
): Group[] {
  const groups = new Map<string, Aggregate>();
  for (const fact of facts) {
    const key = memberOf(fact, dimension, grain);
    let total = groups.get(key);
    if (!total) groups.set(key, (total = emptyAggregate()));
    add(total, fact);
  }
  return [...groups]
    .map(([key, total]) => ({ key, total }))
    .filter((group) => relevantCount(group.total, measure) > 0)
    .sort(byMeasure(dimension, measure));
}

function byMeasure(dimension: PivotDimension, measure: PivotMeasure) {
  return (a: Group, b: Group): number => {
    if (dimension !== 'time' && dimension !== 'weekday') {
      const difference = measureValue(b.total, measure) - measureValue(a.total, measure);
      if (difference !== 0) return difference;
    }
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  };
}

/** Las columnas: en el tiempo, todos los períodos del rango (también los vacíos); si no, las mayores y «Otros». */
function columnKeys(facts: readonly Fact[], config: PivotConfig): string[] {
  if (!config.column) return [];
  if (config.column === 'time') return enumeratePeriods(config.range, config.grain);
  const keys = groupFacts(facts, config.column, config.measure, config.grain).map((g) => g.key);
  const max = config.maxColumns ?? 8;
  return keys.length > max ? [...keys.slice(0, max - 1), OTHER_KEY] : keys;
}

function columnOf(fact: Fact, config: PivotConfig, columns: ReadonlySet<string>): string {
  const key = memberOf(fact, config.column!, config.grain);
  return columns.has(key) ? key : OTHER_KEY;
}

function cellsOf(
  facts: readonly Fact[],
  config: PivotConfig,
  columns: ReadonlySet<string>,
): Record<string, Aggregate> {
  const cells: Record<string, Aggregate> = {};
  if (!config.column) return cells;
  for (const fact of facts) {
    const key = columnOf(fact, config, columns);
    if (!columns.has(key)) continue;
    add((cells[key] ??= emptyAggregate()), fact);
  }
  return cells;
}

/** Arma la tabla dinámica con hasta los niveles de fila que se pidan. `facts` ya viene filtrado y en el rango. */
export function buildPivot(facts: readonly Fact[], config: PivotConfig): PivotTable {
  const columns = columnKeys(facts, config);
  const columnSet = new Set(columns);

  const level = (subset: readonly Fact[], depth: number, path: string[]): PivotNode[] => {
    const dimension = config.rows[depth];
    if (!dimension) return [];
    const members = new Map<string, Fact[]>();
    for (const fact of subset) {
      const key = memberOf(fact, dimension, config.grain);
      const list = members.get(key);
      if (list) list.push(fact);
      else members.set(key, [fact]);
    }
    return groupFacts(subset, dimension, config.measure, config.grain).map(({ key, total }) => {
      const own = members.get(key)!;
      const ownPath = [...path, key];
      return {
        key,
        dimension,
        path: ownPath,
        total,
        cells: cellsOf(own, config, columnSet),
        children: level(own, depth + 1, ownPath),
      };
    });
  };

  return {
    rows: level(facts, 0, []),
    columns,
    total: aggregate(facts),
    columnTotals: cellsOf(facts, config, columnSet),
  };
}

/** Los movimientos detrás de una celda de la tabla, del más reciente al más antiguo. */
export function factsBehind(
  facts: readonly Fact[],
  config: PivotConfig,
  columns: readonly string[],
  path: readonly string[],
  column: string | null,
): Fact[] {
  const columnSet = new Set(columns);
  return facts
    .filter(
      (fact) =>
        path.every((key, i) => memberOf(fact, config.rows[i]!, config.grain) === key) &&
        (column === null || columnOf(fact, config, columnSet) === column) &&
        (config.measure === 'expense' || config.measure === 'average'
          ? fact.flow === 'expense'
          : config.measure === 'income'
            ? fact.flow === 'income'
            : true),
    )
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.amount - a.amount));
}

/** Cambio porcentual contra un valor anterior; null si no hay con qué comparar. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}
