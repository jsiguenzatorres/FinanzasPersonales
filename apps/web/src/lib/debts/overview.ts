import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { splitBalance, sumSplits, type DebtSplit } from '@flowfinance/shared/utils';
import { loadDebtOwnership, splitManualLiability } from './ownership';

type Client = SupabaseClient<Database>;

export type DebtKind = 'card' | 'debt' | 'manual' | 'overdraft';

export const DEBT_KIND_META: Record<DebtKind, { label: string; href: string }> = {
  card: { label: 'Tarjetas de crédito', href: '/app/tarjetas' },
  debt: { label: 'Créditos y préstamos', href: '/app/deudas' },
  manual: { label: 'Pasivos manuales', href: '/app/patrimonio/pasivos' },
  overdraft: { label: 'Sobregiros', href: '/app/cuentas' },
};

export interface DebtOverview {
  complete: boolean;
  currency: string;
  /** Un renglón por tipo de deuda con saldo, en la moneda del usuario. */
  rows: { kind: DebtKind; split: DebtSplit }[];
  total: DebtSplit;
}

const KINDS: readonly DebtKind[] = ['card', 'debt', 'manual', 'overdraft'];

/**
 * Todo lo que el usuario debe, de cualquier tipo, separado entre lo propio y lo de familiares o amigos. Cuenta lo mismo
 * que los pasivos del patrimonio (mismas deudas y misma conversión de moneda; lo que no tiene tasa no se suma). En
 * los pasivos manuales manda lo que el usuario marcó; los sobregiros son propios.
 */
export async function loadDebtOverview(
  supabase: Client,
  userId: string,
  currency: string,
): Promise<DebtOverview> {
  const [ownership, cards, debts, manual, overdrafts] = await Promise.all([
    loadDebtOwnership(supabase),
    supabase
      .from('credit_cards')
      .select('id, current_balance, currency')
      .eq('user_id', userId)
      .eq('status', 'active')
      .eq('card_type', 'credit')
      .gt('current_balance', 0),
    supabase
      .from('debts')
      .select('id, current_balance, original_amount, currency')
      .eq('user_id', userId)
      .eq('status', 'active')
      .is('deleted_at', null),
    supabase
      .from('manual_liabilities')
      .select('amount, currency, person_name, family_amount')
      .eq('user_id', userId)
      .eq('is_active', true),
    supabase
      .from('accounts')
      .select('balance, currency')
      .eq('user_id', userId)
      .eq('is_included_in_net_worth', true)
      .eq('is_archived', false)
      .neq('type', 'credit_card')
      .lt('balance', 0),
  ]);

  const items: { kind: DebtKind; currency: string; split: DebtSplit }[] = [
    ...(cards.data ?? []).map((card) => ({
      kind: 'card' as const,
      currency: card.currency,
      split: ownership.card(card),
    })),
    ...(debts.data ?? []).map((debt) => ({
      kind: 'debt' as const,
      currency: debt.currency,
      split: ownership.debt(debt),
    })),
    ...(manual.data ?? []).map((item) => ({
      kind: 'manual' as const,
      currency: item.currency,
      split: splitManualLiability(item),
    })),
    ...(overdrafts.data ?? []).map((account) => ({
      kind: 'overdraft' as const,
      currency: account.currency,
      split: splitBalance(-account.balance, []),
    })),
  ];

  const rates = await ratesTo(supabase, userId, currency, [
    ...new Set(items.map((i) => i.currency)),
  ]);
  const rows = KINDS.map((kind) => ({
    kind,
    split: sumSplits(
      items
        .filter((item) => item.kind === kind)
        .map((item) => convertSplit(item.split, rates.get(item.currency) ?? null)),
    ),
  })).filter((row) => row.split.total > 0);

  return {
    complete:
      ownership.complete && !cards.error && !debts.error && !manual.error && !overdrafts.error,
    currency,
    rows,
    total: sumSplits(rows.map((row) => row.split)),
  };
}

export function convertSplit(split: DebtSplit, rate: number | null): DebtSplit {
  if (rate === null) return splitBalance(0, []);
  if (rate === 1) return split;
  return splitBalance(
    split.total * rate,
    split.people.map((p) => ({ ...p, amount: p.amount * rate })),
  );
}

/** Tasa de cada moneda a la del usuario, con la misma función de la base que usa el patrimonio; null si no hay. */
async function ratesTo(
  supabase: Client,
  userId: string,
  base: string,
  currencies: string[],
): Promise<Map<string, number | null>> {
  const today = new Date().toISOString().slice(0, 10);
  // Se convierte una cantidad grande porque la función redondea a centavos: así la tasa conserva sus decimales.
  const SAMPLE = 1_000_000;
  const entries = await Promise.all(
    currencies.map(async (currency): Promise<[string, number | null]> => {
      if (currency === base) return [currency, 1];
      const { data } = await supabase.rpc('to_base_currency', {
        p_amount: SAMPLE,
        p_currency: currency,
        p_user_id: userId,
        p_date: today,
      });
      return [currency, data ? data / SAMPLE : null];
    }),
  );
  return new Map(entries);
}
