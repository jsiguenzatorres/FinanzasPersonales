import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import {
  addDays,
  billingDate,
  dueNow,
  proposedFirstBillingDate,
  type InstallmentPlanLike,
} from '@flowfinance/shared/utils';
import { readAllPages } from '@/lib/read-all-pages';

type Client = SupabaseClient<Database>;

export type CardStatement = Pick<
  Database['public']['Tables']['cc_statements']['Row'],
  | 'id'
  | 'card_id'
  | 'cut_date'
  | 'due_date'
  | 'payment_no_interest'
  | 'minimum_payment'
  | 'interest_charged'
  | 'fees_charged'
>;

export interface CardMovement {
  card_id: string | null;
  kind: string;
  amount: number;
  transaction_date: string;
}

const STATEMENT_COLUMNS =
  'id, card_id, cut_date, due_date, payment_no_interest, minimum_payment, interest_charged, fees_charged';

const cents = (n: number) => Math.round(n * 100);

/** El último corte de la tarjeta que ya llegó. Un día que el mes no tiene (31 en febrero) es su último día. */
export function lastCutDate(cutDay: number, today: string): string {
  const [year, month] = today.split('-').map(Number) as [number, number];
  const january = `2000-01-${String(cutDay).padStart(2, '0')}`;
  const index = (year - 2000) * 12 + month - 1;
  const thisMonth = billingDate(january, index);
  return thisMonth <= today ? thisMonth : billingDate(january, index - 1);
}

/** Fecha límite de pago que se propone: el primer día de pago después del corte. */
export function proposedDueDate(cutDate: string, dueDay: number): string {
  return proposedFirstBillingDate(addDays(cutDate, 1), dueDay);
}

/** El estado de cuenta vigente: el último registrado, mientras no haya pasado el corte siguiente. */
export function currentStatement<T extends Pick<CardStatement, 'cut_date'>>(
  statements: readonly T[],
  today: string,
): T | null {
  const last = statements
    .filter((s) => s.cut_date <= today)
    .reduce<T | null>((best, s) => (!best || s.cut_date > best.cut_date ? s : best), null);
  return last && today < billingDate(last.cut_date, 1) ? last : null;
}

/** Lo que falta pagar de un estado de cuenta: resta los pagos hechos después del corte. */
export function statementDue(
  statement: Pick<CardStatement, 'cut_date' | 'payment_no_interest' | 'minimum_payment'>,
  movements: readonly CardMovement[],
): { total: number; minimum: number } {
  const paid = movements
    .filter((m) => m.kind === 'cc_payment' && m.transaction_date > statement.cut_date)
    .reduce((sum, m) => sum + cents(m.amount), 0);
  const left = (amount: number) => Math.max(0, cents(amount) - paid) / 100;
  return { total: left(statement.payment_no_interest), minimum: left(statement.minimum_payment) };
}

/** Cómo mueve la deuda cada movimiento; es la misma regla que `cc_balance_delta` en la base. */
const DEBT_SIGN: Record<string, number> = {
  cc_charge: 1,
  cc_cash_advance: 1,
  interest_paid: 1,
  fee: 1,
  cc_payment: -1,
  refund: -1,
};

/** El pago de contado que salía de los registros de la app en la fecha del corte. */
export function dueAtCut(
  balance: number,
  movements: readonly CardMovement[],
  plans: readonly InstallmentPlanLike[],
  cutDate: string,
): number {
  const later = movements
    .filter((m) => m.transaction_date > cutDate)
    .reduce((sum, m) => sum + (DEBT_SIGN[m.kind] ?? 0) * cents(m.amount), 0);
  // Un plan que terminó después del corte todavía tenía cuotas por facturar ese día.
  const atCut = plans
    .filter((p) => p.status !== 'cancelled')
    .map((p) => ({ ...p, status: 'active' }));
  return dueNow((cents(balance) - later) / 100, atCut, cutDate);
}

/** Los estados de cuenta de unas tarjetas, del más reciente al más antiguo. */
export async function fetchStatements(
  supabase: Client,
  cardIds: string[],
  since?: string,
): Promise<CardStatement[]> {
  if (cardIds.length === 0) return [];
  let query = supabase.from('cc_statements').select(STATEMENT_COLUMNS).in('card_id', cardIds);
  if (since) query = query.gte('cut_date', since);
  const { data } = await query.order('cut_date', { ascending: false }).limit(200);
  return data ?? [];
}

/** Movimientos de unas tarjetas después de una fecha. */
export function fetchMovementsAfter(
  supabase: Client,
  cardIds: string[],
  after: string,
): Promise<CardMovement[]> {
  return readAllPages<CardMovement>((from, to) =>
    supabase
      .from('transactions')
      .select('card_id, kind, amount, transaction_date')
      .in('card_id', cardIds)
      .in('status', ['cleared', 'reconciled'])
      .is('deleted_at', null)
      .gt('transaction_date', after)
      .order('id')
      .range(from, to),
  );
}

export interface CurrentDue {
  statement: CardStatement;
  total: number;
  minimum: number;
}

/** Lo que falta pagar del estado de cuenta vigente de cada tarjeta que lo tiene. */
export async function loadCurrentDue(
  supabase: Client,
  cardIds: string[],
  today: string,
): Promise<Map<string, CurrentDue>> {
  const due = new Map<string, CurrentDue>();
  const statements = await fetchStatements(supabase, cardIds, billingDate(today, -1));
  const current = cardIds.flatMap((id) => {
    const statement = currentStatement(
      statements.filter((s) => s.card_id === id),
      today,
    );
    return statement ? [statement] : [];
  });
  if (current.length === 0) return due;
  const oldest = current.reduce((min, s) => (s.cut_date < min ? s.cut_date : min), today);
  const movements = await fetchMovementsAfter(
    supabase,
    current.map((s) => s.card_id),
    oldest,
  );
  for (const statement of current) {
    const own = movements.filter((m) => m.card_id === statement.card_id);
    due.set(statement.card_id, { statement, ...statementDue(statement, own) });
  }
  return due;
}
