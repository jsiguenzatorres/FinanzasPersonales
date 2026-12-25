import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { DateRange } from '@flowfinance/shared/utils';
import { withCategoryNames } from '@/lib/categories/names';
import { readAllPages } from '@/lib/read-all-pages';
import {
  EXPENSE_KINDS,
  LENDING_KINDS,
  buildPanelData,
  type IncomeRow,
  type PanelData,
  type RepaymentRow,
  type TransactionRow,
} from './facts';

type Client = SupabaseClient<Database>;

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
  const [
    transactions,
    incomes,
    categories,
    incomeTypes,
    accounts,
    cards,
    spaces,
    loanLinks,
    plans,
    repayments,
  ] = await Promise.all([
    readAllPages<TransactionRow>((from, to) =>
      supabase
        .from('transactions')
        .select(
          'id, kind, amount, currency, fx_rate, transaction_date, category_id, account_id, card_id, collab_space_id, merchant_name, description, money_class_override',
        )
        .eq('user_id', userId)
        .in('kind', [...EXPENSE_KINDS, ...LENDING_KINDS])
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
      .select('id, person_name, transaction_id, linked_amount')
      .eq('user_id', userId)
      .not('transaction_id', 'is', null)
      .then(required),
    supabase
      .from('cc_installment_plans')
      .select('transaction_id, installments_count, interest_rate_annual')
      .eq('user_id', userId)
      .neq('status', 'cancelled')
      .not('transaction_id', 'is', null)
      .then(required),
    readAllPages<RepaymentRow>((from, to) =>
      supabase
        .from('family_loan_payments')
        .select(
          'id, loan_id, amount, paid_at, destination_account_id, family_loans!inner(person_name, currency)',
        )
        .eq('user_id', userId)
        .gte('paid_at', range.from)
        .lte('paid_at', range.to)
        .order('paid_at')
        .order('id')
        .range(from, to),
    ),
  ]);

  const lookups = {
    currency,
    categories: await withCategoryNames(supabase, categories),
    incomeTypes,
    accounts,
    cards,
    spaces,
    loanLinks,
    plans,
  };
  return buildPanelData(transactions, incomes, lookups, repayments);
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
