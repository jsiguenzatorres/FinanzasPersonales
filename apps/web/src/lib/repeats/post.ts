import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { REPEAT_KINDS, occurrenceRows, scheduleOf, type RepeatRow } from './build';
import { nextAfter, occurrences } from './schedule';

type Client = SupabaseClient<Database>;
const DUPLICATE = '23505';
const BROKEN_REFERENCE = '23503';

/** De qué cuenta o tarjeta sale cada uno y si todavía se puede usar. */
export async function findBlocked(
  supabase: Client,
  rows: readonly Pick<RepeatRow, 'id' | 'kind' | 'account_id' | 'card_id'>[],
): Promise<Map<string, string>> {
  const blocked = new Map<string, string>();
  if (rows.length === 0) return blocked;
  const [accounts, cards] = await Promise.all([
    supabase.from('accounts').select('id').eq('is_archived', false),
    supabase.from('credit_cards').select('id').eq('status', 'active'),
  ]);
  if (accounts.error || cards.error) throw new Error('No se pudieron leer las cuentas.');
  const open = new Set([...accounts.data, ...cards.data].map(({ id }) => id));
  for (const row of rows) {
    if (row.kind === 'cc_charge') {
      if (!row.card_id || !open.has(row.card_id))
        blocked.set(row.id, 'La tarjeta ya no está activa.');
    } else if (!row.account_id || !open.has(row.account_id)) {
      blocked.set(row.id, 'La cuenta está archivada.');
    } else if (row.card_id && !open.has(row.card_id)) {
      blocked.set(row.id, 'La tarjeta ya no está activa.');
    }
  }
  return blocked;
}

/** Anota una vez. Si ya estaba anotada también es `true`: el id de cada fecha es único. */
export async function postOccurrence(
  supabase: Client,
  row: RepeatRow,
  due: string,
  date = due,
): Promise<boolean> {
  const { transaction, income } = occurrenceRows(row, due, date);
  const { error } = await supabase.from('transactions').insert(transaction);
  if (error && error.code !== DUPLICATE) {
    console.error('[fijos] no se anotó el movimiento:', error.message);
    return false;
  }
  if (!income) return true;

  let { error: incomeError } = await supabase.from('income_entries').insert(income);
  // El tipo de ingreso se pudo haber borrado del catálogo después.
  if (incomeError?.code === BROKEN_REFERENCE && income.income_type_id) {
    ({ error: incomeError } = await supabase
      .from('income_entries')
      .insert({ ...income, income_type_id: null }));
  }
  if (!incomeError || incomeError.code === DUPLICATE) return true;
  console.error('[fijos] no se anotó el ingreso:', incomeError.message);
  // Sin su ingreso, el movimiento cambiaría el saldo sin explicación. Se borra de verdad para poder reintentarlo.
  if (!error) await supabase.from('transactions').delete().eq('id', transaction.id!);
  return false;
}

/** Pasa a la vez siguiente, si nadie la movió mientras tanto. Después de la última, queda en pausa. */
export async function moveNext(supabase: Client, row: RepeatRow, next: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('recurrings')
    .update({
      next_run_date: next,
      ...(row.end_date && next > row.end_date ? { is_active: false } : {}),
    })
    .eq('id', row.id)
    .eq('next_run_date', row.next_run_date)
    .select('id');
  return !error && data.length > 0;
}

/**
 * Anota los movimientos fijos automáticos que ya vencieron, cada uno con su fecha. Se llama al abrir las pantallas que
 * muestran saldos, igual que `postDueInterest`: no hace falta un proceso programado y lo atrasado se pone al día solo.
 * Nunca rompe la pantalla: si algo falla, se reintenta la próxima vez.
 */
export async function postDueRepeats(supabase: Client, today: string): Promise<void> {
  try {
    const { data, error } = await supabase
      .from('recurrings')
      .select('*')
      .eq('is_active', true)
      .eq('auto_create', true)
      .in('kind', REPEAT_KINDS)
      .lte('next_run_date', today)
      .order('next_run_date')
      .limit(50);
    if (error) throw error;
    if (data.length === 0) return;
    const blocked = await findBlocked(supabase, data);

    await Promise.all(
      data
        .filter((row) => !blocked.has(row.id))
        .map(async (row) => {
          const schedule = scheduleOf(row);
          let next = row.next_run_date;
          for (const date of occurrences(next, schedule, today, row.end_date)) {
            if (!(await postOccurrence(supabase, row, date))) break;
            next = nextAfter(date, schedule);
          }
          if (next !== row.next_run_date) await moveNext(supabase, row, next);
        }),
    );
  } catch (error) {
    console.error('[fijos] no se pudieron anotar los vencidos:', error);
  }
}
