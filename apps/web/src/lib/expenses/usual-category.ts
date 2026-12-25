import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';

/** Cuántos gastos recientes del mismo comercio se miran. */
const LOOK_BACK = 10;

/**
 * La categoría que se repite, si el comercio tiene una clara (más de la mitad de las veces). `share` va de 0 a 1.
 * Un solo gasto anterior basta: es lo que el propio usuario eligió.
 */
export function usualCategory(categoryIds: string[]): { id: string; share: number } | null {
  const counts = new Map<string, number>();
  for (const id of categoryIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  if (!top) return null;
  const share = top[1] / categoryIds.length;
  return share > 0.5 ? { id: top[0], share } : null;
}

/** Lo que el usuario ya eligió para ese comercio, sin distinguir mayúsculas. No usa IA ni envía nada fuera. */
export async function findUsualCategory(
  supabase: SupabaseClient<Database>,
  userId: string,
  merchant: string | undefined,
  available: ReadonlySet<string>,
): Promise<{ id: string; share: number } | null> {
  const name = merchant?.trim();
  if (!name) return null;
  const { data } = await supabase
    .from('transactions')
    .select('category_id')
    .eq('user_id', userId)
    .in('kind', ['expense', 'cc_charge'])
    .is('deleted_at', null)
    .not('category_id', 'is', null)
    .ilike('merchant_name', name.replace(/[\\%_*]/g, '\\$&'))
    .order('transaction_date', { ascending: false })
    .limit(LOOK_BACK);
  return usualCategory(
    (data ?? []).flatMap(({ category_id: id }) => (id && available.has(id) ? [id] : [])),
  );
}
