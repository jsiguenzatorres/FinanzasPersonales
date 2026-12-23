'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { creditCardCreateSchema, creditCardUpdateSchema } from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { resolveCatalogItem } from '@/lib/catalogs/queries';

const BANK_ERROR = 'El banco elegido no existe o está oculto. Elige otro de la lista.';

export async function createCreditCardAction(formData: FormData) {
  const cardType = formData.get('card_type') === 'debit' ? 'debit' : 'credit';

  const base = {
    card_type: cardType,
    bank_id: formData.get('bank_id'),
    card_name: formData.get('card_name'),
    card_brand: formData.get('card_brand') || undefined,
    card_number_mask: formData.get('card_number_mask') || undefined,
  };

  const raw =
    cardType === 'debit'
      ? { ...base, debit_account_id: formData.get('debit_account_id') || undefined }
      : {
          ...base,
          currency: formData.get('currency'),
          credit_limit: Number(formData.get('credit_limit')),
          opening_balance: Number(formData.get('opening_balance') || 0),
          cut_day: Number(formData.get('cut_day')),
          payment_due_day: Number(formData.get('payment_due_day')),
          interest_rate_annual_pct: Number(formData.get('interest_rate_annual_pct')),
          min_payment_pct: Number(formData.get('min_payment_pct') || 5),
        };

  const parsed = creditCardCreateSchema.safeParse(raw);

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect('/app/tarjetas/nueva?error=' + encodeURIComponent(message));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const card = parsed.data;
  // El banco sale del catálogo del usuario; el texto del nombre se guarda también porque lo leen otras pantallas.
  const bank = await resolveCatalogItem(supabase, 'bank', card.bank_id);
  if (!bank) redirect('/app/tarjetas/nueva?error=' + encodeURIComponent(BANK_ERROR));

  const identity = {
    user_id: user.id,
    bank_id: bank.id,
    bank_name: bank.label,
    card_name: card.card_name,
    card_brand: card.card_brand ?? null,
    card_number_mask: card.card_number_mask ?? null,
  };

  let insertError: { message: string } | null;

  if (card.card_type === 'debit') {
    // La tarjeta de débito no tiene saldo propio: es la cuenta. Hereda su moneda.
    const { data: account } = await supabase
      .from('accounts')
      .select('currency')
      .eq('id', card.debit_account_id)
      .maybeSingle();

    if (!account) {
      redirect(
        '/app/tarjetas/nueva?error=' + encodeURIComponent('La cuenta elegida no existe o no es tuya.'),
      );
    }

    ({ error: insertError } = await supabase.from('credit_cards').insert({
      ...identity,
      card_type: 'debit',
      debit_account_id: card.debit_account_id,
      currency: account.currency,
      credit_limit: null,
      cut_day: null,
      payment_due_day: null,
      min_payment_pct: null,
    }));
  } else {
    // El saldo actual no se escribe: lo calcula la base como deuda inicial + movimientos.
    ({ error: insertError } = await supabase.from('credit_cards').insert({
      ...identity,
      card_type: 'credit',
      currency: card.currency,
      credit_limit: card.credit_limit,
      opening_balance: card.opening_balance,
      cut_day: card.cut_day,
      payment_due_day: card.payment_due_day,
      interest_rate_annual: card.interest_rate_annual_pct / 100,
      min_payment_pct: card.min_payment_pct,
    }));
  }

  if (insertError) {
    redirect('/app/tarjetas/nueva?error=' + encodeURIComponent(insertError.message));
  }

  revalidatePath('/app/tarjetas');
  revalidatePath('/app');
  redirect('/app/tarjetas');
}

