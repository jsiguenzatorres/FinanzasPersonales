import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { DateRange } from '@flowfinance/shared/utils';
import { withCategoryNames } from '@/lib/categories/names';
import {
  EXPENSE_KINDS,
  buildPanelData,
  type IncomeRow,
  type PanelData,
  type TransactionRow,
} from './facts';

type Client = SupabaseClient<Database>;

/** La API devuelve 1,000 filas como máximo por consulta: sin paginar, los totales saldrían cortos y sin avisar. */
const PAGE_SIZE = 1000;

/** Lee todas las páginas. Un error se lanza: mejor decir que no cargó que mostrar un total incompleto. */
export async function readAllPages<T>(
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await read(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw new Error('No se pudieron leer los movimientos del panel.');
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) return rows;
  }
}

/** Una tabla de apoyo (nombres, préstamos). Mismo criterio: si falla, el panel no inventa. */
function required<T>(result: { data: T[] | null; error: unknown }): T[] {
  if (result.error) throw new Error('No se pudieron leer los datos del panel.');
  return result.data ?? [];
}

/** Gastos e ingresos cobrados del usuario entre dos fechas (ambas incluidas), listos para el panel. */
export async function loadPanelData(
  supabase: Client,
  userId: string,
  currency: string,
  range: DateRange,
): Promise<PanelData> {
  const [transactions, incomes, categories, incomeTypes, accounts, cards, spaces, loanLinks] =
    await Promise.all([
      readAllPages<TransactionRow>((from, to) =>
        supabase
          .from('transactions')
          .select(
            'id, kind, amount, currency, fx_rate, transaction_date, category_id, account_id, card_id, collab_space_id, merchant_name, description, money_class_override',
          )
          .eq('user_id', userId)
          .in('kind', [...EXPENSE_KINDS])
          .neq('status', 'void')
          .is('deleted_at', null)
          .gte('transaction_date', range.from)
          .lte('transaction_date', range.to)
          .order('transaction_date')
          .order('id')
          .range(from, to),
      ),
      readAllPages<IncomeRow>((from, to) =>
        supabase
          .from('income_entries')
          .select(
            'id, net_amount, currency, fx_rate, income_date, account_id, income_type_id, source_name',
          )
          .eq('user_id', userId)
          .eq('is_collected', true)
          .is('deleted_at', null)
          .gte('income_date', range.from)
          .lte('income_date', range.to)
          .order('income_date')
          .order('id')
          .range(from, to),
      ),
      supabase.from('categories').select('id, name, parent_id, money_class').then(required),
      supabase.from('catalog_items').select('id, label').eq('kind', 'income_type').then(required),
      supabase.from('accounts').select('id, name').eq('user_id', userId).then(required),
      supabase.from('credit_cards').select('id, card_name').eq('user_id', userId).then(required),
      supabase.from('collab_spaces').select('id, name').then(required),
      supabase
        .from('family_loans')
        .select('transaction_id, linked_amount')
        .eq('user_id', userId)
        .not('transaction_id', 'is', null)
        .then(required),
    ]);

  return buildPanelData(transactions, incomes, {
    currency,
    categories: await withCategoryNames(supabase, categories),
    incomeTypes,
    accounts,
    cards,
    spaces,
    loanLinks,
  });
}

/** La fecha de hoy donde vive el usuario: en El Salvador, a las 6 p. m. en UTC ya es mañana. */
export function todayIn(timezone: string | null | undefined, now = new Date()): string {
  const format = (timeZone: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  try {
    return format(timezone || 'America/El_Salvador');
  } catch {
    return format('America/El_Salvador');
  }
}
