'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import {
  loanPortfolioCreateSchema,
  loanPortfolioUpdateSchema,
} from '@flowfinance/shared/schemas';
import { computeAmortization } from '@flowfinance/shared/utils';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { contactErrorMessage, formText } from '@/lib/contacts/form';
import { resolveContact } from '@/lib/contacts/queries';
import { saveNewContact } from '@/lib/contacts/save-new';
import type { Json } from '@flowfinance/shared/types';
import { PLUS_ONLY, isPlusLocked } from '@/lib/plans/access';

export async function createLoanPortfolioAction(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  if (await isPlusLocked(supabase)) redirect('/app/mi-cartera?error=' + encodeURIComponent(PLUS_ONLY));

  // Si eligió un deudor del directorio, nombre, teléfono y correo salen del contacto (no de lo que llegue escrito).
  const contactId = formText(formData.get('contact_id'));
  const contact = contactId ? await resolveContact(supabase, contactId, 'debtor') : null;
  if (contactId && !contact) {
    redirect('/app/mi-cartera/nuevo?error=' + encodeURIComponent(contactErrorMessage('debtor')));
  }

  const raw = {
    borrower_name: contact ? contact.name.slice(0, 150) : formData.get('borrower_name'),
    borrower_phone: contact ? (contact.phone ?? undefined) : formData.get('borrower_phone') || undefined,
    borrower_email: contact ? (contact.email ?? undefined) : formData.get('borrower_email') || undefined,
    principal: Number(formData.get('principal')),
    currency: formData.get('currency'),
    interest_rate_monthly: Number(formData.get('interest_rate_monthly')),
    interest_type: formData.get('interest_type'),
    late_fee_rate: formData.get('late_fee_rate') ? Number(formData.get('late_fee_rate')) : undefined,
    term_months: Number(formData.get('term_months')),
    start_date: formData.get('start_date'),
    payment_day: Number(formData.get('payment_day')),
    account_id: formData.get('account_id') || undefined,
    notes: formData.get('notes') || undefined,
    reminders_enabled: formData.get('reminders_enabled') === 'on',
  };

  const parsed = loanPortfolioCreateSchema.safeParse(raw);

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect('/app/mi-cartera/nuevo?error=' + encodeURIComponent(message));
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const amortization = computeAmortization({
    principal: parsed.data.principal,
    interest_rate_monthly: parsed.data.interest_rate_monthly,
    term_months: parsed.data.term_months,
    interest_type: parsed.data.interest_type,
    start_date: parsed.data.start_date,
    payment_day: parsed.data.payment_day,
  });

  const linkedContactId =
    contact?.id ??
    (await saveNewContact(supabase, user.id, formData, {
      role: 'debtor',
      name: parsed.data.borrower_name,
      email: parsed.data.borrower_email,
      phone: parsed.data.borrower_phone,
      relationship: formText(formData.get('relationship')),
    }));

  const { error } = await supabase.from('loan_portfolio').insert({
    user_id: user.id,
    account_id: parsed.data.account_id ?? null,
    borrower_name: parsed.data.borrower_name,
    contact_id: linkedContactId,
    borrower_phone: parsed.data.borrower_phone ?? null,
    borrower_email: parsed.data.borrower_email || null,
    principal: parsed.data.principal,
    currency: parsed.data.currency,
    interest_rate_monthly: parsed.data.interest_rate_monthly,
    interest_type: parsed.data.interest_type,
    late_fee_rate: parsed.data.late_fee_rate ?? 0,
    term_months: parsed.data.term_months,
    start_date: parsed.data.start_date,
    payment_day: parsed.data.payment_day,
    monthly_payment: amortization.monthly_payment,
    total_to_collect: amortization.total_to_collect,
    total_interest: amortization.total_interest,
    irr: amortization.irr,
    amortization: amortization.schedule as unknown as Json,
    balance_pending: parsed.data.principal,
    notes: parsed.data.notes ?? null,
    reminders_enabled: parsed.data.reminders_enabled,
  });

  if (error) {
    redirect('/app/mi-cartera/nuevo?error=' + encodeURIComponent(error.message));
  }

  revalidatePath('/app/mi-cartera');
  revalidatePath('/app/patrimonio');
  revalidatePath('/app');
  redirect('/app/mi-cartera');
}

