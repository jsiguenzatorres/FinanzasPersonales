import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { addDays, periodStart } from '@flowfinance/shared/utils';
import { rolloverTotal } from '@/lib/budgets/rollover';
import { getUpcomingCalendarEvents } from '@/lib/calendar/aggregate';
import { computePersonalExpenseTotal } from '@/lib/expenses/personal-spend';
import { buildDailySummary, type SummaryLine } from './summary';

async function loadBudget(supabase: SupabaseClient<Database>, userId: string, today: string) {
  const { data: budget, error } = await supabase
    .from('budgets')
    .select('id, total_allocated')
    .eq('user_id', userId)
    .is('collab_space_id', null)
    .lte('period_start', today)
    .gte('period_end', today)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error('No se pudo leer el presupuesto.');
  if (!budget) return null;
  const { data: lines, error: linesError } = await supabase
    .from('budget_categories')
    .select('spent_amount, rollover_amount')
    .eq('budget_id', budget.id);
  if (linesError) throw new Error('No se pudo leer el presupuesto.');
  return {
    limit: budget.total_allocated + rolloverTotal(lines ?? []),
    spent: (lines ?? []).reduce((sum, line) => sum + line.spent_amount, 0),
  };
}

/** `null` si algo no se pudo leer: es mejor no mostrar el resumen que mostrarlo con cifras incompletas. */
export async function loadDailySummary(
  supabase: SupabaseClient<Database>,
  userId: string,
  today: string,
  currency: string,
): Promise<SummaryLine[] | null> {
  const yesterday = addDays(today, -1);
  try {
    const [spentYesterday, spentMonth, budget, events] = await Promise.all([
      computePersonalExpenseTotal(supabase, userId, { from: yesterday, to: yesterday }),
      computePersonalExpenseTotal(supabase, userId, {
        from: periodStart(today, 'month'),
        to: today,
      }),
      loadBudget(supabase, userId, today),
      getUpcomingCalendarEvents(supabase, userId),
    ]);
    return buildDailySummary({ today, currency, spentYesterday, spentMonth, budget, events });
  } catch (error) {
    console.error('[MiCartera resumen] error:', error);
    return null;
  }
}
