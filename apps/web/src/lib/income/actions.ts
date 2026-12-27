'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { incomeCreateSchema } from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { resolveCatalogItem } from '@/lib/catalogs/queries';
import { unreconcilePatch } from '@/lib/accounts/unreconcile';
import { buildDeductions } from './deductions';

const INCOME_TYPE_ERROR = 'El tipo de ingreso elegido no existe o está oculto. Elige otro de la lista.';

/** ISSS, AFP y renta de un salario, tal como se escribieron. Los demás tipos de ingreso no llevan detalle. */
function salaryDetail(formData: FormData, behavior: string | null): ReturnType<typeof buildDeductions> {
  if (behavior !== 'salary') return { ok: true };
  const field = (name: string) => String(formData.get(name) ?? '');
  return buildDeductions(Number(formData.get('gross_amount')), Number(formData.get('net_amount')), {
    isss: field('deduction_isss'),
    afp: field('deduction_afp'),
    isr: field('deduction_isr'),
  });
}

export async function createIncomeAction(formData: FormData) {
  const isCollected = formData.get('is_collected') === 'on';

  // Distribución a metas — solo tiene efecto si is_collected=true (§3 de
  // docs/modules/mod-05-metas.md). Viene como JSON de un campo oculto porque
  // FormData no soporta objetos anidados directamente.
  const goalAllocationRaw = formData.get('goal_allocation');
  let goalAllocation: Record<string, number> | undefined;
  if (isCollected && typeof goalAllocationRaw === 'string' && goalAllocationRaw) {
    try {
      const parsed = JSON.parse(goalAllocationRaw) as Record<string, number>;
      const nonZero = Object.fromEntries(Object.entries(parsed).filter(([, v]) => v > 0));
      if (Object.keys(nonZero).length > 0) goalAllocation = nonZero;
    } catch {
      // Ignora un JSON malformado — no bloquea el registro del ingreso.
    }
  }

  const supabase = await createSupabaseServerClient();

  // El tipo sale del catálogo del usuario; `type` (valor interno para los reportes) se deduce de su comportamiento.
  const typeId = formData.get('income_type_id');
  const incomeType =
    typeof typeId === 'string' && typeId ? await resolveCatalogItem(supabase, 'income_type', typeId) : null;
  if (!incomeType) redirect('/app/ingresos/nueva?error=' + encodeURIComponent(INCOME_TYPE_ERROR));

  const detail = salaryDetail(formData, incomeType.behavior);
  if (!detail.ok) redirect('/app/ingresos/nueva?error=' + encodeURIComponent(detail.error));

  const raw = {
    type: incomeType.behavior,
    income_type_id: incomeType.id,
    source_name: formData.get('source_name'),
    gross_amount: Number(formData.get('gross_amount')),
    net_amount: Number(formData.get('net_amount')),
    currency: formData.get('currency'),
    income_date: formData.get('income_date'),
    account_id: formData.get('account_id'),
    is_collected: isCollected,
    expected_date: formData.get('expected_date') || undefined,
    notes: formData.get('notes') || undefined,
    deductions: detail.deductions,
    goal_allocation: goalAllocation,
  };

  const parsed = incomeCreateSchema.safeParse(raw);

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect('/app/ingresos/nueva?error=' + encodeURIComponent(message));
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: income, error: incomeError } = await supabase
    .from('income_entries')
    .insert({
      user_id: user.id,
      account_id: parsed.data.account_id,
      type: parsed.data.type,
      income_type_id: parsed.data.income_type_id,
      source_name: parsed.data.source_name,
      gross_amount: parsed.data.gross_amount,
      net_amount: parsed.data.net_amount,
      deductions: parsed.data.deductions ?? [],
      currency: parsed.data.currency,
      income_date: parsed.data.income_date,
      is_collected: parsed.data.is_collected,
      expected_date: parsed.data.expected_date ?? null,
      notes: parsed.data.notes ?? null,
      goal_allocation: parsed.data.goal_allocation ?? {},
    })
    .select('id')
    .single();

  if (incomeError || !income) {
    redirect(
      '/app/ingresos/nueva?error=' + encodeURIComponent(incomeError?.message ?? 'Error al guardar'),
    );
  }

  if (parsed.data.goal_allocation && Object.keys(parsed.data.goal_allocation).length > 0) {
    const contributions = Object.entries(parsed.data.goal_allocation).map(([goalId, amount]) => ({
      user_id: user.id,
      goal_id: goalId,
      income_entry_id: income.id,
      amount,
      currency: parsed.data.currency,
      contribution_date: parsed.data.income_date,
      source: 'auto_income',
    }));
    await supabase.from('goal_contributions').insert(contributions);
  }

  if (parsed.data.is_collected) {
    const { data: tx, error: txError } = await supabase
      .from('transactions')
      .insert({
        user_id: user.id,
        account_id: parsed.data.account_id,
        kind: 'income',
        amount: parsed.data.net_amount,
        currency: parsed.data.currency,
        transaction_date: parsed.data.income_date,
        description: parsed.data.source_name,
        capture_source: 'manual',
      })
      .select('id')
      .single();

    if (!txError && tx) {
      await supabase.from('income_entries').update({ transaction_id: tx.id }).eq('id', income.id);
    }
  }

  revalidatePath('/app/ingresos');
  revalidatePath('/app/cuentas');
  revalidatePath('/app');
  if (formData.get('repeat') === 'on') redirect(`/app/fijos/nuevo?ingreso=${income.id}`);
  redirect('/app/ingresos');
}

