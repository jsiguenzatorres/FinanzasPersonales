import { notFound } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { CardForm } from '../../card-form';
import { accountSelectLabel } from '@/lib/accounts/account-code';

export default async function EditCreditCardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: card } = await supabase.from('credit_cards').select('*').eq('id', id).single();

  if (!card) notFound();

  let debitAccountName: string | null = null;
  if (card.card_type === 'debit' && card.debit_account_id) {
    const { data: account } = await supabase
      .from('accounts')
      .select('name, account_number_mask')
      .eq('id', card.debit_account_id)
      .maybeSingle();
    debitAccountName = account ? accountSelectLabel(account) : null;
  }

  const banks = await fetchCatalogOptions(supabase, 'bank', card.bank_id);

  return (
    <CardForm
      banks={banks}
      currencies={[]}
      debitAccounts={[]}
      initial={{
        id: card.id,
        card_type: card.card_type === 'debit' ? 'debit' : 'credit',
        bank_id: card.bank_id,
        card_name: card.card_name,
        card_brand: card.card_brand,
        card_number_mask: card.card_number_mask,
        currency: card.currency,
        credit_limit: card.credit_limit,
        cut_day: card.cut_day,
        payment_due_day: card.payment_due_day,
        // La base guarda 0.36; el formulario muestra 36. El redondeo evita 7.000000000000001.
        interest_rate_annual_pct: Math.round(card.interest_rate_annual * 10000) / 100,
        min_payment_pct: card.min_payment_pct,
        opening_balance: card.opening_balance,
        debit_account_name: debitAccountName,
      }}
    />
  );
}