export async function editCreditCardAction(formData: FormData) {
  const cardId = formData.get('card_id');
  if (typeof cardId !== 'string') return;

  const supabase = await createSupabaseServerClient();

  // El tipo lo manda la base, no el formulario: no se puede cambiar editando.
  const { data: existing } = await supabase
    .from('credit_cards')
    .select('card_type, bank_id')
    .eq('id', cardId)
    .maybeSingle();

  if (!existing) {
    redirect('/app/tarjetas?error=' + encodeURIComponent('La tarjeta no existe o no es tuya.'));
  }

  const base = {
    card_type: existing.card_type,
    bank_id: formData.get('bank_id'),
    card_name: formData.get('card_name'),
    card_brand: formData.get('card_brand') || undefined,
    card_number_mask: formData.get('card_number_mask') || undefined,
  };

  const raw =
    existing.card_type === 'debit'
      ? base
      : {
          ...base,
          credit_limit: Number(formData.get('credit_limit')),
          opening_balance: Number(formData.get('opening_balance') || 0),
          cut_day: Number(formData.get('cut_day')),
          payment_due_day: Number(formData.get('payment_due_day')),
          interest_rate_annual_pct: Number(formData.get('interest_rate_annual_pct')),
          min_payment_pct: Number(formData.get('min_payment_pct') || 5),
        };

  const parsed = creditCardUpdateSchema.safeParse(raw);

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect(`/app/tarjetas/${cardId}/editar?error=` + encodeURIComponent(message));
  }

  const card = parsed.data;
  // Se acepta el banco que la tarjeta ya tenía aunque se haya ocultado después.
  const bank = await resolveCatalogItem(supabase, 'bank', card.bank_id, existing.bank_id);
  if (!bank) redirect(`/app/tarjetas/${cardId}/editar?error=` + encodeURIComponent(BANK_ERROR));

  const identity = {
    bank_id: bank.id,
    bank_name: bank.label,
    card_name: card.card_name,
    card_brand: card.card_brand ?? null,
    card_number_mask: card.card_number_mask ?? null,
  };

  const { error } = await supabase
    .from('credit_cards')
    .update(
      card.card_type === 'debit'
        ? identity
        : {
            ...identity,
            credit_limit: card.credit_limit,
            opening_balance: card.opening_balance,
            cut_day: card.cut_day,
            payment_due_day: card.payment_due_day,
            interest_rate_annual: card.interest_rate_annual_pct / 100,
            min_payment_pct: card.min_payment_pct,
          },
    )
    .eq('id', cardId);

  if (error) {
    redirect(`/app/tarjetas/${cardId}/editar?error=` + encodeURIComponent(error.message));
  }

  revalidatePath('/app/tarjetas');
  revalidatePath('/app');
  redirect('/app/tarjetas');
}

export async function archiveCreditCardAction(formData: FormData) {
  const cardId = formData.get('card_id');
  if (typeof cardId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  await supabase.from('credit_cards').update({ status: 'archived' }).eq('id', cardId);

  revalidatePath('/app/tarjetas');
}

/**
 * Intenta un borrado real. transactions.card_id es ON DELETE SET NULL, pero
 * un cc_charge exige card_id (chk_tx_account_or_card) — si la tarjeta tiene
 * cargos, el SET NULL en cascada viola ese check y Postgres rechaza el
 * delete completo. En ese caso sugerimos archivar.
 */
export async function deleteCreditCardAction(formData: FormData) {
  const cardId = formData.get('card_id');
  if (typeof cardId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('credit_cards').delete().eq('id', cardId);

  if (error) {
    const message =
      error.code === '23503' || error.code === '23514'
        ? 'Esta tarjeta tiene cargos registrados y no se puede eliminar. Archívala para conservar el historial.'
        : 'No se pudo eliminar la tarjeta.';
    redirect('/app/tarjetas?error=' + encodeURIComponent(message));
  }

  revalidatePath('/app/tarjetas');
  redirect('/app/tarjetas');
}

export async function registerPaymentAction(formData: FormData) {
  const cardId = formData.get('card_id');
  const accountId = formData.get('account_id');
  const amount = Number(formData.get('amount'));
  const paymentDate = formData.get('payment_date');

  if (
    typeof cardId !== 'string' ||
    typeof accountId !== 'string' ||
    typeof paymentDate !== 'string' ||
    !amount ||
    amount <= 0
  ) {
    redirect(`/app/tarjetas/${cardId}/pago?error=` + encodeURIComponent('Datos de pago inválidos'));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: card } = await supabase
    .from('credit_cards')
    .select('currency, card_type')
    .eq('id', cardId as string)
    .single();

  if (card?.card_type === 'debit') {
    redirect(
      `/app/tarjetas/${cardId}/pago?error=` +
        encodeURIComponent('Una tarjeta de débito no se paga: sus compras ya salieron de la cuenta.'),
    );
  }

  const { error } = await supabase.from('transactions').insert({
    user_id: user.id,
    account_id: accountId,
    card_id: cardId,
    kind: 'cc_payment',
    amount,
    currency: card?.currency ?? 'USD',
    transaction_date: paymentDate,
    description: 'Pago de tarjeta',
    capture_source: 'manual',
  });

  if (error) {
    redirect(`/app/tarjetas/${cardId}/pago?error=` + encodeURIComponent(error.message));
  }

  revalidatePath('/app/tarjetas');
  revalidatePath('/app/cuentas');
  revalidatePath('/app');
  redirect('/app/tarjetas');
}
