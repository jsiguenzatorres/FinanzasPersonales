import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { periodOf, todayIn } from '@flowfinance/shared/utils';
import { syncRollover } from './rollover';
import { loadBudgetSpend } from './spend';

type Client = SupabaseClient<Database>;

type BudgetHeader = Pick<
  Database['public']['Tables']['budgets']['Insert'],
  'mode' | 'total_income_expected' | 'collab_space_id' | 'currency' | 'rollover_unspent'
>;

export interface BudgetLine {
  category_id: string;
  allocated_amount: number;
  /** Porcentaje gastado desde el que se avisa. Sin él, la base usa 80. */
  warning_threshold?: number | null;
}

/** Crea el presupuesto del mes en curso, con lo ya gastado en cada categoría. Devuelve el mensaje si no se pudo. */
export async function createMonthBudget(
  supabase: Client,
  userId: string,
  header: BudgetHeader,
  lines: readonly BudgetLine[],
): Promise<string | null> {
  const month = periodOf(todayIn(null), 'month');

  // Se calcula antes de guardar nada: si falla, no queda un presupuesto en cero.
  let spent: Map<string, number>;
  try {
    spent = await loadBudgetSpend(supabase, userId, month, lines.map((line) => line.category_id));
  } catch {
    return 'No se pudo calcular lo ya gastado. Intenta de nuevo.';
  }

  const { data: budget, error } = await supabase
    .from('budgets')
    .insert({
      ...header,
      user_id: userId,
      period_start: month.from,
      period_end: month.to,
      total_allocated: lines.reduce((sum, line) => sum + line.allocated_amount, 0),
      rollover_overspent: true,
    })
    .select('id, user_id, period_start, currency, rollover_unspent, collab_space_id')
    .single();
  if (error || !budget) return error?.message ?? 'Error al crear presupuesto';

  const { error: linesError } = await supabase.from('budget_categories').insert(
    lines.map((line) => ({
      budget_id: budget.id,
      category_id: line.category_id,
      allocated_amount: line.allocated_amount,
      ...(line.warning_threshold && { warning_threshold: line.warning_threshold }),
      spent_amount: spent.get(line.category_id) ?? 0,
    })),
  );
  if (linesError) {
    await supabase.from('budgets').delete().eq('id', budget.id);
    return linesError.message;
  }
  if (budget.rollover_unspent) await syncRollover(supabase, budget);
  return null;
}

/** El último presupuesto personal de un mes anterior que tenga categorías, para repetirlo. */
export async function previousBudget(supabase: Client, userId: string, monthStart: string) {
  const { data: budget } = await supabase
    .from('budgets')
    .select('id, mode, total_income_expected, currency, period_start, rollover_unspent')
    .eq('user_id', userId)
    .is('collab_space_id', null)
    .lt('period_end', monthStart)
    .order('period_start', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!budget) return null;

  const { data: lines } = await supabase
    .from('budget_categories')
    .select('category_id, allocated_amount, warning_threshold')
    .eq('budget_id', budget.id);
  return lines?.length ? { ...budget, lines } : null;
}