/** Solo edita metadata — no recalcula la tabla de amortización (eso es reestructurar, fuera de v1). */
export async function editLoanPortfolioAction(formData: FormData) {
  const loanId = formData.get('loan_id');
  if (typeof loanId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  if (await isPlusLocked(supabase)) redirect(`/app/mi-cartera/${loanId}?error=` + encodeURIComponent(PLUS_ONLY));

  // Si eligió un deudor del directorio, nombre, teléfono y correo salen del contacto (no de lo que llegue escrito);
  // sin contacto se guardan los datos escritos a mano y el préstamo queda sin vincular. Se acepta el contacto que
  // el préstamo ya tenía aunque se haya archivado después.
  const contactId = formText(formData.get('contact_id'));
  let contact: Awaited<ReturnType<typeof resolveContact>> = null;
  if (contactId) {
    const { data: current } = await supabase
      .from('loan_portfolio')
      .select('contact_id')
      .eq('id', loanId)
      .maybeSingle();
    contact = await resolveContact(supabase, contactId, 'debtor', current?.contact_id);
    if (!contact) {
      redirect(
        `/app/mi-cartera/${loanId}/editar?error=` + encodeURIComponent(contactErrorMessage('debtor')),
      );
    }
  }

  const raw = {
    borrower_name: contact ? contact.name.slice(0, 150) : formData.get('borrower_name'),
    borrower_phone: contact
      ? (contact.phone ?? undefined)
      : formData.get('borrower_phone') || undefined,
    borrower_email: contact
      ? (contact.email ?? undefined)
      : formData.get('borrower_email') || undefined,
    notes: formData.get('notes') || undefined,
    status: formData.get('status') || undefined,
    reminders_enabled: formData.get('reminders_enabled') === 'on',
  };

  const parsed = loanPortfolioUpdateSchema.safeParse(raw);

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect(`/app/mi-cartera/${loanId}/editar?error=` + encodeURIComponent(message));
  }

  const { error } = await supabase
    .from('loan_portfolio')
    .update({
      borrower_name: parsed.data.borrower_name,
      contact_id: contact?.id ?? null,
      borrower_phone: parsed.data.borrower_phone ?? null,
      borrower_email: parsed.data.borrower_email || null,
      notes: parsed.data.notes ?? null,
      reminders_enabled: parsed.data.reminders_enabled,
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
    })
    .eq('id', loanId);

  if (error) {
    redirect(`/app/mi-cartera/${loanId}/editar?error=` + encodeURIComponent(error.message));
  }

  revalidatePath('/app/mi-cartera');
  revalidatePath('/app/patrimonio');
  revalidatePath('/app');
  redirect(`/app/mi-cartera/${loanId}`);
}

/** Dejar de escribirle al deudor se puede siempre, también sin Plus. */
export async function stopLoanRemindersAction(formData: FormData) {
  const loanId = formData.get('loan_id');
  if (typeof loanId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('loan_portfolio').update({ reminders_enabled: false }).eq('id', loanId);
  if (error) {
    redirect(`/app/mi-cartera/${loanId}?error=` + encodeURIComponent('No se pudieron apagar los recordatorios.'));
  }

  revalidatePath(`/app/mi-cartera/${loanId}`);
  redirect(`/app/mi-cartera/${loanId}?message=` + encodeURIComponent('Recordatorios apagados.'));
}

export async function deleteLoanPortfolioAction(formData: FormData) {
  const loanId = formData.get('loan_id');
  if (typeof loanId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  await supabase.from('loan_portfolio').update({ deleted_at: new Date().toISOString() }).eq('id', loanId);

  revalidatePath('/app/mi-cartera');
  revalidatePath('/app/patrimonio');
  revalidatePath('/app');
  redirect('/app/mi-cartera');
}
