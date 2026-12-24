import { BudgetForm } from './budget-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMySpaces } from '@/lib/collab/get-my-spaces';
import { fetchHiddenCategoryIds } from '@/lib/categories/hidden';
import { withoutHidden } from '@/lib/categories/rules';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';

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

  const threeMonthsAgo = new Date();
  threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

  const { data: recentExpenses } = await supabase
    .from('transactions')
    .select('amount, category_id')
    .in('kind', ['expense', 'cc_charge'])
    .is('deleted_at', null)
    .gte('transaction_date', threeMonthsAgo.toISOString().slice(0, 10));

  const spentByParent = new Map<string, number>();
  for (const tx of recentExpenses ?? []) {
    if (!tx.category_id) continue;
    const parentId = childToParent.get(tx.category_id) ?? tx.category_id;
    spentByParent.set(parentId, (spentByParent.get(parentId) ?? 0) + tx.amount);
  }

  const categories = parentCategories.map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    avgSpent: (spentByParent.get(c.id) ?? 0) / 3,
  }));

  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  const { data: monthIncomes } = await supabase
    .from('income_entries')
    .select('net_amount')
    .is('deleted_at', null)
    .eq('is_collected', true)
    .gte('income_date', startOfMonth.toISOString().slice(0, 10));

  const suggestedIncome = (monthIncomes ?? []).reduce((sum, i) => sum + i.net_amount, 0);

  return (
    <div className="mx-auto max-w-lg">
      <BudgetForm categories={categories} suggestedIncome={suggestedIncome} spaces={spaces} />
    </div>
  );
}
