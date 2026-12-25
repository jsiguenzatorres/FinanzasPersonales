import { normalizeText } from '@/lib/text-key';
import { detectDateOrder, parseAmount, parseDate, type DateOrder } from './csv';

/** Tope por archivo: cabe de sobra un año de una cuenta normal. */
export const MAX_ROWS = 500;

export type TargetType = 'account' | 'card';
export type Direction = 'out' | 'in';

/** Qué hay en cada columna del archivo. Un monto con signo va en `amount`; si no, cargos y abonos van aparte. */
export interface Layout {
  /** Primera fila con movimientos. */
  firstRow: number;
  date: number;
  description: number;
  amount: number | null;
  debit: number | null;
  credit: number | null;
  dateOrder: DateOrder;
  /** Con una sola columna de monto: qué significa un número positivo. */
  positiveIs: Direction;
}

export interface ImportRow {
  /** Posición en el archivo: identifica el renglón en la pantalla. */
  index: number;
  date: string;
  description: string;
  amount: number;
  direction: Direction;
}

const HEADERS = {
  date: /fecha|date/,
  description:
    /descrip|concepto|detalle|comercio|establecimiento|merchant|movimiento|transaccion|referencia/,
  amount: /monto|importe|valor|amount|cantidad/,
  debit: /debito|cargo|retiro|debit|egreso|salida/,
  credit: /credito|abono|deposito|credit|ingreso|entrada/,
};
const NOT_AN_AMOUNT = /saldo|balance/;

/** Deduce las columnas por sus títulos y, si no hay, por lo que contienen. `null` si no parece una lista de movimientos. */
export function detectLayout(rows: readonly string[][], target: TargetType): Layout | null {
  const headerRow = rows.slice(0, 40).findIndex((row) => {
    const titles = row.map(normalizeText);
    return (
      titles.some((title) => HEADERS.date.test(title)) &&
      titles.some(
        (title) =>
          HEADERS.amount.test(title) || HEADERS.debit.test(title) || HEADERS.credit.test(title),
      )
    );
  });

  let columns: Pick<Layout, 'date' | 'description' | 'amount' | 'debit' | 'credit'> | null = null;
  let firstRow = 0;
  if (headerRow >= 0) {
    firstRow = headerRow + 1;
    columns = fromTitles(rows[headerRow]!.map(normalizeText));
  }
  columns ??= fromContent(rows.slice(firstRow));
  if (!columns) return null;

  const body = rows.slice(firstRow);
  const { amount } = columns;
  const amounts =
    amount === null ? [] : body.map((row) => parseAmount(row[amount] ?? '')).filter(isNumber);
  const negatives = amounts.filter((value) => value < 0).length;
  return {
    firstRow,
    ...columns,
    dateOrder: detectDateOrder(body.map((row) => row[columns.date] ?? '')),
    // En una cuenta lo negativo sale; en una tarjeta las compras son la mayoría, con el signo que use el banco.
    positiveIs: (target === 'card' ? negatives > amounts.length / 2 : negatives > 0) ? 'in' : 'out',
  };
}

const isNumber = (value: number | null): value is number => value !== null;
const orNull = (index: number) => (index < 0 ? null : index);

function fromTitles(titles: string[]) {
  const date = titles.findIndex((title) => HEADERS.date.test(title));
  const isAmount = (title: string, i: number) => i !== date && !NOT_AN_AMOUNT.test(title);
  const debit = orNull(titles.findIndex((t, i) => isAmount(t, i) && HEADERS.debit.test(t)));
  const credit = orNull(
    titles.findIndex((t, i) => isAmount(t, i) && i !== debit && HEADERS.credit.test(t)),
  );
  const amount = orNull(titles.findIndex((t, i) => isAmount(t, i) && HEADERS.amount.test(t)));
  const taken = [date, debit, credit, amount];
  // En orden de preferencia: «Descripción» gana a «Referencia» aunque venga después.
  const description = HEADERS.description.source
    .split('|')
    .map((word) => titles.findIndex((title, i) => !taken.includes(i) && title.includes(word)))
    .find((i) => i >= 0);
  if (description === undefined) return null;
  const separate = debit !== null && credit !== null;
  if (!separate && amount === null && debit === null && credit === null) return null;
  return {
    date,
    description,
    amount: separate ? null : (amount ?? debit ?? credit),
    debit: separate ? debit : null,
    credit: separate ? credit : null,
  };
}

