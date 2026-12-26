import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { addDays, periodOf } from '@flowfinance/shared/utils';

type Client = SupabaseClient<Database>;

export interface LineAmounts {
  category_id: string;
  allocated_amount: number;
  rollover_amount: number;
  spent_amount: number;
}

const round = (amount: number) => Math.round(amount * 100) / 100;

/** Lo que quedó sin gastar en cada categoría. Lo gastado de más no pasa al mes siguiente. */
export function leftoverByCategory(lines: readonly LineAmounts[]): Map<string, number> {
  return new Map(
    lines.map((l) => [
      l.category_id,
      Math.max(0, round(l.allocated_amount + l.rollover_amount - l.spent_amount)),
    ]),
  );
}

/** Lo que vino del mes anterior, sumando las categorías. */
export function rolloverTotal(lines: readonly { rollover_amount: number }[]): number {
  return round(lines.reduce((sum, l) => sum + l.rollover_amount, 0));
}

export function previousMonthStart(monthStart: string): string {
  return periodOf(addDays(monthStart, -1), 'month').from;
}

/**
 * Lo que sobró en el presupuesto personal del mes justo anterior a `monthStart`. `null` si ese mes no tuvo uno en la
 * misma moneda. Falla si no se pudo leer.
 */
export async function previousLeftover(
  supabase: Client,
  userId: string,
  monthStart: string,
  currency: string,
): Promise<Map<string, number> | null> {
  const { data: budget, error } = await supabase
    .from('budgets')
    .select('id')
    .eq('user_id', userId)
    .is('collab_space_id', null)
    .eq('period_start', previousMonthStart(monthStart))
    .eq('currency', currency)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error('No se pudo leer el presupuesto anterior.');
  if (!budget) return null;

  const { data: lines, error: linesError } = await supabase
    .from('budget_categories')
    .select('category_id, allocated_amount, rollover_amount, spent_amount')
    .eq('budget_id', budget.id);
  if (linesError) throw new Error('No se pudo leer el presupuesto anterior.');
  return leftoverByCategory(lines ?? []);
}

export interface RolloverBudget {
  id: string;
  user_id: string;
  period_start: string;
  currency: string;
  rollover_unspent: boolean;
  collab_space_id: string | null;
}

/**
 * Deja al día lo que cada categoría trae del mes anterior (cero si la opción está apagada). Se repite al abrir el
 * presupuesto porque un gasto atrasado cambia lo que sobró. Si algo no se puede leer, no toca nada.
 */
export async function syncRollover(supabase: Client, budget: RolloverBudget): Promise<void> {
  try {
    const leftover =
      budget.rollover_unspent && !budget.collab_space_id
        ? await previousLeftover(supabase, budget.user_id, budget.period_start, budget.currency)
        : null;
    const { data: lines, error } = await supabase
      .from('budget_categories')
      .select('id, category_id, rollover_amount')
      .eq('budget_id', budget.id);
    if (error) return;

    await Promise.all(
      (lines ?? [])
        .map((line) => ({ ...line, amount: leftover?.get(line.category_id) ?? 0 }))
        .filter((line) => line.amount !== line.rollover_amount)
        .map((line) =>
          supabase
            .from('budget_categories')
            .update({ rollover_amount: line.amount })
            .eq('id', line.id),
        ),
    );
  } catch {
    // Se vuelve a intentar la próxima vez que se abra el presupuesto.
  }
}
