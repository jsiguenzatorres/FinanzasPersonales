import { createHash } from 'node:crypto';
import type { Database, Json } from '@flowfinance/shared/types';
import type { RepeatFreq, Schedule } from './schedule';

type Tables = Database['public']['Tables'];
export type RepeatRow = Tables['recurrings']['Row'];
type RepeatInsert = Tables['recurrings']['Insert'];
export type RepeatKind = 'expense' | 'cc_charge' | 'income';
export const REPEAT_KINDS: RepeatKind[] = ['expense', 'cc_charge', 'income'];

/** Lo que no cabe en las columnas de `recurrings`, en `source_metadata`. */
interface Details {
  /** La base no tiene «quincena»: se guarda como `biweekly` con esta marca. */
  semimonthly?: boolean;
  merchant_name?: string | null;
  description?: string | null;
  notes?: string | null;
  income_type?: Tables['income_entries']['Row']['type'];
  income_type_id?: string | null;
  gross_amount?: number;
  deductions?: Json;
}

const detailsOf = (row: Pick<RepeatRow, 'source_metadata'>): Details =>
  row.source_metadata &&
  typeof row.source_metadata === 'object' &&
  !Array.isArray(row.source_metadata)
    ? (row.source_metadata as Details)
    : {};

type ScheduleColumns = Pick<
  RepeatRow,
  'frequency' | 'day_of_month' | 'next_run_date' | 'source_metadata'
>;

export function scheduleOf(row: ScheduleColumns): Schedule {
  const frequency: RepeatFreq = detailsOf(row).semimonthly
    ? 'semimonthly'
    : row.frequency === 'daily'
      ? 'weekly'
      : row.frequency;
  return { frequency, day: row.day_of_month ?? Number(row.next_run_date.slice(8)) };
}

/** Las columnas de la frecuencia, conservando el resto de los detalles. */
export function scheduleColumns({ frequency, day }: Schedule, details: Json | null) {
  const { semimonthly: _, ...rest } = detailsOf({ source_metadata: details });
  return {
    frequency: frequency === 'semimonthly' ? ('biweekly' as const) : frequency,
    day_of_month: day,
    source_metadata: {
      ...rest,
      ...(frequency === 'semimonthly' ? { semimonthly: true } : {}),
    } as Json,
  };
}

type Template = Pick<
  RepeatInsert,
  'name' | 'kind' | 'amount' | 'currency' | 'account_id' | 'card_id' | 'category_id'
> & { source_metadata: Json };

export function templateFromExpense(
  tx: Pick<
    Tables['transactions']['Row'],
    | 'kind'
    | 'amount'
    | 'currency'
    | 'account_id'
    | 'card_id'
    | 'category_id'
    | 'merchant_name'
    | 'description'
    | 'notes'
  >,
): Template {
  const { merchant_name, description, notes } = tx;
  return {
    name: merchant_name?.trim() || description?.trim() || 'Gasto',
    kind: tx.kind,
    amount: tx.amount,
    currency: tx.currency,
    account_id: tx.account_id,
    card_id: tx.card_id,
    category_id: tx.category_id,
    source_metadata: { merchant_name, description, notes },
  };
}

export function templateFromIncome(
  income: Pick<
    Tables['income_entries']['Row'],
    | 'source_name'
    | 'type'
    | 'income_type_id'
    | 'gross_amount'
    | 'net_amount'
    | 'deductions'
    | 'currency'
    | 'account_id'
    | 'notes'
  >,
): Template {
  return {
    name: income.source_name,
    kind: 'income',
    amount: income.net_amount,
    currency: income.currency,
    account_id: income.account_id,
    card_id: null,
    category_id: null,
    source_metadata: {
      income_type: income.type,
      income_type_id: income.income_type_id,
      gross_amount: income.gross_amount,
      deductions: income.deductions,
      notes: income.notes,
    },
  };
}

/** Con descuentos, cambiar solo lo recibido descuadraría el bruto: el monto se cambia desde un ingreso ya corregido. */
export function amountIsFixed(
  row: Pick<RepeatRow, 'kind' | 'amount' | 'source_metadata'>,
): boolean {
  const { gross_amount } = detailsOf(row);
  return row.kind === 'income' && gross_amount !== undefined && gross_amount !== row.amount;
}

/** Un ingreso sin descuentos lleva el mismo monto en bruto y en neto. */
export function withAmount<T extends Pick<RepeatRow, 'kind' | 'amount' | 'source_metadata'>>(
  row: T,
  amount: number,
): T {
  if (amountIsFixed(row)) return row;
  return {
    ...row,
    amount,
    source_metadata:
      row.kind === 'income'
        ? ({ ...detailsOf(row), gross_amount: amount } as Json)
        : row.source_metadata,
  };
}

/**
 * El id del movimiento de una fecha: siempre el mismo para el mismo movimiento fijo y la misma fecha. La base no admite
 * dos filas con el mismo id, así que aunque se abra la app en dos pestañas a la vez no se anota dos veces.
 */
export function occurrenceId(repeatId: string, date: string, part: 'tx' | 'income'): string {
  const hex = createHash('sha256').update(`${repeatId}:${date}:${part}`).digest('hex');
  const variant = ((parseInt(hex[16]!, 16) & 3) | 8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

/** Las filas que deja una vez: el movimiento y, si es un ingreso, también el ingreso. */
export function occurrenceRows(
  row: RepeatRow,
  due: string,
  date = due,
): {
  transaction: Tables['transactions']['Insert'];
  income: Tables['income_entries']['Insert'] | null;
} {
  const details = detailsOf(row);
  const id = occurrenceId(row.id, due, 'tx');
  const common = {
    user_id: row.user_id,
    account_id: row.account_id,
    recurring_id: row.id,
    currency: row.currency,
    notes: details.notes ?? null,
  };
  const transaction = {
    ...common,
    id,
    card_id: row.card_id,
    category_id: row.category_id,
    kind: row.kind,
    amount: row.amount,
    transaction_date: date,
    capture_source: 'recurring' as const,
  };
  if (row.kind !== 'income') {
    return {
      transaction: {
        ...transaction,
        merchant_name: details.merchant_name ?? null,
        description: details.description ?? (details.merchant_name ? null : row.name),
      },
      income: null,
    };
  }
  return {
    transaction: { ...transaction, notes: null, description: row.name },
    income: {
      ...common,
      id: occurrenceId(row.id, due, 'income'),
      transaction_id: id,
      type: details.income_type ?? 'other',
      income_type_id: details.income_type_id ?? null,
      source_name: row.name,
      gross_amount: details.gross_amount ?? row.amount,
      net_amount: row.amount,
      deductions: details.deductions ?? [],
      income_date: date,
      is_collected: true,
      is_recurring: true,
    },
  };
}
