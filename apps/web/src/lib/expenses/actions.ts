'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { expenseCreateSchema } from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { unreconcilePatch } from '@/lib/accounts/unreconcile';
import { expenseMovementForCard } from '@/lib/credit-cards/movement';
import {
  cancelPlansOfTransaction,
  createInstallmentPlan,
  readInstallmentForm,
  undoPurchase,
} from '@/lib/installments/create';
import { fetchPlanForTransaction } from '@/lib/installments/queries';
import { removeInterestOfPurchase } from '@/lib/installments/interest';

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

  // Cuotas (con o sin intereses): solo una compra con tarjeta de crédito (cargo a la tarjeta) se paga en cuotas.
  const installments = readInstallmentForm(formData, parsed.data.transaction_date);
  if (!installments.ok) redirect('/app/gastos/nuevo?error=' + encodeURIComponent(installments.error));
  if (installments.plan && movement.kind !== 'cc_charge') {
    redirect(
      '/app/gastos/nuevo?error=' +
        encodeURIComponent('Las cuotas solo aplican a compras con tarjeta de crédito.'),
    );
  }

  const { data: tx, error } = await supabase
    .from('transactions')
    .insert({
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
  })
    .select('id')
    .single();

  if (error || !tx) {
    redirect('/app/gastos/nuevo?error=' + encodeURIComponent(error?.message ?? 'No se pudo guardar el gasto.'));
  }

  // El cargo ya subió el saldo de la tarjeta por el total; el plan solo guarda el acuerdo de cuotas.
  if (installments.plan && parsed.data.card_id) {
    const created = await createInstallmentPlan(supabase, {
      userId: user.id,
      cardId: parsed.data.card_id,
      transactionId: tx.id,
      description: parsed.data.description || parsed.data.merchant_name || 'Compra a cuotas',
      total: parsed.data.amount,
      plan: installments.plan,
    });
    if (!created.ok) {
      await undoPurchase(supabase, tx.id);
      redirect('/app/gastos/nuevo?error=' + encodeURIComponent(created.error));
    }
  }

  revalidatePath('/app/gastos');
  revalidatePath('/app/cuentas');
  revalidatePath('/app/tarjetas');
  revalidatePath('/app/calendario');
  revalidatePath('/app');
  // «Se repite»: ya guardado, se pasa a elegir cada cuánto. Una compra a cuotas no se repite.
  if (formData.get('repeat') === 'on' && !installments.plan) redirect(`/app/fijos/nuevo?gasto=${tx.id}`);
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

  // Una compra a cuotas fija el total, la moneda y la tarjeta: cambiarlos descuadraría el acuerdo con el banco.
  const plan = await fetchPlanForTransaction(supabase, expenseId);
  if (plan && plan.status === 'active') {
    const { data: current } = await supabase
      .from('transactions')
      .select('amount, currency, card_id')
      .eq('id', expenseId)
      .maybeSingle();
    if (
      current &&
      (Number(current.amount) !== parsed.data.amount ||
        current.currency !== parsed.data.currency ||
        current.card_id !== (parsed.data.card_id ?? null))
    ) {
      redirect(
        `/app/gastos/${expenseId}/editar?error=` +
          encodeURIComponent(
            'Esta compra está en cuotas: el monto, la moneda y la tarjeta no se pueden cambiar. Elimínala y regístrala de nuevo.',
          ),
      );
    }
  }

  const unreconcile = await unreconcilePatch(supabase, expenseId, {
    amount: parsed.data.amount,
    transaction_date: parsed.data.transaction_date,
    account_id: movement.account_id,
  });
  const { error } = await supabase
    .from('transactions')
    .update({
      ...unreconcile,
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
  // Sin la compra no hay cuotas que facturar: el plan se cancela y, si llevaba intereses, los ya registrados se quitan
  // (el banco no cobra intereses de una compra que no existió; si se registra de nuevo, el plan nuevo trae los suyos).
  // Eso va ANTES de eliminar la compra: si algo falla, la compra sigue ahí y se puede volver a intentar (después no
  // quedaría cómo llegar a ella y los intereses quedarían huérfanos en la tarjeta).
  const planCancelled = await cancelPlansOfTransaction(supabase, txId);
  const interestRemoved = planCancelled && (await removeInterestOfPurchase(supabase, txId));
  if (!interestRemoved) {
    redirect(
      '/app/gastos?error=' +
        encodeURIComponent(
          'No se pudo eliminar la compra: no se pudieron cancelar sus cuotas o quitar sus intereses. No se eliminó nada; inténtalo de nuevo.',
        ),
    );
  }
  const { error } = await supabase
    .from('transactions')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', txId);
  if (error) {
    redirect('/app/gastos?error=' + encodeURIComponent(error.message));
  }

  revalidatePath('/app/gastos');
  revalidatePath('/app/cuentas');
  revalidatePath('/app/tarjetas');
  revalidatePath('/app/calendario');
  revalidatePath('/app');
}
