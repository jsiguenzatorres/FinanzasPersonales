'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { uuidSchema } from '@flowfinance/shared/schemas';
import { isIsoDate, todayIn } from '@flowfinance/shared/utils';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { parseBalance } from './reconcile';
import { compareStatement } from './statement';
import { loadStatement } from './statement-data';

const CHUNK = 100;

async function ownAccount(formData: FormData) {
  const id = uuidSchema.safeParse(formData.get('account_id'));
  if (!id.success) redirect('/app/cuentas');
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: account } = await supabase
    .from('accounts')
    .select('id, name, balance')
    .eq('id', id.data)
    .eq('user_id', user.id)
    .eq('is_archived', false)
    .maybeSingle();
  if (!account) redirect('/app/cuentas?error=' + encodeURIComponent('No se encontró la cuenta.'));
  return { supabase, user, account };
}

/**
 * Marca como conciliados los movimientos que la persona encontró en su estado de cuenta, solo si con ellos la cuenta
 * cuadra con el banco. No cambia saldos: un movimiento conciliado cuenta igual que uno confirmado.
 */
export async function reconcileStatementAction(formData: FormData): Promise<void> {
  const { supabase, user, account } = await ownAccount(formData);
  const from = String(formData.get('from') ?? '');
  const to = String(formData.get('to') ?? '');
  const page = `/app/cuentas/${account.id}/conciliar?desde=${from}&hasta=${to}`;
  const fail = (error: string): never => redirect(`${page}&error=${encodeURIComponent(error)}`);

  if (!isIsoDate(from) || !isIsoDate(to) || from > to || to > todayIn(null)) {
    redirect(`/app/cuentas/${account.id}/conciliar`);
  }
  const bank = parseBalance(formData.get('bank_balance'));
  if (bank === null) return fail('Escribe el saldo del banco con números, por ejemplo 430.50.');

  const { candidates, appBalance } = await loadStatement(supabase, account, from, to);
  const known = new Set(candidates.map((row) => row.id));
  const ticked = new Set(
    formData
      .getAll('tx')
      .map(String)
      .filter((id) => known.has(id)),
  );
  if (ticked.size === 0) return fail('Marca los movimientos que aparecen en tu estado de cuenta.');
  // Se vuelve a calcular aquí: los movimientos pudieron cambiar mientras se revisaban.
  if (compareStatement(appBalance, candidates, ticked, bank).difference !== 0) {
    return fail('Con los movimientos de ahora ya no cuadra. Revisa la diferencia otra vez.');
  }

  // La marca de esta vez, para poder deshacerla completa.
  const batch = new Date().toISOString();
  const ids = [...ticked];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { error } = await supabase
      .from('transactions')
      .update({ status: 'reconciled', posted_at: batch })
      .in('id', ids.slice(i, i + CHUNK))
      .eq('user_id', user.id)
      .eq('account_id', account.id)
      .eq('status', 'cleared');
    if (error) {
      console.error('[cuentas] no se concilió:', error.message);
      return fail('No se pudo guardar todo. Inténtalo de nuevo.');
    }
  }
  revalidatePath('/app/cuentas');
  redirect(
    `${page}&message=${encodeURIComponent(
      ids.length === 1 ? 'Conciliado 1 movimiento.' : `Conciliados ${ids.length} movimientos.`,
    )}`,
  );
}

/** Vuelve a dejar sin conciliar lo de una vez. */
export async function undoStatementAction(formData: FormData): Promise<void> {
  const { supabase, user, account } = await ownAccount(formData);
  const page = `/app/cuentas/${account.id}/conciliar`;
  const batch = String(formData.get('batch') ?? '');
  if (Number.isNaN(Date.parse(batch))) redirect(page);
  const { error } = await supabase
    .from('transactions')
    .update({ status: 'cleared', posted_at: null })
    .eq('user_id', user.id)
    .eq('account_id', account.id)
    .eq('status', 'reconciled')
    .eq('posted_at', batch);
  revalidatePath('/app/cuentas');
  redirect(
    error
      ? `${page}?error=${encodeURIComponent('No se pudo deshacer.')}`
      : `${page}?message=${encodeURIComponent('Conciliación deshecha.')}`,
  );
}
