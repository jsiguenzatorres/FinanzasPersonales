import type { ReportKpi, ReportRow, ReportTable } from './types';

/** Suma en centavos, para que el total cuadre con los renglones. */
const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + Math.round(value * 100), 0) / 100;

/** Un total por moneda de las columnas indicadas: montos de monedas distintas no se suman. */
export function totalRows(
  rows: readonly ReportRow[],
  columns: readonly number[],
  currency: string,
): ReportRow[] {
  const detail = rows.filter((row) => row.kind === undefined);
  const currencies = [...new Set(detail.map((row) => row.currency ?? currency))].sort();
  return currencies.map((code) => {
    const own = detail.filter((row) => (row.currency ?? currency) === code);
    const width = own[0]!.cells.length;
    return {
      kind: 'total',
      currency: code,
      cells: Array.from({ length: width }, (_, i) =>
        columns.includes(i)
          ? sum(own.map((row) => (typeof row.cells[i] === 'number' ? row.cells[i] : 0)))
          : i === 0
            ? currencies.length > 1
              ? `Total ${code}`
              : 'Total'
            : null,
      ),
    };
  });
}

/** Tabla con sus totales al final. */
export function tableWithTotals(
  table: Omit<ReportTable, 'currency'> & { currency?: string },
  totals: readonly number[],
): ReportTable {
  const currency = table.currency ?? table.rows[0]?.currency ?? 'USD';
  return { ...table, currency, rows: [...table.rows, ...totalRows(table.rows, totals, currency)] };
}

/** Los totales de una tabla como cifras destacadas, una por moneda. */
export function totalKpis(label: string, table: ReportTable, column: number): ReportKpi[] {
  const totals = table.rows.filter((row) => row.kind === 'total');
  return totals.map((row) => ({
    label: totals.length > 1 ? `${label} (${row.currency})` : label,
    value: row.cells[column] ?? null,
    type: 'money',
    currency: row.currency,
  }));
}
