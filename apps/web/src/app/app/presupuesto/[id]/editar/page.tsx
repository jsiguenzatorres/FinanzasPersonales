import { notFound } from 'next/navigation';
import { BudgetForm } from '../../nuevo/budget-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMySpaces } from '@/lib/collab/get-my-spaces';
import { fetchHiddenCategoryIds } from '@/lib/categories/hidden';
import { withoutHidden } from '@/lib/categories/rules';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';

export default async function EditBudgetPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const [{ data: budget }, { data: budgetCategories }, { data: storedCategories }, spaces, hiddenCategoryIds, names] =
    await Promise.all([
      supabase.from('budgets').select('*').eq('id', id).single(),
      supabase.from('budget_categories').select('category_id, allocated_amount').eq('budget_id', id),
      // Todas, incluso archivadas: el gasto de subcategorías ocultas sigue sumando a su grupo.
      supabase.from('categories').select('id, name, icon, parent_id, archived_at'),
      getMySpaces(),
      fetchHiddenCategoryIds(supabase),
      fetchCategoryNameOverrides(supabase),
    ]);

  if (!budget) notFound();

  // Con el nombre que el usuario ve (si renombró alguna del sistema).
  const allCategories = applyCategoryNames(storedCategories ?? [], names);

  // Un grupo oculto o archivado que ya tiene monto en este presupuesto se sigue ofreciendo: si desapareciera del
  // formulario, al guardar se perdería su asignación.
  const unavailableIds = new Set([
    ...hiddenCategoryIds,
    ...(allCategories ?? []).filter((c) => c.archived_at).map((c) => c.id),
  ]);
  const parentCategories = withoutHidden(
    (allCategories ?? []).filter((c) => !c.parent_id),
    unavailableIds,
    (budgetCategories ?? []).map((bc) => bc.category_id),
  );
  const childToParent = new Map(
    (allCategories ?? []).filter((c) => c.parent_id).map((c) => [c.id, c.parent_id as string]),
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

  const allocations = Object.fromEntries(
    (budgetCategories ?? []).map((bc) => [bc.category_id, String(bc.allocated_amount)]),
  );

  return (
    <div className="mx-auto max-w-lg">
      <BudgetForm
        categories={categories}
        suggestedIncome={budget.total_income_expected}
        spaces={spaces}
        initialValues={{
          id: budget.id,
          mode: budget.mode,
          total_income_expected: String(budget.total_income_expected),
          allocations,
          collab_space_id: budget.collab_space_id ?? undefined,
        }}
      />
    </div>
  );
}
