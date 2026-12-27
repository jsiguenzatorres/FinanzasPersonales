import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';

/**
 * Al corregir lo que un movimiento mueve en la cuenta (monto, fecha o cuenta) deja de estar conciliado: ya no es lo
 * que se comparó con el banco. Devuelve lo que hay que sumar a ese mismo `update`.
 */
export async function unreconcilePatch(
  supabase: SupabaseClient<Database>,
  transactionId: string,
  next: { amount: number; transaction_date: string; account_id: string | null },
): Promise<{ status: 'cleared'; posted_at: null } | Record<string, never>> {
  const { data } = await supabase
    .from('transactions')
    .select('status, amount, transaction_date, account_id')
    .eq('id', transactionId)
    .maybeSingle();
  const same =
    data?.status !== 'reconciled' ||
    (Number(data.amount) === next.amount &&
      data.transaction_date === next.transaction_date &&
      data.account_id === next.account_id);
  return same ? {} : { status: 'cleared', posted_at: null };
}
