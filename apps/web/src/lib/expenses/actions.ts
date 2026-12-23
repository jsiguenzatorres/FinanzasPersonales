'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { expenseCreateSchema } from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { expenseMovementForCard } from '@/lib/credit-cards/movement';

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Decide cómo se guarda el gasto según cómo se pagó. Con cuenta: gasto normal. Con tarjeta de
 * crédito: cargo a la tarjeta. Con tarjeta de débito: gasto de la cuenta asociada a la tarjeta.
 */
async function resolveMovement(supabase: Supabase, accountId: string | undefined, cardId: string | undefined) {
  if (!cardId) {
    return { ok: true as const, kind: 'expense' as const, account_id: accountId ?? null };
  }
  const { data: card } = await supabase
    .from('credit_cards')
    .select('card_type, debit_account_id')
    .eq('id', cardId)
    .maybeSingle();
  return expenseMovementForCard(
    card
      ? { card_type: card.card_type === 'debit' ? 'debit' : 'credit', debit_account_id: card.debit_account_id }
      : null,
  );
}

export async function createExpenseAction(formData: FormData) {
  const paymentMethod = formData.get('payment_method');
  const accountId = formData.get('account_id');
  const cardId = formData.get('card_id');

  const raw = {
    amount: Number(formData.get('amount')),
    currency: formData.get('currency'),
    transaction_date: formData.get('transaction_date'),
    account_id: paymentMethod === 'account' ? accountId || undefined : undefined,
    card_id: paymentMethod === 'card' ? cardId || undefined : undefined,
    category_id: formData.get('category_id') || undefined,
    merchant_name: formData.get('merchant_name') || undefined,
    description: formData.get('description') || undefined,
    notes: formData.get('notes') || undefined,
    receipt_url: formData.get('receipt_url') || undefined,
    collab_space_id: formData.get('collab_space_id') || undefined,
  };

  const parsed = expenseCreateSchema.safeParse(raw);

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect('/app/gastos/nuevo?error=' + encodeURIComponent(message));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const movement = await resolveMovement(supabase, parsed.data.account_id, parsed.data.card_id);
  if (!movement.ok) {
    redirect('/app/gastos/nuevo?error=' + encodeURIComponent(movement.error));
  }

  const { error } = await supabase.from('transactions').insert({
    user_id: user.id,
    account_id: movement.account_id,
    card_id: parsed.data.card_id ?? null,
    category_id: parsed.data.category_id ?? null,
    kind: movement.kind,
    amount: parsed.data.amount,
    currency: parsed.data.currency,
    transaction_date: parsed.data.transaction_date,
    merchant_name: parsed.data.merchant_name ?? null,
    description: parsed.data.description ?? null,
    notes: parsed.data.notes ?? null,
    receipt_url: parsed.data.receipt_url ?? null,
    capture_source: parsed.data.receipt_url ? 'ocr_receipt' : 'manual',
    collab_space_id: parsed.data.collab_space_id ?? null,
  });

  if (error) {
    redirect('/app/gastos/nuevo?error=' + encodeURIComponent(error.message));
  }

  revalidatePath('/app/gastos');
  revalidatePath('/app/cuentas');
  revalidatePath('/app/tarjetas');
  revalidatePath('/app');
  redirect('/app/gastos');
}

export async function editExpenseAction(formData: FormData) {
  const expenseId = formData.get('expense_id');
  if (typeof expenseId !== 'string') return;

  const paymentMethod = formData.get('payment_method');
  const accountId = formData.get('account_id');
  const cardId = formData.get('card_id');

  const raw = {
    amount: Number(formData.get('amount')),
    currency: formData.get('currency'),
    transaction_date: formData.get('transaction_date'),
    account_id: paymentMethod === 'account' ? accountId || undefined : undefined,
    card_id: paymentMethod === 'card' ? cardId || undefined : undefined,
    category_id: formData.get('category_id') || undefined,
    merchant_name: formData.get('merchant_name') || undefined,
    description: formData.get('description') || undefined,
    notes: formData.get('notes') || undefined,
    receipt_url: formData.get('receipt_url') || undefined,
    collab_space_id: formData.get('collab_space_id') || undefined,
  };

  const parsed = expenseCreateSchema.safeParse(raw);

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect(`/app/gastos/${expenseId}/editar?error=` + encodeURIComponent(message));
  }

  const supabase = await createSupabaseServerClient();
  const movement = await resolveMovement(supabase, parsed.data.account_id, parsed.data.card_id);
  if (!movement.ok) {
    redirect(`/app/gastos/${expenseId}/editar?error=` + encodeURIComponent(movement.error));
  }

  const { error } = await supabase
    .from('transactions')
    .update({
      account_id: movement.account_id,
      card_id: parsed.data.card_id ?? null,
      category_id: parsed.data.category_id ?? null,
      kind: movement.kind,
      amount: parsed.data.amount,
      currency: parsed.data.currency,
      transaction_date: parsed.data.transaction_date,
      merchant_name: parsed.data.merchant_name ?? null,
      description: parsed.data.description ?? null,
      notes: parsed.data.notes ?? null,
      receipt_url: parsed.data.receipt_url ?? null,
      collab_space_id: parsed.data.collab_space_id ?? null,
    })
    .eq('id', expenseId);

  if (error) {
    redirect(`/app/gastos/${expenseId}/editar?error=` + encodeURIComponent(error.message));
  }

  revalidatePath('/app/gastos');
  revalidatePath('/app/cuentas');
  revalidatePath('/app/tarjetas');
  revalidatePath('/app');
  redirect(`/app/gastos/${expenseId}`);
}

export async function deleteExpenseAction(formData: FormData) {
  const txId = formData.get('transaction_id');
  if (typeof txId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  await supabase
    .from('transactions')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', txId);

  revalidatePath('/app/gastos');
  revalidatePath('/app/cuentas');
  revalidatePath('/app/tarjetas');
  revalidatePath('/app');
}
