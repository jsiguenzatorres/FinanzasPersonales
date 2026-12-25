'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { isoDateSchema, moneyAmountSchema, uuidSchema } from '@flowfinance/shared/schemas';
import { todayIn } from '@flowfinance/shared/utils';
import { resolveCatalogItem } from '@/lib/catalogs/queries';
import { expenseMovementForCard } from '@/lib/credit-cards/movement';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { balanceChange, directionOf } from './balance';
import { MAX_ROWS, type Direction } from './movements';

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

const targetSchema = z.object({ type: z.enum(['account', 'card']), id: uuidSchema });

const importSchema = z.object({
  target: targetSchema,
  /** El saldo que muestra la app ya incluye estos movimientos: se guardan sin moverlo. */
  keepBalance: z.boolean(),
  incomeTypeId: uuidSchema.nullable(),
  rows: z
    .array(
      z.object({
        date: isoDateSchema,
        amount: moneyAmountSchema.refine((value) => value > 0),
        direction: z.enum(['out', 'in']),
        description: z.string().trim().min(1).max(200),
        categoryId: uuidSchema.nullable(),
      }),
    )
    .min(1, 'Elige al menos un movimiento.')
    .max(MAX_ROWS, `Importa ${MAX_ROWS} movimientos o menos a la vez.`),
});

export type ImportInput = z.infer<typeof importSchema>;
export type ImportResult =
  { ok: true; reference: string; count: number } | { ok: false; error: string };

const NO_SESSION = 'Tu sesión terminó. Vuelve a iniciar sesión.';
const PAGE = 1000;

async function currentUserId(supabase: Supabase): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

function refresh() {
  for (const path of ['/app', '/app/gastos', '/app/ingresos', '/app/cuentas', '/app/tarjetas']) {
    revalidatePath(path);
  }
}

/** Lo ya registrado en esa cuenta o tarjeta entre dos fechas, para señalar los repetidos. `null` si no se pudo leer. */
export async function loadExistingAction(
  target: { type: 'account' | 'card'; id: string },
  from: string,
  to: string,
): Promise<{ date: string; amount: number; direction: Direction }[] | null> {
  const input = z
    .object({ target: targetSchema, from: isoDateSchema, to: isoDateSchema })
    .safeParse({ target, from, to });
  if (!input.success) return null;

  const supabase = await createSupabaseServerClient();
  const userId = await currentUserId(supabase);
  if (!userId) return null;

  const found: { date: string; amount: number; direction: Direction }[] = [];
  for (let page = 0; ; page += 1) {
    const { data, error } = await supabase
      .from('transactions')
      .select('transaction_date, amount, kind')
      .eq('user_id', userId)
      .eq(target.type === 'account' ? 'account_id' : 'card_id', target.id)
      .is('deleted_at', null)
      .gte('transaction_date', from)
      .lte('transaction_date', to)
      .order('id')
      .range(page * PAGE, (page + 1) * PAGE - 1);
    if (error) return null;
    for (const row of data) {
      found.push({
        date: row.transaction_date,
        amount: Number(row.amount),
        direction: directionOf(row.kind, target.type),
      });
    }
    if (data.length < PAGE) return found;
  }
}

