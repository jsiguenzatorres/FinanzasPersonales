'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import {
  familyLoanCreateSchema,
  familyLoanUpdateSchema,
  familyLoanPaymentCreateSchema,
} from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { resolveCatalogItem } from '@/lib/catalogs/queries';
import { resolveContact } from '@/lib/contacts/queries';
import { saveNewContact } from '@/lib/contacts/save-new';
import { resolveDebt } from '@/lib/debts/queries';
import {
  cancelPlansOfTransaction,
  createInstallmentPlan,
  readInstallmentForm,
  undoPurchase,
} from '@/lib/installments/create';

const CARD_DELIVERY_METHODS = ['credit_purchase', 'credit_cash_advance'];

const MODE_ERROR = 'La modalidad de entrega elegida no existe o está oculta. Elige otra de la lista.';
const CONTACT_ERROR =
  'El contacto elegido no existe, está oculto o no es un deudor. Elige otro o escribe los datos a mano.';
const DEBT_ERROR =
  'El crédito elegido no existe o ya no está activo. Elige otro o déjalo en «con mi propio dinero».';
const RELATIONSHIP_ERROR = 'El parentesco elegido no existe o está oculto. Elige otro de la lista.';
const CATEGORY_ERROR = 'La categoría de destino elegida no existe o está oculta. Elige otra de la lista.';

function textOf(value: FormDataEntryValue | null): string | null {
  return typeof value === 'string' && value ? value : null;
}

