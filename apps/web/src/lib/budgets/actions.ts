'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { budgetCreateSchema } from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { spentInCategory } from '@/lib/expenses/category-spend';
import { periodOf, todayIn } from '@flowfinance/shared/utils';

export async function createBudgetAction(formData: FormData) {
  const mode = formData.get('mode');
  const totalIncomeExpected = Number(formData.get('total_income_expected'));

  const categoryIds = formData.getAll('category_id') as string[];
  const allocatedAmounts = formData.getAll('allocated_amount') as string[];

  const categories = categoryIds
    .map((id, i) => ({ category_id: id, allocated_amount: Number(allocatedAmounts[i] || 0) }))
    .filter((c) => c.allocated_amount > 0);

  const parsed = budgetCreateSchema.safeParse({
    mode,
    total_income_expected: totalIncomeExpected,
    categories,
    collab_space_id: formData.get('collab_space_id') || undefined,
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect('/app/presupuesto/nuevo?error=' + encodeURIComponent(message));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const month = periodOf(todayIn(null), 'month');

  const totalAllocated = parsed.data.categories.reduce((sum, c) => sum + c.allocated_amount, 0);

  const { data: budget, error: budgetError } = await supabase
    .from('budgets')
    .insert({
      user_id: user.id,
      period_start: month.from,
      period_end: month.to,
      mode: parsed.data.mode,
      total_income_expected: parsed.data.total_income_expected,
      total_allocated: totalAllocated,
      rollover_overspent: true,
      collab_space_id: parsed.data.collab_space_id ?? null,
    })
    .select('id')
    .single();

  if (budgetError || !budget) {
    redirect(
      '/app/presupuesto/nuevo?error=' +
        encodeURIComponent(budgetError?.message ?? 'Error al crear presupuesto'),
    );
  }

  const rows = parsed.data.categories.map((c) => ({
    budget_id: budget.id,
    category_id: c.category_id,
    allocated_amount: c.allocated_amount,
  }));

  const { error: catError } = await supabase.from('budget_categories').insert(rows);

  if (catError) {
    redirect('/app/presupuesto/nuevo?error=' + encodeURIComponent(catError.message));
  }

  revalidatePath('/app/presupuesto');
  revalidatePath('/app');
  redirect('/app/presupuesto');
}

export async function editBudgetAction(formData: FormData) {
  const budgetId = formData.get('budget_id');
  if (typeof budgetId !== 'string') return;

  const mode = formData.get('mode');
  const totalIncomeExpected = Number(formData.get('total_income_expected'));
  const categoryIds = formData.getAll('category_id') as string[];
  const allocatedAmounts = formData.getAll('allocated_amount') as string[];

  const categories = categoryIds
    .map((id, i) => ({ category_id: id, allocated_amount: Number(allocatedAmounts[i] || 0) }))
    .filter((c) => c.allocated_amount > 0);

  const parsed = budgetCreateSchema.safeParse({
    mode,
    total_income_expected: totalIncomeExpected,
    categories,
    collab_space_id: formData.get('collab_space_id') || undefined,
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect(`/app/presupuesto/${budgetId}/editar?error=` + encodeURIComponent(message));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: budget } = await supabase
    .from('budgets')
    .select('period_start, period_end')
    .eq('id', budgetId)
    .single();

  if (!budget) {
    redirect('/app/presupuesto?error=' + encodeURIComponent('Presupuesto no encontrado.'));
  }

  const { data: existingCats } = await supabase
    .from('budget_categories')
    .select('id, category_id')
    .eq('budget_id', budgetId);

  const existingByCategoryId = new Map((existingCats ?? []).map((c) => [c.category_id, c.id]));
  const newCategoryIds = new Set(parsed.data.categories.map((c) => c.category_id));

  // spent_amount solo lo mantiene al día el trigger de transactions hacia adelante: una categoría agregada a mitad de
  // mes no hereda lo ya gastado, así que se calcula aquí. Va antes de guardar nada: si falla, el presupuesto no cambia.
  const spentByNewCategory = new Map<string, number>();
  try {
    for (const { category_id: id } of parsed.data.categories) {
      if (existingByCategoryId.has(id)) continue;
      const period = { from: budget.period_start, to: budget.period_end };
      spentByNewCategory.set(id, await spentInCategory(supabase, user.id, id, period));
    }
  } catch {
    redirect(
      `/app/presupuesto/${budgetId}/editar?error=` +
        encodeURIComponent('No se pudo calcular lo ya gastado. Intenta de nuevo.'),
    );
  }

  const toRemove = (existingCats ?? []).filter((c) => !newCategoryIds.has(c.category_id));
  if (toRemove.length > 0) {
    await supabase.from('budget_categories').delete().in('id', toRemove.map((c) => c.id));
  }

  for (const c of parsed.data.categories) {
    const existingId = existingByCategoryId.get(c.category_id);
    if (existingId) {
      await supabase
        .from('budget_categories')
        .update({ allocated_amount: c.allocated_amount })
        .eq('id', existingId);
    } else {
      await supabase.from('budget_categories').insert({
        budget_id: budgetId,
        category_id: c.category_id,
        allocated_amount: c.allocated_amount,
        spent_amount: spentByNewCategory.get(c.category_id) ?? 0,
      });
    }
  }

  const totalAllocated = parsed.data.categories.reduce((sum, c) => sum + c.allocated_amount, 0);

  const { error: updateError } = await supabase
    .from('budgets')
    .update({
      mode: parsed.data.mode,
      total_income_expected: parsed.data.total_income_expected,
      total_allocated: totalAllocated,
      collab_space_id: parsed.data.collab_space_id ?? null,
    })
    .eq('id', budgetId);

  if (updateError) {
    redirect(`/app/presupuesto/${budgetId}/editar?error=` + encodeURIComponent(updateError.message));
  }

  revalidatePath('/app/presupuesto');
  revalidatePath('/app');
  redirect('/app/presupuesto');
}

export async function deleteBudgetAction(formData: FormData) {
  const budgetId = formData.get('budget_id');
  if (typeof budgetId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  // budget_categories cascada — no hay transacciones que referencien budgets
  // directamente, así que borrar un presupuesto es siempre seguro.
  await supabase.from('budgets').delete().eq('id', budgetId);

  revalidatePath('/app/presupuesto');
  revalidatePath('/app');
  redirect('/app/presupuesto');
}
