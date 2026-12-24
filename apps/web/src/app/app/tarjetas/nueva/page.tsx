import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { CardForm } from '../card-form';
import { withAccountLabels } from '@/lib/accounts/account-code';

export default async function NewCreditCardPage() {
  const supabase = await createSupabaseServerClient();
  const [banks, { data: currencies }, { data: accounts }] = await Promise.all([
    fetchCatalogOptions(supabase, 'bank'),
    supabase.from('currencies').select('code').eq('is_active', true).order('code'),
    // Una tarjeta de débito se asocia a una cuenta bancaria (no a efectivo, inversiones ni a otra tarjeta).
    supabase
      .from('accounts')
      .select('id, name, currency, account_number_mask')
      .eq('is_archived', false)
      .in('type', ['checking', 'savings'])
      .order('created_at', { ascending: true }),
  ]);

  return (
    <CardForm
      banks={banks}
      currencies={(currencies ?? []).map((c) => c.code)}
      debitAccounts={withAccountLabels(accounts)}
    />
  );
}