export async function importMovementsAction(input: ImportInput): Promise<ImportResult> {
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // Los mensajes de un renglón suelto no dicen cuál es; los de la lista sí se entienden solos.
    const message = issue && issue.path.length === 1 ? issue.message : null;
    return { ok: false, error: message ?? 'Hay datos inválidos en el archivo.' };
  }
  const { target, keepBalance, incomeTypeId, rows } = parsed.data;
  const today = todayIn(null);
  if (rows.some((row) => row.date > today)) {
    return { ok: false, error: 'Hay movimientos con fecha futura.' };
  }

  const supabase = await createSupabaseServerClient();
  const userId = await currentUserId(supabase);
  if (!userId) return { ok: false, error: NO_SESSION };

  const destination = await resolveTarget(supabase, userId, target);
  if (!destination.ok) return destination;
  const { accountId, cardId, outKind, currency } = destination;

  const hasIncome = rows.some((row) => row.direction === 'in');
  if (hasIncome && outKind === 'cc_charge') {
    return { ok: false, error: 'Los pagos a una tarjeta se registran desde Tarjetas.' };
  }
  const incomeType =
    hasIncome && incomeTypeId
      ? await resolveCatalogItem(supabase, 'income_type', incomeTypeId)
      : null;
  if (hasIncome && !incomeType) return { ok: false, error: 'Elige el tipo de los ingresos.' };

  const reference = `csv:${keepBalance ? 'saldo' : 'mueve'}:${randomUUID()}`;
  const transactions = rows.map((row) => ({
    id: randomUUID(),
    user_id: userId,
    account_id: accountId,
    // Un ingreso entra a la cuenta, no a la tarjeta de débito.
    card_id: row.direction === 'out' ? cardId : null,
    category_id: row.direction === 'out' ? row.categoryId : null,
    kind: row.direction === 'out' ? outKind : ('income' as const),
    amount: row.amount,
    currency,
    transaction_date: row.date,
    merchant_name: row.direction === 'out' ? row.description : null,
    description: row.direction === 'in' ? row.description : null,
    capture_source: 'csv_import' as const,
    reference,
  }));

  // Una sola instrucción: o entran todos o no entra ninguno.
  const { error } = await supabase.from('transactions').insert(transactions);
  if (error) {
    console.error('[importar] movimientos:', error.message);
    return { ok: false, error: 'No se pudieron guardar los movimientos. No se importó nada.' };
  }

  const incomes = transactions.filter((tx) => tx.kind === 'income');
  if (incomes.length > 0) {
    const { error: incomeError } = await supabase.from('income_entries').insert(
      incomes.map((tx) => ({
        user_id: userId,
        account_id: accountId,
        transaction_id: tx.id,
        type: incomeType!.behavior as 'other',
        income_type_id: incomeType!.id,
        source_name: tx.description!,
        gross_amount: tx.amount,
        net_amount: tx.amount,
        currency,
        income_date: tx.transaction_date,
        is_collected: true,
      })),
    );
    if (incomeError) {
      console.error('[importar] ingresos:', incomeError.message);
      return cancelled(await removeRows(supabase, userId, reference));
    }
  }

  if (keepBalance && !(await shiftBalances(supabase, transactions, -1))) {
    return cancelled(await removeRows(supabase, userId, reference));
  }

  refresh();
  return { ok: true, reference, count: rows.length };
}

function cancelled(removed: boolean): ImportResult {
  refresh();
  return {
    ok: false,
    error: removed
      ? 'No se pudo completar la importación. No se importó nada; inténtalo de nuevo.'
      : 'La importación quedó a medias. Deshazla en «Importaciones recientes» y revisa el saldo.',
  };
}

type Destination =
  | {
      ok: true;
      accountId: string | null;
      cardId: string | null;
      outKind: 'expense' | 'cc_charge';
      currency: string;
    }
  | { ok: false; error: string };

async function resolveTarget(
  supabase: Supabase,
  userId: string,
  target: z.infer<typeof targetSchema>,
): Promise<Destination> {
  if (target.type === 'account') {
    const { data } = await supabase
      .from('accounts')
      .select('id, currency')
      .eq('id', target.id)
      .eq('user_id', userId)
      .maybeSingle();
    if (!data) return { ok: false, error: 'La cuenta no existe o no es tuya.' };
    return {
      ok: true,
      accountId: data.id,
      cardId: null,
      outKind: 'expense',
      currency: data.currency,
    };
  }
  const { data } = await supabase
    .from('credit_cards')
    .select('id, currency, card_type, debit_account_id')
    .eq('id', target.id)
    .eq('user_id', userId)
    .maybeSingle();
  const movement = expenseMovementForCard(
    data
      ? {
          card_type: data.card_type === 'debit' ? 'debit' : 'credit',
          debit_account_id: data.debit_account_id,
        }
      : null,
  );
  if (!movement.ok) return movement;
  return {
    ok: true,
    accountId: movement.account_id,
    cardId: data!.id,
    outKind: movement.kind,
    currency: data!.currency,
  };
}

interface SavedRow {
  account_id: string | null;
  card_id: string | null;
  kind: string;
  amount: number;
}

/**
 * Suma (`1`) o quita (`-1`) a los saldos lo que los movimientos les hicieron. Se ajusta también el saldo inicial, para
 * que siga cumpliéndose «saldo = inicial + movimientos». Cada escritura exige que el saldo no haya cambiado mientras
 * tanto; si cambió, se vuelve a leer.
 */