export async function createFamilyLoanAction(formData: FormData) {
  const existingTxId = formData.get('existing_transaction_id');

  const supabase = await createSupabaseServerClient();

  // La modalidad y la categoría salen del catálogo del usuario. De la modalidad se deduce el valor interno
  // (`delivery_method`) del que depende la lógica (tarjeta o cuenta, aviso del retiro). El vínculo a un gasto ya
  // registrado no pide modalidad: manda `delivery_method` («transfer») y la base enlaza la predefinida.
  const modeId = textOf(formData.get('delivery_mode_id'));
  const mode = modeId ? await resolveCatalogItem(supabase, 'loan_delivery_mode', modeId) : null;
  if (modeId && !mode) redirect('/app/prestamos/nuevo?error=' + encodeURIComponent(MODE_ERROR));

  const categoryId = textOf(formData.get('category_id'));
  const category = categoryId ? await resolveCatalogItem(supabase, 'loan_category', categoryId) : null;
  if (categoryId && !category) redirect('/app/prestamos/nuevo?error=' + encodeURIComponent(CATEGORY_ERROR));

  // Crédito propio con el que se financió el préstamo (opcional): solo un crédito activo del usuario.
  const debtId = textOf(formData.get('funded_by_debt_id'));
  const debt = debtId ? await resolveDebt(supabase, debtId) : null;
  if (debtId && !debt) redirect('/app/prestamos/nuevo?error=' + encodeURIComponent(DEBT_ERROR));

  // Si eligió un deudor del directorio, nombre, relación y correo salen del contacto (no de lo que llegue escrito).
  const contactId = textOf(formData.get('contact_id'));
  const contact = contactId ? await resolveContact(supabase, contactId, 'debtor') : null;
  if (contactId && !contact) redirect('/app/prestamos/nuevo?error=' + encodeURIComponent(CONTACT_ERROR));

  // Escrito a mano, el parentesco sale del catálogo; MiCartera manda su nombre en `relationship`.
  const relationshipId = contact ? null : textOf(formData.get('contact_relationship_id'));
  const relationship = relationshipId
    ? await resolveCatalogItem(supabase, 'relationship', relationshipId)
    : null;
  if (relationshipId && !relationship) {
    redirect('/app/prestamos/nuevo?error=' + encodeURIComponent(RELATIONSHIP_ERROR));
  }

  const raw = {
    person_name: contact ? contact.name.slice(0, 100) : formData.get('person_name'),
    relationship: contact
      ? (contact.relationship ?? undefined)
      : relationship?.label || formData.get('relationship') || undefined,
    person_email: contact ? (contact.email ?? undefined) : formData.get('person_email') || undefined,
    original_amount: Number(formData.get('original_amount')),
    currency: formData.get('currency'),
    delivery_date: formData.get('delivery_date'),
    delivery_method: mode?.behavior ?? formData.get('delivery_method'),
    delivery_mode_id: mode?.id,
    origin_account_id: formData.get('origin_account_id') || undefined,
    origin_card_id: formData.get('origin_card_id') || undefined,
    category_id: category?.id,
    funded_by_debt_id: debt?.id,
    agreed_payment_date: formData.get('agreed_payment_date') || undefined,
    notes: formData.get('notes') || undefined,
    reminders_enabled: formData.get('reminders_enabled') === 'on',
    existing_transaction_id: existingTxId || undefined,
    linked_amount: formData.get('linked_amount') ? Number(formData.get('linked_amount')) : undefined,
  };

  const parsed = familyLoanCreateSchema.safeParse(raw);

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect('/app/prestamos/nuevo?error=' + encodeURIComponent(message));
  }

  // Cuotas (con o sin intereses): solo una compra nueva con tarjeta de crédito («compra con tarjeta para el familiar»).
  // El préstamo sigue siendo por el total; el plan solo describe cómo cobra el banco.
  const installments = readInstallmentForm(formData, parsed.data.delivery_date);
  if (!installments.ok) redirect('/app/prestamos/nuevo?error=' + encodeURIComponent(installments.error));
  if (
    installments.plan &&
    (parsed.data.existing_transaction_id || parsed.data.delivery_method !== 'credit_purchase')
  ) {
    redirect(
      '/app/prestamos/nuevo?error=' +
        encodeURIComponent('Las cuotas solo aplican a una compra nueva con tarjeta de crédito.'),
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  let transactionId: string;
  let linkedAmount: number | null = null;
  // Movimiento creado por esta acción (flujo A): si algo falla después, se deshace para no dejar un cargo huérfano.
  let createdPurchaseId: string | null = null;
  let createdPlan = false;

  if (parsed.data.existing_transaction_id) {
    // Flujo B: vínculo retroactivo a un gasto ya registrado.
    const { data: existingTx } = await supabase
      .from('transactions')
      .select('id, amount, user_id')
      .eq('id', parsed.data.existing_transaction_id)
      .eq('user_id', user.id)
      .single();

    if (!existingTx) {
      redirect('/app/prestamos/nuevo?error=' + encodeURIComponent('No se encontró el gasto a vincular.'));
    }

    if (parsed.data.linked_amount && parsed.data.linked_amount > existingTx.amount) {
      redirect(
        '/app/prestamos/nuevo?error=' +
          encodeURIComponent('El monto vinculado no puede superar el monto del gasto original.'),
      );
    }

    transactionId = existingTx.id;
    linkedAmount = parsed.data.linked_amount ?? null;
  } else {
    // Flujo A: préstamo nuevo — se crea la transacción real detrás.
    const isCardDelivery = CARD_DELIVERY_METHODS.includes(parsed.data.delivery_method);
    const kind = parsed.data.delivery_method === 'credit_cash_advance' ? 'cc_cash_advance' : 'cc_charge';

    const { data: tx, error: txError } = await supabase
      .from('transactions')
      .insert({
        user_id: user.id,
        account_id: isCardDelivery ? null : parsed.data.origin_account_id,
        card_id: isCardDelivery ? parsed.data.origin_card_id : null,
        category_id: null, // sin categoría: no es gasto personal, no debe contar en presupuesto
        kind: isCardDelivery ? kind : 'transfer_out',
        amount: parsed.data.original_amount,
        currency: parsed.data.currency,
        transaction_date: parsed.data.delivery_date,
        merchant_name: parsed.data.person_name,
        description: `Préstamo familiar — ${parsed.data.person_name}`,
        capture_source: 'manual',
      })
      .select('id')
      .single();

    if (txError || !tx) {
      redirect(
        '/app/prestamos/nuevo?error=' + encodeURIComponent(txError?.message ?? 'No se pudo registrar el movimiento.'),
      );
    }

    transactionId = tx!.id;
    createdPurchaseId = tx!.id;

    if (installments.plan && parsed.data.origin_card_id) {
      const created = await createInstallmentPlan(supabase, {
        userId: user.id,
        cardId: parsed.data.origin_card_id,
        transactionId: tx!.id,
        description: `Préstamo familiar — ${parsed.data.person_name}`,
        total: parsed.data.original_amount,
        plan: installments.plan,
      });
      if (!created.ok) {
        await undoPurchase(supabase, tx!.id);
        redirect('/app/prestamos/nuevo?error=' + encodeURIComponent(created.error));
      }
      createdPlan = true;
    }
  }

  const linkedContactId =
    contact?.id ??
    (await saveNewContact(supabase, user.id, formData, {
      role: 'debtor',
      name: parsed.data.person_name,
      email: parsed.data.person_email,
      relationship: parsed.data.relationship,
    }));

  const { error: loanError } = await supabase.from('family_loans').insert({
    user_id: user.id,
    person_name: parsed.data.person_name,
    contact_id: linkedContactId,
    relationship: parsed.data.relationship ?? null,
    person_email: parsed.data.person_email || null,
    original_amount: parsed.data.original_amount,
    balance: parsed.data.original_amount,
    currency: parsed.data.currency,
    delivery_date: parsed.data.delivery_date,
    delivery_method: parsed.data.delivery_method,
    ...(mode ? { delivery_mode_id: mode.id } : {}),
    origin_account_id: parsed.data.origin_account_id ?? null,
    origin_card_id: parsed.data.origin_card_id ?? null,
    transaction_id: transactionId,
    linked_amount: linkedAmount,
    category_id: category?.id ?? null,
    funded_by_debt_id: debt?.id ?? null,
    category: category?.label ?? null, // copia del nombre: otras pantallas y el portal del deudor la leen
    agreed_payment_date: parsed.data.agreed_payment_date ?? null,
    notes: parsed.data.notes ?? null,
    reminders_enabled: parsed.data.reminders_enabled,
  });

  if (loanError) {
    if (createdPurchaseId) {
      if (createdPlan) await cancelPlansOfTransaction(supabase, createdPurchaseId);
      await undoPurchase(supabase, createdPurchaseId);
    }
    redirect('/app/prestamos/nuevo?error=' + encodeURIComponent(loanError.message));
  }

  revalidatePath('/app/prestamos');
  revalidatePath('/app/gastos');
  revalidatePath('/app/cuentas');
  revalidatePath('/app/tarjetas');
  revalidatePath('/app/calendario');
  revalidatePath('/app/presupuesto');
  revalidatePath('/app');
  redirect('/app/prestamos');
}

export async function editFamilyLoanAction(formData: FormData) {
  const loanId = formData.get('loan_id');
  if (typeof loanId !== 'string') return;

  const supabase = await createSupabaseServerClient();

  // Se acepta la categoría, el crédito y el contacto que el préstamo ya tenía aunque se hayan ocultado o pagado después.
  const { data: current } = await supabase
    .from('family_loans')
    .select('category_id, funded_by_debt_id, contact_id')
    .eq('id', loanId)
    .maybeSingle();

  // Si eligió un deudor del directorio, nombre, relación y correo salen del contacto (no de lo que llegue escrito);
  // sin contacto se guardan los datos escritos a mano y el préstamo queda sin vincular.
  const contactId = textOf(formData.get('contact_id'));
  const contact = contactId
    ? await resolveContact(supabase, contactId, 'debtor', current?.contact_id)
    : null;
  if (contactId && !contact) {
    redirect(`/app/prestamos/${loanId}/editar?error=` + encodeURIComponent(CONTACT_ERROR));
  }

  const categoryId = textOf(formData.get('category_id'));
  const category = categoryId
    ? await resolveCatalogItem(supabase, 'loan_category', categoryId, current?.category_id)
    : null;
  if (categoryId && !category) {
    redirect(`/app/prestamos/${loanId}/editar?error=` + encodeURIComponent(CATEGORY_ERROR));
  }

  const debtId = textOf(formData.get('funded_by_debt_id'));
  const debt = debtId ? await resolveDebt(supabase, debtId, current?.funded_by_debt_id) : null;
  if (debtId && !debt) {
    redirect(`/app/prestamos/${loanId}/editar?error=` + encodeURIComponent(DEBT_ERROR));
  }

  const parsed = familyLoanUpdateSchema.safeParse({
    person_name: contact ? contact.name.slice(0, 100) : formData.get('person_name'),
    relationship: contact
      ? (contact.relationship ?? undefined)
      : formData.get('relationship') || undefined,
    person_email: contact ? (contact.email ?? undefined) : formData.get('person_email') || undefined,
    category_id: category?.id,
    funded_by_debt_id: debt?.id,
    agreed_payment_date: formData.get('agreed_payment_date') || undefined,
    notes: formData.get('notes') || undefined,
    reminders_enabled: formData.get('reminders_enabled') === 'on',
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect(`/app/prestamos/${loanId}/editar?error=` + encodeURIComponent(message));
  }

  const { error } = await supabase
    .from('family_loans')
    .update({
      person_name: parsed.data.person_name,
      contact_id: contact?.id ?? null,
      relationship: parsed.data.relationship ?? null,
      person_email: parsed.data.person_email || null,
      // Un préstamo con categoría escrita antes de los catálogos (sin enlazar) la conserva si no se elige otra.
      ...(category || current?.category_id
        ? { category_id: category?.id ?? null, category: category?.label ?? null }
        : {}),
      funded_by_debt_id: debt?.id ?? null,
      agreed_payment_date: parsed.data.agreed_payment_date ?? null,
      notes: parsed.data.notes ?? null,
      reminders_enabled: parsed.data.reminders_enabled,
    })
    .eq('id', loanId);

  if (error) {
    redirect(`/app/prestamos/${loanId}/editar?error=` + encodeURIComponent(error.message));
  }

  revalidatePath('/app/prestamos');
  redirect(`/app/prestamos/${loanId}`);
}

export async function writeOffFamilyLoanAction(formData: FormData) {
  const loanId = formData.get('loan_id');
  if (typeof loanId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  await supabase.from('family_loans').update({ status: 'written_off' }).eq('id', loanId);

  revalidatePath('/app/prestamos');
  revalidatePath('/app');
}

export async function deleteFamilyLoanAction(formData: FormData) {
  const loanId = formData.get('loan_id');
  if (typeof loanId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  // La transacción real detrás del préstamo NO se borra — el dinero sí se
  // movió. Solo deja de trackearse como préstamo (vuelve a contar como
  // gasto normal vía el trigger de exclusión en family_loans).
  await supabase.from('family_loans').delete().eq('id', loanId);

  revalidatePath('/app/prestamos');
  revalidatePath('/app/gastos');
  revalidatePath('/app/presupuesto');
  revalidatePath('/app');
  redirect('/app/prestamos');
}

export async function createFamilyLoanPaymentAction(formData: FormData) {
  const loanId = formData.get('loan_id');
  if (typeof loanId !== 'string') return;

  const parsed = familyLoanPaymentCreateSchema.safeParse({
    amount: Number(formData.get('amount')),
    payment_method: formData.get('payment_method') || undefined,
    destination_account_id: formData.get('destination_account_id'),
    paid_at: formData.get('paid_at'),
    notes: formData.get('notes') || undefined,
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect(`/app/prestamos/${loanId}/abono?error=` + encodeURIComponent(message));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: loan } = await supabase
    .from('family_loans')
    .select('id, balance, currency, person_name')
    .eq('id', loanId)
    .single();

  if (!loan) {
    redirect('/app/prestamos?error=' + encodeURIComponent('Préstamo no encontrado.'));
  }

  if (parsed.data.amount > loan!.balance) {
    redirect(
      `/app/prestamos/${loanId}/abono?error=` +
        encodeURIComponent('El abono no puede superar el saldo pendiente del préstamo.'),
    );
  }

  const { data: tx, error: txError } = await supabase
    .from('transactions')
    .insert({
      user_id: user.id,
      account_id: parsed.data.destination_account_id,
      category_id: null,
      kind: 'income',
      amount: parsed.data.amount,
      currency: loan!.currency,
      transaction_date: parsed.data.paid_at,
      description: `Abono de préstamo — ${loan!.person_name}`,
      capture_source: 'manual',
    })
    .select('id')
    .single();

  if (txError || !tx) {
    redirect(
      `/app/prestamos/${loanId}/abono?error=` +
        encodeURIComponent(txError?.message ?? 'No se pudo registrar el abono.'),
    );
  }

  const resultingBalance = loan!.balance - parsed.data.amount;

  const { error: paymentError } = await supabase.from('family_loan_payments').insert({
    user_id: user.id,
    loan_id: loanId,
    amount: parsed.data.amount,
    payment_method: parsed.data.payment_method ?? null,
    destination_account_id: parsed.data.destination_account_id,
    transaction_id: tx!.id,
    resulting_balance: resultingBalance,
    notes: parsed.data.notes ?? null,
    paid_at: parsed.data.paid_at,
  });

  if (paymentError) {
    redirect(`/app/prestamos/${loanId}/abono?error=` + encodeURIComponent(paymentError.message));
  }

  await supabase
    .from('family_loans')
    .update({
      balance: resultingBalance,
      status: resultingBalance <= 0 ? 'paid' : 'active',
    })
    .eq('id', loanId);

  revalidatePath('/app/prestamos');
  revalidatePath('/app/cuentas');
  revalidatePath('/app');
  redirect(`/app/prestamos/${loanId}${resultingBalance <= 0 ? '?celebrate=1' : ''}`);
}

/** Vincula retroactivamente un gasto ya existente a un préstamo (nuevo o existente). */
export async function linkExpenseToLoanAction(formData: FormData) {
  const transactionId = formData.get('transaction_id');
  const loanId = formData.get('loan_id');
  const linkedAmountRaw = formData.get('linked_amount');

  if (typeof transactionId !== 'string' || typeof loanId !== 'string') return;

  const supabase = await createSupabaseServerClient();

  const { data: tx } = await supabase
    .from('transactions')
    .select('amount')
    .eq('id', transactionId)
    .single();

  if (!tx) return;

  const linkedAmount = linkedAmountRaw ? Number(linkedAmountRaw) : null;
  if (linkedAmount !== null && linkedAmount > tx.amount) {
    redirect(
      `/app/gastos/${transactionId}?error=` +
        encodeURIComponent('El monto vinculado no puede superar el monto del gasto.'),
    );
  }

  await supabase
    .from('family_loans')
    .update({ transaction_id: transactionId, linked_amount: linkedAmount })
    .eq('id', loanId);

  revalidatePath('/app/gastos');
  revalidatePath('/app/prestamos');
  revalidatePath('/app/presupuesto');
  revalidatePath(`/app/gastos/${transactionId}`);
}
