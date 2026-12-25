import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { DateRange } from '@flowfinance/shared/utils';
import { EXPENSE_KINDS } from '@/lib/dashboard/panel/facts';
import { readAllPages } from '@/lib/read-all-pages';

export interface SpendRow {
  id: string;
  kind: string;
  amount: number;
}

export interface LentRow {
  transaction_id: string | null;
  /** `null`: se prestó la compra completa. */
  linked_amount: number | null;
}

/**
 * Gasto propio: suma los movimientos y descuenta la parte prestada a familiares, que no es gasto del usuario. Una
 * devolución resta. Mismo criterio que el panel del inicio.
 */
export function personalSpend(rows: SpendRow[], lent: LentRow[]): number {
  const lentByTx = new Map<string, number>();
  for (const { transaction_id: id, linked_amount: amount } of lent) {
    if (id) lentByTx.set(id, (lentByTx.get(id) ?? 0) + (amount ?? Infinity));
  }
  return rows.reduce((sum, row) => {
    const own = Math.max(0, row.amount - (lentByTx.get(row.id) ?? 0));
    return sum + (row.kind === 'refund' ? -own : own);
  }, 0);
}

/**
 * Gasto propio del usuario entre dos fechas, incluidas las compras con tarjeta (cuentan el día de la compra; pagar la
 * tarjeta no se vuelve a contar). Falla si no se pudo leer todo, en vez de devolver un total incompleto.
 */
export async function computePersonalExpenseTotal(
  supabase: SupabaseClient<Database>,
  userId: string,
  range: DateRange,
): Promise<number> {
  const [rows, lent] = await Promise.all([
    readAllPages<SpendRow>((from, to) =>
      supabase
        .from('transactions')
        .select('id, kind, amount')
        .eq('user_id', userId)
        .in('kind', [...EXPENSE_KINDS])
        .neq('status', 'void')
        .is('deleted_at', null)
        .gte('transaction_date', range.from)
        .lte('transaction_date', range.to)
        .order('id')
        .range(from, to),
    ),
    readAllPages<LentRow>((from, to) =>
      supabase
        .from('family_loans')
        .select('transaction_id, linked_amount')
        .eq('user_id', userId)
        .not('transaction_id', 'is', null)
        .order('id')
        .range(from, to),
    ),
  ]);
  return personalSpend(rows, lent);
}
