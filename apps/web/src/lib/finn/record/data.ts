import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { todayIn, type AmortizationInstallment } from '@flowfinance/shared/utils';
import { withAccountLabels } from '@/lib/accounts/account-code';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchHiddenCategoryIds } from '@/lib/categories/hidden';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';
import { withoutHidden } from '@/lib/categories/rules';
import { fetchContactOptions } from '@/lib/contacts/queries';
import { fetchDebtOptions } from '@/lib/debts/queries';
import { isPlusLocked } from '@/lib/plans/access';
import type { RecordData } from './flows';

/** Lo que MiCartera necesita para preguntar y ofrecer opciones: lo mismo que cargan las pantallas de cada registro. */
export async function loadRecordData(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<RecordData> {
  const [
    { data: profile },
    { data: accounts },
    { data: cards },
    { data: categoryRows },
    hidden,
    ownNames,
    contacts,
    relationships,
    modes,
    loanCategories,
    { data: familyLoans },
    { data: interestLoans },
    debts,
    locked,
    incomeTypes,
    debtTypes,
    creditors,
  ] = await Promise.all([
    supabase.from('users').select('currency_default').eq('id', userId).single(),
    supabase
      .from('accounts')
      .select('id, name, currency, account_number_mask')
      .eq('is_archived', false)
      .order('created_at', { ascending: true }),
    supabase
      .from('credit_cards')
      .select('id, bank_name, card_name, currency, cut_day, card_type, debit_account_id')
      .eq('status', 'active')
      .order('created_at', { ascending: true }),
    supabase
      .from('categories')
      .select('id, name, parent_id')
      .is('archived_at', null)
      .not('parent_id', 'is', null),
    fetchHiddenCategoryIds(supabase),
    fetchCategoryNameOverrides(supabase),
    fetchContactOptions(supabase, 'debtor'),
    fetchCatalogOptions(supabase, 'relationship'),
    fetchCatalogOptions(supabase, 'loan_delivery_mode'),
    fetchCatalogOptions(supabase, 'loan_category'),
    supabase
      .from('family_loans')
      .select('id, person_name, balance, currency')
      .eq('status', 'active')
      .gt('balance', 0)
      .order('delivery_date', { ascending: false }),
    supabase
      .from('loan_portfolio')
      .select('id, borrower_name, currency, amortization')
      .eq('status', 'active')
      .is('deleted_at', null),
    fetchDebtOptions(supabase),
    isPlusLocked(supabase),
    fetchCatalogOptions(supabase, 'income_type'),
    fetchCatalogOptions(supabase, 'liability_type'),
    fetchContactOptions(supabase, 'creditor'),
  ]);

  const paid = await Promise.all(
    (interestLoans ?? []).map(async (loan) => {
      const { count } = await supabase
        .from('loan_payments')
        .select('id', { count: 'exact', head: true })
        .eq('loan_id', loan.id);
      return count ?? 0;
    }),
  );

  return {
    today: todayIn(null),
    currency: profile?.currency_default ?? 'USD',
    accounts: withAccountLabels(accounts).map((a) => ({
      id: a.id,
      name: a.name,
      currency: a.currency,
    })),
    cards: (cards ?? [])
      .filter((c) => c.card_type !== 'debit' || c.debit_account_id)
      .map((c) => ({
        id: c.id,
        label: `${c.bank_name} ${c.card_name}`,
        currency: c.currency,
        type: c.card_type === 'debit' ? ('debit' as const) : ('credit' as const),
        cutDay: c.cut_day,
      })),
    categories: applyCategoryNames(withoutHidden(categoryRows ?? [], hidden), ownNames).map(
      (c) => ({
        id: c.id,
        name: c.name,
      }),
    ),
    contacts: contacts.map((c) => ({ id: c.id, name: c.name, email: c.email, phone: c.phone })),
    relationships: relationships.map((r) => r.label),
    deliveryModes: modes.map((m) => ({ id: m.id, label: m.label, behavior: m.behavior ?? 'cash' })),
    loanCategories: loanCategories.map((c) => ({ id: c.id, label: c.label })),
    familyLoans: (familyLoans ?? []).map((l) => ({
      id: l.id,
      person: l.person_name,
      balance: Number(l.balance),
      currency: l.currency,
    })),
    interestLoans: (interestLoans ?? []).flatMap((loan, i) => {
      const next = ((loan.amortization as unknown as AmortizationInstallment[]) ?? [])[paid[i]!];
      return next
        ? [
            {
              id: loan.id,
              borrower: loan.borrower_name,
              currency: loan.currency,
              number: next.installment_number,
              amount: next.payment,
              due: next.scheduled_date,
            },
          ]
        : [];
    }),
    debts: debts.map((d) => ({ id: d.id, name: d.name, balance: d.balance, currency: d.currency })),
    interestLoansLocked: locked,
    incomeTypes: incomeTypes.map((t) => ({
      id: t.id,
      label: t.label,
      behavior: t.behavior ?? 'other',
    })),
    debtTypes: debtTypes.map((t) => ({ id: t.id, label: t.label })),
    creditors: creditors.map((c) => ({ id: c.id, name: c.name })),
  };
}
