'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { uuidSchema } from '@flowfinance/shared/schemas';
import { todayIn } from '@flowfinance/shared/utils';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ADJUSTMENT_REFERENCE, balanceDifference, correctionKind, parseBalance } from './reconcile';

const NOT_FOUND = 'No se encontró la cuenta.';

function refresh() {
  for (const path of [
    '/app',
    '/app/cuentas',
    '/app/gastos',
    '/app/presupuesto',
    '/app/patrimonio',
  ]) {
    revalidatePath(path);
  }
}

async function session() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  return { supabase, user };
}

/**
 * Deja el saldo de la cuenta igual al real registrando la diferencia como un movimiento: el saldo lo mueve la base con
 * ese movimiento, nunca se escribe a mano, así que siempre se puede explicar y deshacer.
 *
 * `adjustment_id` lo crea la pantalla y es el id del movimiento: enviar dos veces el mismo formulario no ajusta dos veces.
 */
export async function reconcileAccountAction(formData: FormData) {
  const accountId = uuidSchema.safeParse(formData.get('account_id'));
  if (!accountId.success) redirect('/app/cuentas?error=' + encodeURIComponent(NOT_FOUND));
  const page = `/app/cuentas/${accountId.data}/cuadrar`;
  const fail = (error: string): never => redirect(`${page}?error=${encodeURIComponent(error)}`);

  const real = parseBalance(formData.get('real_balance'));
  if (real === null) return fail('Escribe el saldo con números, por ejemplo 430.50.');
  const id = uuidSchema.safeParse(formData.get('adjustment_id'));
  if (!id.success) return fail('No se pudo guardar. Inténtalo de nuevo.');

  const { supabase, user } = await session();
  const { data: account } = await supabase
    .from('accounts')
    .select('id, name, currency, balance')
    .eq('id', accountId.data)
    .eq('user_id', user.id)
    .eq('is_archived', false)
    .maybeSingle();
  if (!account) redirect('/app/cuentas?error=' + encodeURIComponent(NOT_FOUND));

  // La diferencia que vio la persona era contra el saldo de ese momento.
  if (balanceDifference(account.balance, Number(formData.get('seen_balance'))) !== 0) {
    return fail('El saldo de la cuenta cambió mientras tanto. Revisa la diferencia otra vez.');
  }

  const difference = balanceDifference(real, account.balance);
  if (difference === 0) {
    redirect('/app/cuentas?message=' + encodeURIComponent(`${account.name} ya cuadra.`));
  }

  const kind = correctionKind(difference, formData.get('reason') === 'expense');
  const note = String(formData.get('note') ?? '')
    .trim()
    .slice(0, 200);
  const category = uuidSchema.safeParse(formData.get('category_id'));

  const { error } = await supabase.from('transactions').insert({
    id: id.data,
    user_id: user.id,
    account_id: account.id,
    kind,
    amount: Math.abs(difference),
    currency: account.currency,
    transaction_date: todayIn(null),
    capture_source: 'manual',
    ...(kind === 'expense'
      ? {
          description: note || 'Gasto que no había anotado',
          category_id: category.success ? category.data : null,
        }
      : {
          description: 'Ajuste de saldo',
          notes: note || null,
          reference: ADJUSTMENT_REFERENCE,
        }),
  });
  // 23505: ese mismo formulario ya se había guardado.
  if (error && error.code !== '23505') {
    console.error('[cuentas] no se guardó el ajuste:', error.message);
    return fail('No se pudo guardar. Inténtalo de nuevo.');
  }

  refresh();
  redirect('/app/cuentas?message=' + encodeURIComponent(`Listo: ${account.name} ya cuadra.`));
}

/** Quita un ajuste; la base devuelve el saldo a como estaba. Solo toca movimientos creados al cuadrar. */
export async function undoAdjustmentAction(formData: FormData) {
  const id = uuidSchema.safeParse(formData.get('adjustment_id'));
  const accountId = uuidSchema.safeParse(formData.get('account_id'));
  if (!id.success || !accountId.success) redirect('/app/cuentas');

  const { supabase, user } = await session();
  const { data, error } = await supabase
    .from('transactions')
    .update({ deleted_at: new Date().toISOString(), deleted_by: user.id })
    .eq('id', id.data)
    .eq('user_id', user.id)
    .eq('account_id', accountId.data)
    .eq('reference', ADJUSTMENT_REFERENCE)
    .is('deleted_at', null)
    .select('id');

  const page = `/app/cuentas/${accountId.data}/cuadrar`;
  if (error || data.length === 0) {
    redirect(`${page}?error=${encodeURIComponent('No se pudo deshacer el ajuste.')}`);
  }
  refresh();
  redirect(`${page}?message=${encodeURIComponent('Ajuste deshecho.')}`);
}