export async function editIncomeAction(formData: FormData) {
  const incomeId = formData.get('income_id');
  if (typeof incomeId !== 'string') return;

  const isCollected = formData.get('is_collected') === 'on';

  const supabase = await createSupabaseServerClient();

  const { data: existing } = await supabase
    .from('income_entries')
    .select('transaction_id, income_type_id')
    .eq('id', incomeId)
    .single();

  // Se acepta el tipo que el ingreso ya tenía aunque se haya ocultado después.
  const typeId = formData.get('income_type_id');
  const incomeType =
    typeof typeId === 'string' && typeId
      ? await resolveCatalogItem(supabase, 'income_type', typeId, existing?.income_type_id)
      : null;
  if (!incomeType) {
    redirect(`/app/ingresos/${incomeId}/editar?error=` + encodeURIComponent(INCOME_TYPE_ERROR));
  }

  const detail = salaryDetail(formData, incomeType.behavior);
  if (!detail.ok) redirect(`/app/ingresos/${incomeId}/editar?error=` + encodeURIComponent(detail.error));

  const raw = {
    type: incomeType.behavior,
    income_type_id: incomeType.id,
    source_name: formData.get('source_name'),
    gross_amount: Number(formData.get('gross_amount')),
    net_amount: Number(formData.get('net_amount')),
    currency: formData.get('currency'),
    income_date: formData.get('income_date'),
    account_id: formData.get('account_id'),
    is_collected: isCollected,
    expected_date: formData.get('expected_date') || undefined,
    notes: formData.get('notes') || undefined,
    deductions: detail.deductions,
  };

  const parsed = incomeCreateSchema.safeParse(raw);

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect(`/app/ingresos/${incomeId}/editar?error=` + encodeURIComponent(message));
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { error: incomeError } = await supabase
    .from('income_entries')
    .update({
      account_id: parsed.data.account_id,
      type: parsed.data.type,
      income_type_id: parsed.data.income_type_id,
      source_name: parsed.data.source_name,
      gross_amount: parsed.data.gross_amount,
      net_amount: parsed.data.net_amount,
      deductions: parsed.data.deductions ?? [],
      currency: parsed.data.currency,
      income_date: parsed.data.income_date,
      is_collected: parsed.data.is_collected,
      expected_date: parsed.data.expected_date ?? null,
      notes: parsed.data.notes ?? null,
    })
    .eq('id', incomeId);

  if (incomeError) {
    redirect(`/app/ingresos/${incomeId}/editar?error=` + encodeURIComponent(incomeError.message));
  }

  // Mantener sincronizada la transacción de cobro vinculada (si existe).
  if (parsed.data.is_collected && existing?.transaction_id) {
    // Seguía cobrado: actualizar la transacción existente.
    const unreconcile = await unreconcilePatch(supabase, existing.transaction_id, {
      amount: parsed.data.net_amount,
      transaction_date: parsed.data.income_date,
      account_id: parsed.data.account_id,
    });
    await supabase
      .from('transactions')
      .update({
        ...unreconcile,
        account_id: parsed.data.account_id,
        amount: parsed.data.net_amount,
        currency: parsed.data.currency,
        transaction_date: parsed.data.income_date,
        description: parsed.data.source_name,
      })
      .eq('id', existing.transaction_id);
  } else if (parsed.data.is_collected && !existing?.transaction_id) {
    // Antes no estaba cobrado, ahora sí: crear la transacción de cobro.
    const { data: tx } = await supabase
      .from('transactions')
      .insert({
        user_id: user.id,
        account_id: parsed.data.account_id,
        kind: 'income',
        amount: parsed.data.net_amount,
        currency: parsed.data.currency,
        transaction_date: parsed.data.income_date,
        description: parsed.data.source_name,
        capture_source: 'manual',
      })
      .select('id')
      .single();

    if (tx) {
      await supabase.from('income_entries').update({ transaction_id: tx.id }).eq('id', incomeId);
    }
  } else if (!parsed.data.is_collected && existing?.transaction_id) {
    // Ya no está cobrado: eliminar (soft-delete) la transacción de cobro.
    await supabase
      .from('transactions')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', existing.transaction_id);
    await supabase.from('income_entries').update({ transaction_id: null }).eq('id', incomeId);
  }

  revalidatePath('/app/ingresos');
  revalidatePath('/app/cuentas');
  revalidatePath('/app');
  redirect(`/app/ingresos/${incomeId}`);
}

export async function deleteIncomeAction(formData: FormData) {
  const incomeId = formData.get('income_id');
  if (typeof incomeId !== 'string') return;

  const supabase = await createSupabaseServerClient();

  const { data: income } = await supabase
    .from('income_entries')
    .select('transaction_id')
    .eq('id', incomeId)
    .single();

  const now = new Date().toISOString();

  await supabase.from('income_entries').update({ deleted_at: now }).eq('id', incomeId);

  if (income?.transaction_id) {
    await supabase.from('transactions').update({ deleted_at: now }).eq('id', income.transaction_id);
  }

  // goal_contributions no tiene soft-delete — se borra de verdad para que
  // el trigger de saldo reverse current_amount en las metas afectadas.
  await supabase.from('goal_contributions').delete().eq('income_entry_id', incomeId);

  revalidatePath('/app/ingresos');
  revalidatePath('/app/cuentas');
  revalidatePath('/app');
}
