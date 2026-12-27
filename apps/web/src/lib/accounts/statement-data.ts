import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { readAllPages } from '@/lib/read-all-pages';
import { balanceAt, type LedgerRow } from './statement';

/** Mismos signos que `transaction_balance_delta` en la base; lo demás no mueve la cuenta. */
const SIGN: Partial<Record<string, 1 | -1>> = {
  income: 1,
  transfer_in: 1,
  refund: 1,
  interest_earned: 1,
  adjustment: 1,
  expense: -1,
  transfer_out: -1,
  cc_payment: -1,
  fee: -1,
  interest_paid: -1,
};

/** Los movimientos de la cuenta desde `from`, ya separados en lo que se puede marcar y lo posterior al corte. */
export async function loadStatement(
  supabase: SupabaseClient<Database>,
  account: { id: string; balance: number },
  from: string,
  to: string,
) {
  const rows = await readAllPages((start, end) =>
    supabase
      .from('transactions')
      .select('id, kind, amount, transaction_date, status, merchant_name, description')
      .eq('account_id', account.id)
      .in('status', ['cleared', 'reconciled'])
      .is('deleted_at', null)
      .gte('transaction_date', from)
      .order('transaction_date')
      .order('id')
      .range(start, end),
  );
  const later: LedgerRow[] = [];
  const candidates: LedgerRow[] = [];
  /** Ya conciliados del periodo: sirven para no darlos por faltantes al leer el archivo del banco. */
  const done: LedgerRow[] = [];
  for (const row of rows) {
    const sign = SIGN[row.kind];
    if (!sign) continue;
    const entry = {
      id: row.id,
      date: row.transaction_date,
      label: row.merchant_name || row.description || (sign > 0 ? 'Entrada' : 'Salida'),
      delta: sign * Number(row.amount),
    };
    if (row.transaction_date > to) later.push(entry);
    else (row.status === 'cleared' ? candidates : done).push(entry);
  }
  return { candidates, done, appBalance: balanceAt(Number(account.balance), later) };
}
