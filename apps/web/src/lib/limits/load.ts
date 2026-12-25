import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { periodOf } from '@flowfinance/shared/utils';
import { accountSelectLabel } from '@/lib/accounts/account-code';
import { EXPENSE_KINDS } from '@/lib/dashboard/panel/facts';
import { readAllPages } from '@/lib/read-all-pages';
import { limitUsage, type LimitMovement, type LimitUsage, type SpendingLimit } from './limits';

type Client = SupabaseClient<Database>;

/** Una tarjeta o cuenta a la que se le puede poner límite. `value` es lo que envía el formulario. */
export interface LimitSource {
  value: string;
  label: string;
  currency: string;
}

const SPENDING_ACCOUNTS = ['checking', 'savings', 'cash', 'digital_wallet'] as const;

/** Los límites del usuario con lo gastado en el mes de `today`. */
export async function loadLimits(
  supabase: Client,
  userId: string,
  today: string,
): Promise<LimitUsage[]> {
  const { data, error } = await supabase
    .from('spending_limits')
    .select(
      'id, amount, alert_pct, card_id, account_id, credit_cards(card_name, currency), accounts(name, currency)',
    )
    .eq('user_id', userId)
    .order('created_at');
  if (error) throw new Error('No se pudieron leer los límites.');
  const limits = data.flatMap((row): SpendingLimit[] => {
    const shared = { id: row.id, amount: row.amount, alertPct: row.alert_pct };
    if (row.card_id && row.credit_cards) {
      const { card_name: source, currency } = row.credit_cards;
      return [{ ...shared, type: 'card', sourceId: row.card_id, source, currency }];
    }
    if (row.account_id && row.accounts) {
      const { name: source, currency } = row.accounts;
      return [{ ...shared, type: 'account', sourceId: row.account_id, source, currency }];
    }
    return [];
  });
  if (limits.length === 0) return [];

  const month = periodOf(today, 'month');
  const [movements, lent] = await Promise.all([
    readAllPages<LimitMovement>((from, to) =>
      supabase
        .from('transactions')
        .select('id, kind, amount, currency, card_id, account_id')
        .eq('user_id', userId)
        .in('kind', [...EXPENSE_KINDS])
        .neq('status', 'void')
        .is('deleted_at', null)
        .gte('transaction_date', month.from)
        .lte('transaction_date', month.to)
        .order('id')
        .range(from, to),
    ),
    readAllPages<{ transaction_id: string | null; linked_amount: number | null }>((from, to) =>
      supabase
        .from('family_loans')
        .select('transaction_id, linked_amount')
        .eq('user_id', userId)
        .not('transaction_id', 'is', null)
        .order('id')
        .range(from, to),
    ),
  ]);
  return limitUsage(limits, movements, lent);
}

/** Las tarjetas y cuentas de gasto activas. */
export async function loadLimitSources(supabase: Client, userId: string): Promise<LimitSource[]> {
  const [{ data: cards }, { data: accounts }] = await Promise.all([
    supabase
      .from('credit_cards')
      .select('id, bank_name, card_name, currency')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('card_name'),
    supabase
      .from('accounts')
      .select('id, name, currency, account_number_mask')
      .eq('user_id', userId)
      .eq('is_archived', false)
      .in('type', [...SPENDING_ACCOUNTS])
      .order('name'),
  ]);
  return [
    ...(cards ?? []).map((card) => ({
      value: `card:${card.id}`,
      label: `${card.bank_name} ${card.card_name}`,
      currency: card.currency,
    })),
    ...(accounts ?? []).map((account) => ({
      value: `account:${account.id}`,
      label: accountSelectLabel(account),
      currency: account.currency,
    })),
  ];
}
