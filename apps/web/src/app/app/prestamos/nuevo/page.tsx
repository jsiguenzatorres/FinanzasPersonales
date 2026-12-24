import { LoanForm } from './loan-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchContactOptions } from '@/lib/contacts/queries';
import { fetchDebtOptions } from '@/lib/debts/queries';
import { withAccountLabels } from '@/lib/accounts/account-code';

export default async function NewFamilyLoanPage({
  searchParams,
}: {
  searchParams: Promise<{ existing_transaction_id?: string }>;
}) {
  const { existing_transaction_id: existingTransactionId } = await searchParams;
  const supabase = await createSupabaseServerClient();

  const [
    contacts,
    relationships,
    deliveryModes,
    categories,
    debts,
    { data: accounts },
    { data: currencies },
    { data: cards },
    existingTxResult,
  ] = await Promise.all([
    fetchContactOptions(supabase, 'debtor'),
    fetchCatalogOptions(supabase, 'relationship'),
    fetchCatalogOptions(supabase, 'loan_delivery_mode'),
    fetchCatalogOptions(supabase, 'loan_category'),
    fetchDebtOptions(supabase),
    supabase
      .from('accounts')
      .select('id, name, currency, account_number_mask')
      .eq('is_archived', false)
      .order('created_at', { ascending: true }),
    supabase.from('currencies').select('code').eq('is_active', true).order('code'),
    supabase
      .from('credit_cards')
      .select('id, bank_name, card_name, currency, cut_day')
      .eq('status', 'active')
      // Compra o retiro «con tarjeta» solo existe con tarjeta de crédito.
      .eq('card_type', 'credit')
      .order('created_at', { ascending: true }),
    existingTransactionId
      ? supabase
          .from('transactions')
          .select('id, amount, currency, merchant_name, description, transaction_date')
          .eq('id', existingTransactionId)
          .is('deleted_at', null)
          .single()
      : Promise.resolve({ data: null }),
  ]);

  const cardOptions = (cards ?? []).map((c) => ({
    id: c.id,
    label: `${c.bank_name} ${c.card_name}`,
    currency: c.currency,
    cutDay: c.cut_day,
  }));

  return (
    <div className="mx-auto max-w-md">
      <LoanForm
        contacts={contacts}
        relationships={relationships}
        deliveryModes={deliveryModes}
        categories={categories}
        debts={debts}
        accounts={withAccountLabels(accounts)}
        cards={cardOptions}
        currencies={currencies ?? []}
        existingTransaction={existingTxResult.data ?? undefined}
      />
    </div>
  );
}
