import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { fetchCatalogLabels } from '@/lib/catalogs/labels';
import { withCategoryNames } from '@/lib/categories/names';
import { buildLoanFacts, type LoanFacts, type LoanLookups, type LoanRow } from './loan-facts';

type Client = SupabaseClient<Database>;

/**
 * Los préstamos listos para agrupar, uno por moneda (la que tiene más préstamos, primero). Null si algo no se pudo leer:
 * mejor avisar que decir que un préstamo no salió de ninguna parte.
 */
export async function loadLoanFacts(
  supabase: Client,
  loans: readonly LoanRow[],
): Promise<({ currency: string } & LoanFacts)[] | null> {
  const ids = [...new Set(loans.map((l) => l.transaction_id).filter((id): id is string => !!id))];
  // De 100 en 100: los ids viajan en la dirección de la consulta y esta tiene un largo máximo.
  const chunks = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) =>
    ids.slice(i * 100, (i + 1) * 100),
  );
  const [transactions, cards, accounts, debts, plans, categories, loanCategories] =
    await Promise.all([
      Promise.all(
        chunks.map((chunk) =>
          supabase
            .from('transactions')
            .select('id, card_id, account_id, category_id')
            .in('id', chunk),
        ),
      ),
      supabase.from('credit_cards').select('id, bank_name, card_name'),
      supabase.from('accounts').select('id, name'),
      supabase.from('debts').select('id, name'),
      supabase
        .from('cc_installment_plans')
        .select('transaction_id, installments_count, interest_rate_annual')
        .neq('status', 'cancelled')
        .not('transaction_id', 'is', null),
      supabase.from('categories').select('id, name'),
      fetchCatalogLabels(supabase, 'loan_category'),
    ]);
  if ([...transactions, cards, accounts, debts, plans, categories].some((r) => r.error))
    return null;

  const lookups: LoanLookups = {
    transactions: transactions.flatMap((r) => r.data ?? []),
    cards: (cards.data ?? []).map((c) => ({ id: c.id, name: `${c.bank_name} ${c.card_name}` })),
    accounts: accounts.data ?? [],
    debts: debts.data ?? [],
    plans: plans.data ?? [],
    categories: await withCategoryNames(supabase, categories.data ?? []),
    loanCategories,
  };
  const counts = new Map<string, number>();
  for (const loan of loans) counts.set(loan.currency, (counts.get(loan.currency) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([currency]) => ({ currency, ...buildLoanFacts(loans, lookups, currency) }));
}
