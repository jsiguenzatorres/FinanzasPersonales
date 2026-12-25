import {
  aggregate,
  enumeratePeriods,
  groupFacts,
  measureValue,
  percentChange,
  periodShortLabel,
  type Aggregate,
  type DateRange,
  type Fact,
  type FactDimension,
  type FactFilters,
  type PivotDimension,
  type PivotMeasure,
  type PivotNode,
  type PivotTable,
  type TimeGrain,
} from '@flowfinance/shared/utils';
import { memberLabel, type PanelLabels } from '@/lib/dashboard/panel/facts';
import { DIMENSION_LABELS, MEASURE_LABELS } from '@/lib/dashboard/panel/state';
import type { ReportChart, ReportRow, ReportTable } from './types';

/** Si las partes de una medida suman un todo, para poder decir qué porcentaje es cada una. */
const addsUp = (measure: PivotMeasure) => measure !== 'net' && measure !== 'average';

/** El resumen agrupado, con los dos niveles abiertos: en un archivo no se puede tocar para abrirlos. */
export function pivotReportTable({
  title,
  table,
  rowTitle,
  columnBy,
  measure,
  grain,
  labels,
  currency,
  previous,
}: {
  title: string;
  table: PivotTable;
  rowTitle: string;
  columnBy: PivotDimension | null;
  measure: PivotMeasure;
  grain: TimeGrain;
  labels: PanelLabels;
  currency: string;
  /** Valor de cada fila principal ahora y en el período anterior. */
  previous?: ReadonlyMap<string, { current: number; previous: number }>;
}): ReportTable {
  const type = measure === 'count' ? 'count' : 'money';
  const total = measureValue(table.total, measure);
  const share = !columnBy && addsUp(measure) && total > 0;
  const value = (agg: Aggregate | undefined) => (agg ? measureValue(agg, measure) : null);

  const cells = (name: string, node: Pick<PivotNode, 'cells' | 'total'>, key?: string) => {
    const before = key === undefined ? undefined : previous?.get(key);
    return [
      name,
      ...table.columns.map((column) => value(node.cells[column])),
      value(node.total),
      ...(share ? [(measureValue(node.total, measure) / total) * 100] : []),
      ...(!columnBy && previous
        ? [before ? percentChange(before.current, before.previous) : null]
        : []),
    ];
  };
  const rowsOf = (node: PivotNode, level: number): ReportRow[] => [
    {
      cells: cells(
        memberLabel(node.key, node.dimension, labels, grain),
        node,
        level === 0 ? node.key : undefined,
      ),
      ...(node.children.length > 0 ? { kind: 'group' as const } : {}),
      ...(level > 0 ? { level } : {}),
    },
    ...node.children.flatMap((child) => rowsOf(child, level + 1)),
  ];

  return {
    title,
    currency,
    columns: [
      { label: rowTitle, type: 'text' },
      ...table.columns.map((column) => ({
        label: memberLabel(column, columnBy!, labels, grain),
        type: type as 'count' | 'money',
      })),
      { label: columnBy ? 'Total' : MEASURE_LABELS[measure], type },
      ...(share ? [{ label: '% del total', type: 'percent' as const }] : []),
      ...(!columnBy && previous ? [{ label: 'Cambio vs. antes', type: 'percent' as const }] : []),
    ],
    rows: [
      ...table.rows.flatMap((row) => rowsOf(row, 0)),
      { cells: cells('Total', { cells: table.columnTotals, total: table.total }), kind: 'total' },
    ],
  };
}

/** Los movimientos que suman el reporte, uno por renglón, para filtrarlos en Excel. */
export function factsReportTable(
  title: string,
  facts: readonly Fact[],
  labels: PanelLabels,
  currency: string,
): ReportTable {
  const total = aggregate(facts);
  const mixed = total.expenseCount > 0 && total.incomeCount > 0;
  const people = facts.some((f) => f.person !== facts[0]?.person);
  const pick = (dimension: FactDimension & keyof Fact, fact: Fact) =>
    labels[dimension][fact[dimension]] ?? fact[dimension];

  return {
    title,
    currency,
    excelOnly: true,
    columns: [
      { label: 'Fecha', type: 'date' },
      { label: 'Descripción', type: 'text' },
      { label: 'Categoría', type: 'text' },
      { label: 'Grupo', type: 'text' },
      { label: DIMENSION_LABELS.payment, type: 'text' },
      { label: DIMENSION_LABELS.terms, type: 'text' },
      { label: 'Comercio', type: 'text' },
      ...(people ? [{ label: DIMENSION_LABELS.person, type: 'text' as const }] : []),
      ...(mixed ? [{ label: 'Tipo', type: 'text' as const }] : []),
      { label: 'Monto', type: 'money' },
    ],
    rows: [...facts]
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.amount - a.amount))
      .map((fact) => ({
        cells: [
          fact.date,
          fact.label,
          pick('category', fact),
          pick('group', fact),
          pick('payment', fact),
          fact.note ?? pick('terms', fact),
          pick('merchant', fact),
          ...(people ? [pick('person', fact)] : []),
          ...(mixed ? [fact.flow === 'income' ? 'Ingreso' : 'Gasto'] : []),
          fact.amount,
        ],
      })),
  };
}

export function breakdownChart(
  facts: readonly Fact[],
  dimension: PivotDimension,
  measure: PivotMeasure,
  labels: PanelLabels,
  currency: string,
): ReportChart {
  return {
    kind: 'bars',
    title: `${MEASURE_LABELS[measure]} por ${DIMENSION_LABELS[dimension].toLowerCase()}`,
    type: measure === 'count' ? 'count' : 'money',
    currency,
    color: measure === 'income' ? 'income' : 'expense',
    items: groupFacts(facts, dimension, measure).map((group) => ({
      label: memberLabel(group.key, dimension, labels, 'month'),
      value: measureValue(group.total, measure),
    })),
  };
}

export function trendReportChart(
  facts: readonly Fact[],
  range: DateRange,
  grain: TimeGrain,
  measure: PivotMeasure,
  currency: string,
): ReportChart {
  const starts = enumeratePeriods(range, grain);
  const totals = new Map(groupFacts(facts, 'time', 'count', grain).map((g) => [g.key, g.total]));
  const series = (label: string, color: 'expense' | 'income', of: PivotMeasure) => ({
    label,
    color,
    values: starts.map((start) => {
      const total = totals.get(start);
      return total ? measureValue(total, of) : 0;
    }),
  });
  return {
    kind: 'columns',
    title:
      measure === 'net'
        ? 'Ingresos y gastos'
        : `Evolución de ${MEASURE_LABELS[measure].toLowerCase()}`,
    type: measure === 'count' ? 'count' : 'money',
    currency,
    labels: starts.map((start) => periodShortLabel(start, grain)),
    series:
      measure === 'net'
        ? [series('Ingresos', 'income', 'income'), series('Gastos', 'expense', 'expense')]
        : [series(MEASURE_LABELS[measure], measure === 'income' ? 'income' : 'expense', measure)],
  };
}

/** Los filtros puestos, como se leen: «Categoría: Comida, Hogar». */
export function filterLines(
  filters: FactFilters,
  labels: PanelLabels,
  dimensions: readonly FactDimension[],
): string[] {
  return dimensions.flatMap((dimension) => {
    const values = filters[dimension] ?? [];
    return values.length > 0
      ? [
          `${DIMENSION_LABELS[dimension]}: ${values.map((v) => labels[dimension][v] ?? 'Otro').join(', ')}`,
        ]
      : [];
  });
}
