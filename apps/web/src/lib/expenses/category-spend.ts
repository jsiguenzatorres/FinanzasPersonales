import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { DateRange } from '@flowfinance/shared/utils';
import { readAllPages } from '@/lib/read-all-pages';

type Client = SupabaseClient<Database>;

const cents = (amount: number) => Math.round(amount * 100) / 100;

/** Lo gastado por categoría entre dos fechas; un reembolso resta. Falla si no se pudo leer todo. */
export async function loadSpendByCategory(
  supabase: Client,
  userId: string,
  range: DateRange,
  categoryIds?: string[],
): Promise<Map<string, number>> {
  const rows = await readAllPages<{ amount: number; kind: string; category_id: string | null }>((from, to) => {
    let query = supabase
      .from('transactions')
      .select('amount, kind, category_id')
      .eq('user_id', userId)
      .in('kind', ['expense', 'cc_charge', 'refund'])
      .neq('status', 'void')
      .is('deleted_at', null)
      .gte('transaction_date', range.from)
      .lte('transaction_date', range.to);
    if (categoryIds) query = query.in('category_id', categoryIds);
    return query.order('id').range(from, to);
  });
  const totals = new Map<string, number>();
  for (const { category_id: id, amount, kind } of rows) {
    if (id) totals.set(id, (totals.get(id) ?? 0) + (kind === 'refund' ? -amount : amount));
  }
  return new Map([...totals].map(([id, amount]) => [id, cents(amount)]));
}

/** Lo gastado en una categoría y en sus subcategorías. */
export async function spentInCategory(
  supabase: Client,
  userId: string,
  categoryId: string,
  range: DateRange,
): Promise<number> {
  const { data: children, error } = await supabase
    .from('categories')
    .select('id')
    .eq('parent_id', categoryId);
  if (error) throw new Error('No se pudieron leer las categorías.');
  const totals = await loadSpendByCategory(supabase, userId, range, [categoryId, ...children.map((c) => c.id)]);
  return cents([...totals.values()].reduce((sum, amount) => sum + amount, 0));
}

/** Promedio mensual de los últimos tres meses por grupo, para sugerir montos. Si no se puede leer, no sugiere. */
export async function monthlyAverageByGroup(
  supabase: Client,
  userId: string,
  range: DateRange,
  parentOf: ReadonlyMap<string, string>,
): Promise<Map<string, number>> {
  const spent = await loadSpendByCategory(supabase, userId, range).catch(() => new Map<string, number>());
  const groups = new Map<string, number>();
  for (const [id, amount] of spent) {
    const group = parentOf.get(id) ?? id;
    groups.set(group, (groups.get(group) ?? 0) + amount / 3);
  }
  return groups;
}