function fromContent(rows: readonly string[][]) {
  const sample = rows.slice(0, 50);
  const width = Math.max(0, ...sample.map((row) => row.length));
  const share = (i: number, test: (cell: string) => boolean) =>
    sample.filter((row) => test(row[i] ?? '')).length / Math.max(1, sample.length);
  const columns = Array.from({ length: width }, (_, i) => i);
  const isDate = (cell: string) =>
    parseDate(cell, 'dmy') !== null || parseDate(cell, 'mdy') !== null;

  const date = columns.find((i) => share(i, isDate) > 0.6);
  const amount = columns.find((i) => i !== date && share(i, (c) => parseAmount(c) !== null) > 0.6);
  const description = columns
    .filter((i) => i !== date && i !== amount)
    .sort((a, b) => share(b, isText) - share(a, isText))[0];
  if (date === undefined || amount === undefined || description === undefined) return null;
  return { date, description, amount, debit: null, credit: null };
}

const isText = (cell: string) => /\p{L}{2,}/u.test(cell);

/** Los movimientos del archivo. `skipped` son los renglones sin fecha o sin monto (totales, notas, saldos). */
export function readMovements(
  rows: readonly string[][],
  layout: Layout,
  today: string,
): { movements: ImportRow[]; skipped: number } {
  const movements: ImportRow[] = [];
  let skipped = 0;
  const cell = (row: string[], i: number | null) => (i === null ? null : parseAmount(row[i] ?? ''));

  rows.slice(layout.firstRow).forEach((row, offset) => {
    const date = parseDate(row[layout.date] ?? '', layout.dateOrder);
    let signed = cell(row, layout.amount);
    if (signed !== null && layout.positiveIs === 'out') signed = -signed;
    if (layout.amount === null) {
      const debit = Math.abs(cell(row, layout.debit) ?? 0);
      const credit = Math.abs(cell(row, layout.credit) ?? 0);
      signed = credit - debit;
    }
    if (!date || date > today || !signed) {
      skipped += 1;
      return;
    }
    movements.push({
      index: layout.firstRow + offset,
      date,
      description: (row[layout.description] || 'Sin descripción')
        .replace(/\s+/g, ' ')
        .slice(0, 200),
      amount: Math.round(Math.abs(signed) * 100) / 100,
      direction: signed < 0 ? 'out' : 'in',
    });
  });
  return { movements, skipped };
}

/** Un comercio aunque el banco le agregue números de referencia o de sucursal: «SUPER EJEMPLO 00123». */
export function merchantKey(description: string): string {
  const text = normalizeText(description);
  return (
    text
      .replace(/[#*]?\d{3,}/g, '')
      .replace(/\s+/g, ' ')
      .trim() || text
  );
}

/** Traslados y pagos de tarjeta: no son gasto ni ingreso, así que contarlos duplicaría cifras. */
export function looksLikeTransfer(description: string): boolean {
  return /\btransf|traslado|entre cuentas|pago (de |a )?(tarjeta|tc\b|t\.c)/.test(
    normalizeText(description),
  );
}

const keyOf = (row: { date: string; amount: number; direction: Direction }) =>
  `${row.date}|${Math.round(row.amount * 100)}|${row.direction}`;

/**
 * Renglones que ya están registrados: misma fecha, monto y sentido. Dos compras iguales el mismo día cuentan dos veces:
 * si solo una está registrada, solo una se marca.
 */
export function findDuplicates(
  movements: readonly ImportRow[],
  existing: readonly { date: string; amount: number; direction: Direction }[],
): Set<number> {
  const left = new Map<string, number>();
  for (const row of existing) left.set(keyOf(row), (left.get(keyOf(row)) ?? 0) + 1);
  const duplicates = new Set<number>();
  for (const row of movements) {
    const count = left.get(keyOf(row)) ?? 0;
    if (count === 0) continue;
    left.set(keyOf(row), count - 1);
    duplicates.add(row.index);
  }
  return duplicates;
}
