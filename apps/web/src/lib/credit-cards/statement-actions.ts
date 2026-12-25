'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { cardStatementSchema } from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { postDueInterest } from '@/lib/installments/interest';
import { todayIso } from '@/lib/installments/queries';
import { savedMessage, type SavedStatement } from './statement-message';

const pageOf = (cardId: string, params: Record<string, string>) =>
  `/app/tarjetas/${encodeURIComponent(cardId)}/estado?${new URLSearchParams(params)}`;

function refresh() {
  for (const path of ['/app', '/app/tarjetas', '/app/gastos', '/app/deudas/compromisos']) {
    revalidatePath(path);
  }
}

export async function saveCardStatementAction(formData: FormData) {
  const cardId = String(formData.get('card_id') ?? '');
  const amount = (name: string) => {
    const raw = formData.get(name);
    return typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : 0;
  };
  const parsed = cardStatementSchema.safeParse({
    card_id: cardId,
    cut_date: formData.get('cut_date'),
    due_date: formData.get('due_date'),
    payment_no_interest: amount('payment_no_interest'),
    minimum_payment: amount('minimum_payment'),
    interest: amount('interest'),
    fees: amount('fees'),
  });
  if (!parsed.success) {
    redirect(pageOf(cardId, { error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }));
  }
  const input = parsed.data;

  const supabase = await createSupabaseServerClient();
  // Primero el interés de las compras a cuotas: así la base sabe cuánto del que cobró el banco ya está registrado.
  await postDueInterest(supabase, todayIso());

  const { data, error } = await supabase.rpc('save_card_statement', {
    p_card_id: input.card_id,
    p_cut_date: input.cut_date,
    p_due_date: input.due_date,
    p_payment_no_interest: input.payment_no_interest,
    p_minimum_payment: input.minimum_payment,
    p_interest: input.interest,
    p_fees: input.fees,
  });
  if (error) {
    // Los avisos de la función ya están escritos para el usuario; cualquier otro error, no.
    const own = error.code === '23514' || error.code === '23503';
    redirect(
      pageOf(cardId, {
        corte: input.cut_date,
        error: own ? error.message : 'No se pudo guardar el estado de cuenta. Intenta de nuevo.',
      }),
    );
  }

  refresh();
  redirect(
    pageOf(cardId, {
      corte: input.cut_date,
      message: savedMessage(data as unknown as SavedStatement, input.interest),
    }),
  );
}

export async function deleteCardStatementAction(formData: FormData) {
  const cardId = String(formData.get('card_id') ?? '');
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('delete_card_statement', {
    p_statement_id: String(formData.get('statement_id') ?? ''),
  });
  refresh();
  redirect(
    pageOf(
      cardId,
      error
        ? { error: 'No se pudo quitar el estado de cuenta.' }
        : { message: 'Estado de cuenta quitado, con los cobros que había agregado.' },
    ),
  );
}
