'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { budgetCreateSchema } from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createMonthBudget, previousBudget } from '@/lib/budgets/create';
import { loadBudgetSpend } from '@/lib/budgets/spend';
import { syncRollover } from '@/lib/budgets/rollover';
import { periodOf, todayIn } from '@flowfinance/shared/utils';

/** Las líneas del formulario con monto. Los tres campos se repiten en el mismo orden, uno por categoría. */
function formLines(formData: FormData) {
  const categoryIds = formData.getAll('category_id') as string[];
  const allocatedAmounts = formData.getAll('allocated_amount') as string[];
  const thresholds = formData.getAll('warning_threshold') as string[];
  return categoryIds
    .map((id, i) => ({
      category_id: id,
      allocated_amount: Number(allocatedAmounts[i] || 0),
      warning_threshold: Number(thresholds[i]) || undefined,
    }))
    .filter((c) => c.allocated_amount > 0);
}

export async function createBudgetAction(formData: FormData) {
  const mode = formData.get('mode');
  const totalIncomeExpected = Number(formData.get('total_income_expected'));

  const categories = formLines(formData);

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

  const failed = await createMonthBudget(
    supabase,
    user.id,
    {
      mode: parsed.data.mode,
      total_income_expected: parsed.data.total_income_expected,
      collab_space_id: parsed.data.collab_space_id ?? null,
      // En un espacio compartido no hay sobrantes: se calculan sobre el presupuesto personal.
      rollover_unspent: !parsed.data.collab_space_id && formData.get('rollover_unspent') === 'on',
    },
    parsed.data.categories,
  );
  if (failed) redirect('/app/presupuesto/nuevo?error=' + encodeURIComponent(failed));

  revalidatePath('/app/presupuesto');
  revalidatePath('/app');
  redirect('/app/presupuesto');
}

/** Repite este mes las categorías y los montos del último presupuesto. */
export async function copyPreviousBudgetAction(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const today = todayIn(null);
  const { data: current } = await supabase
    .from('budgets')
    .select('id')
    .eq('user_id', user.id)
    .is('collab_space_id', null)
    .lte('period_start', today)
    .gte('period_end', today)
    .limit(1);
  if (current?.length) redirect('/app/presupuesto');

  const previous = await previousBudget(supabase, user.id, periodOf(today, 'month').from);
  if (!previous) redirect('/app/presupuesto/nuevo');

  const failed = await createMonthBudget(
    supabase,
    user.id,
    {
      mode: previous.mode,
      total_income_expected: previous.total_income_expected,
      currency: previous.currency,
      rollover_unspent: formData.get('rollover_unspent') === 'on',
    },
    previous.lines,
  );
  if (failed) redirect('/app/presupuesto?error=' + encodeURIComponent(failed));

  revalidatePath('/app/presupuesto');
  revalidatePath('/app');
  redirect('/app/presupuesto');
}

export async function editBudgetAction(formData: FormData) {
  const budgetId = formData.get('budget_id');
  if (typeof budgetId !== 'string') return;

  const mode = formData.get('mode');
  const totalIncomeExpected = Number(formData.get('total_income_expected'));
  const categories = formLines(formData);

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
  const added = parsed.data.categories.map((c) => c.category_id).filter((id) => !existingByCategoryId.has(id));
  let spentByNewCategory = new Map<string, number>();
  if (added.length > 0) {
    try {
      const period = { from: budget.period_start, to: budget.period_end };
      spentByNewCategory = await loadBudgetSpend(supabase, user.id, period, added);
    } catch {
      redirect(
        `/app/presupuesto/${budgetId}/editar?error=` +
          encodeURIComponent('No se pudo calcular lo ya gastado. Intenta de nuevo.'),
      );
    }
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
        .update({
          allocated_amount: c.allocated_amount,
          ...(c.warning_threshold && { warning_threshold: c.warning_threshold }),
        })
        .eq('id', existingId);
    } else {
      await supabase.from('budget_categories').insert({
        budget_id: budgetId,
        category_id: c.category_id,
        allocated_amount: c.allocated_amount,
        ...(c.warning_threshold && { warning_threshold: c.warning_threshold }),
        spent_amount: spentByNewCategory.get(c.category_id) ?? 0,
      });
    }
  }

  const totalAllocated = parsed.data.categories.reduce((sum, c) => sum + c.allocated_amount, 0);

  const { data: saved, error: updateError } = await supabase
    .from('budgets')
    .update({
      mode: parsed.data.mode,
      total_income_expected: parsed.data.total_income_expected,
      total_allocated: totalAllocated,
      collab_space_id: parsed.data.collab_space_id ?? null,
      // Solo si el formulario ofreció la casilla: si no la mostró, la opción se queda como estaba.
      ...(formData.has('rollover_offered') && { rollover_unspent: formData.get('rollover_unspent') === 'on' }),
    })
    .eq('id', budgetId)
    .select('id, user_id, period_start, currency, rollover_unspent, collab_space_id')
    .single();

  if (updateError) {
    redirect(`/app/presupuesto/${budgetId}/editar?error=` + encodeURIComponent(updateError.message));
  }

  // Después de guardar: las categorías nuevas reciben su sobrante y, si se apagó la opción, todas vuelven a cero.
  if (saved) await syncRollover(supabase, saved);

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
