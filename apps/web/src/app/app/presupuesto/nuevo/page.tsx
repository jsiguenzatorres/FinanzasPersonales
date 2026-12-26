import { BudgetForm } from './budget-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { monthlyAverageByGroup } from '@/lib/expenses/category-spend';
import { getMySpaces } from '@/lib/collab/get-my-spaces';
import { fetchHiddenCategoryIds } from '@/lib/categories/hidden';
import { withoutHidden } from '@/lib/categories/rules';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';
import { loadCarryOption } from '@/lib/budgets/carry';
import { previousBudget } from '@/lib/budgets/create';
import { addDays, periodStart, todayIn } from '@flowfinance/shared/utils';

export default async function NewBudgetPage() {
  const supabase = await createSupabaseServerClient();
  const spaces = await getMySpaces();

  // Se leen todas (incluso archivadas) para que el gasto de subcategorías ocultas siga sumando a su grupo;
  // solo se ofrecen para presupuestar los grupos que el usuario no ocultó.
  const [{ data: storedCategories }, hiddenCategoryIds, names] = await Promise.all([
    supabase.from('categories').select('id, name, icon, parent_id, archived_at'),
    fetchHiddenCategoryIds(supabase),
    fetchCategoryNameOverrides(supabase),
  ]);
  // Con el nombre que el usuario ve (si renombró alguna del sistema).
  const allCategories = applyCategoryNames(storedCategories ?? [], names);

  const unavailableIds = new Set([
    ...hiddenCategoryIds,
    ...(allCategories ?? []).filter((c) => c.archived_at).map((c) => c.id),
  ]);
  const parentCategories = withoutHidden(
    (allCategories ?? []).filter((c) => !c.parent_id),
    unavailableIds,
  );
  const childToParent = new Map(
    (allCategories ?? [])
      .filter((c) => c.parent_id)
      .map((c) => [c.id, c.parent_id as string]),
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const today = todayIn(null);
  const average = await monthlyAverageByGroup(
    supabase,
    user!.id,
    { from: addDays(today, -90), to: today },
    childToParent,
  );

  const categories = parentCategories.map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    avgSpent: average.get(c.id) ?? 0,
  }));

  const { data: monthIncomes } = await supabase
    .from('income_entries')
    .select('net_amount')
    .is('deleted_at', null)
    .eq('is_collected', true)
    .gte('income_date', periodStart(today, 'month'));

  const suggestedIncome = (monthIncomes ?? []).reduce((sum, i) => sum + i.net_amount, 0);

  // Se ofrece marcada si el último presupuesto la usaba.
  const monthStart = periodStart(today, 'month');
  const previous = await previousBudget(supabase, user!.id, monthStart);
  const carry = await loadCarryOption(supabase, user!.id, monthStart, 'USD', previous?.rollover_unspent ?? false);

  return (
    <div className="mx-auto max-w-lg">
      <BudgetForm categories={categories} suggestedIncome={suggestedIncome} spaces={spaces} carry={carry} />
    </div>
  );
}