async function shiftBalances(
  supabase: Supabase,
  rows: readonly SavedRow[],
  sign: 1 | -1,
): Promise<boolean> {
  const { accounts, cards } = balanceChange(rows);
  const cents = (value: number) => Math.round(value * 100) / 100;

  for (const [id, change] of accounts) {
    const done = await retry(async () => {
      const { data } = await supabase
        .from('accounts')
        .select('balance, initial_balance, version')
        .eq('id', id)
        .maybeSingle();
      if (!data) return false;
      const { data: saved } = await supabase
        .from('accounts')
        .update({
          balance: cents(data.balance + sign * change),
          initial_balance: cents(data.initial_balance + sign * change),
          version: data.version + 1,
        })
        .eq('id', id)
        .eq('version', data.version)
        .select('id');
      return saved?.length === 1;
    });
    if (!done) return false;
  }

  for (const [id, change] of cards) {
    const done = await retry(async () => {
      const { data } = await supabase
        .from('credit_cards')
        .select('opening_balance')
        .eq('id', id)
        .maybeSingle();
      if (!data) return false;
      // La base mueve el saldo actual lo mismo que el inicial (trg_credit_cards_sync_opening).
      const { data: saved } = await supabase
        .from('credit_cards')
        .update({ opening_balance: cents(data.opening_balance + sign * change) })
        .eq('id', id)
        .eq('opening_balance', data.opening_balance)
        .select('id');
      return saved?.length === 1;
    });
    if (!done) return false;
  }
  return true;
}

async function retry(attempt: () => Promise<boolean>): Promise<boolean> {
  for (let i = 0; i < 3; i += 1) if (await attempt()) return true;
  return false;
}

/** Elimina los movimientos de una importación; la base devuelve los saldos a como estaban. */
async function removeRows(supabase: Supabase, userId: string, reference: string): Promise<boolean> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('transactions')
    .select('id')
    .eq('user_id', userId)
    .eq('reference', reference)
    .is('deleted_at', null);
  if (error) return false;
  const ids = data.map((row) => row.id);

  // En tandas: los ids viajan en la dirección de la petición.
  for (let i = 0; i < ids.length; i += 100) {
    const { error: incomeError } = await supabase
      .from('income_entries')
      .update({ deleted_at: now })
      .in('transaction_id', ids.slice(i, i + 100));
    if (incomeError) return false;
  }
  const { error: removeError } = await supabase
    .from('transactions')
    .update({ deleted_at: now })
    .eq('user_id', userId)
    .eq('reference', reference)
    .is('deleted_at', null);
  return !removeError;
}

export async function undoImportAction(
  reference: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const match = /^csv:(saldo|mueve):[0-9a-f-]{36}$/.exec(reference);
  if (!match) return { ok: false, error: 'Esa importación no existe.' };

  const supabase = await createSupabaseServerClient();
  const userId = await currentUserId(supabase);
  if (!userId) return { ok: false, error: NO_SESSION };

  const { data: rows, error } = await supabase
    .from('transactions')
    .select('id, account_id, card_id, kind, amount')
    .eq('user_id', userId)
    .eq('reference', reference)
    .is('deleted_at', null);
  if (error) return { ok: false, error: 'No se pudo leer la importación. Inténtalo de nuevo.' };
  if (rows.length === 0) return { ok: false, error: 'Esa importación ya se deshizo.' };

  for (let i = 0; i < rows.length; i += 100) {
    const { data: plans, error: plansError } = await supabase
      .from('cc_installment_plans')
      .select('id')
      .in(
        'transaction_id',
        rows.slice(i, i + 100).map((row) => row.id),
      )
      .neq('status', 'cancelled')
      .limit(1);
    if (plansError) return { ok: false, error: 'No se pudo revisar la importación.' };
    if (plans.length > 0) {
      return {
        ok: false,
        error: 'Una de estas compras está en cuotas. Elimínala primero desde Gastos.',
      };
    }
  }

  if (!(await removeRows(supabase, userId, reference))) {
    return { ok: false, error: 'No se pudo deshacer. Inténtalo de nuevo.' };
  }
  const restored = match[1] === 'mueve' || (await shiftBalances(supabase, rows, 1));
  refresh();
  return restored
    ? { ok: true }
    : { ok: false, error: 'Los movimientos se quitaron, pero revisa el saldo de la cuenta.' };
}
