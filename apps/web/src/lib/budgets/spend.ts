import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { DateRange } from '@flowfinance/shared/utils';
import { readAllPages } from '@/lib/read-all-pages';

type Client = SupabaseClient<Database>;

interface SpendRow {
  id: string;
  amount: number;
  kind: string;
  category_id: string | null;
}

interface LoanLink {
  transaction_id: string | null;
  linked_amount: number | null;
}

/**
 * Lo gastado por categoría de presupuesto, con las mismas reglas que el trigger de la base: una subcategoría cuenta en su
 * grupo, un reembolso resta y no cuenta lo que se le prestó a un familiar.
 */
export function budgetSpend(
  rows: readonly SpendRow[],
  loans: readonly LoanLink[],
  parents: ReadonlyMap<string, string>,
  categoryIds: readonly string[],
): Map<string, number> {
  const totals = new Map(categoryIds.map((id) => [id, 0]));
  const counted = new Map<string, { category: string; sign: number; amount: number }>();
  for (const row of rows) {
    if (!row.category_id) continue;
    const category = parents.get(row.category_id) ?? row.category_id;
    if (!totals.has(category)) continue;
    const sign = row.kind === 'refund' ? -1 : 1;
    totals.set(category, totals.get(category)! + sign * row.amount);
    counted.set(row.id, { category, sign, amount: row.amount });
  }
  for (const loan of loans) {
    const row = loan.transaction_id ? counted.get(loan.transaction_id) : undefined;
    if (row) totals.set(row.category, totals.get(row.category)! - row.sign * (loan.linked_amount ?? row.amount));
  }
  return new Map([...totals].map(([id, amount]) => [id, Math.round(amount * 100) / 100]));
}

/**
 * Lo ya gastado en el período al crear un presupuesto o agregarle una categoría: el trigger solo suma los movimientos
 * que lleguen después. Falla si no se pudo leer todo.
 */
export async function loadBudgetSpend(
  supabase: Client,
  userId: string,
  range: DateRange,
  categoryIds: readonly string[],
): Promise<Map<string, number>> {
  const [rows, loans, categories] = await Promise.all([
    readAllPages<SpendRow>((from, to) =>
      supabase
        .from('transactions')
        .select('id, amount, kind, category_id')
        .eq('user_id', userId)
        .in('kind', ['expense', 'cc_charge', 'cc_cash_advance', 'refund'])
        .neq('status', 'void')
        .is('deleted_at', null)
        .gte('transaction_date', range.from)
        .lte('transaction_date', range.to)
        .order('id')
        .range(from, to),
    ),
    readAllPages<LoanLink>((from, to) =>
      supabase
        .from('family_loans')
        .select('transaction_id, linked_amount')
        .eq('user_id', userId)
        .not('transaction_id', 'is', null)
        .order('id')
        .range(from, to),
    ),
    supabase.from('categories').select('id, parent_id').not('parent_id', 'is', null),
  ]);
  if (categories.error) throw new Error('No se pudieron leer las categorías.');
  const parents = new Map(categories.data.map((c) => [c.id, c.parent_id!]));
  return budgetSpend(rows, loans, parents, categoryIds);
}
