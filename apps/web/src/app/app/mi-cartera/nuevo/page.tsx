import { LoanPortfolioForm } from './loan-portfolio-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchContactOptions } from '@/lib/contacts/queries';
import { withAccountLabels } from '@/lib/accounts/account-code';

export default async function NewLoanPortfolioPage() {
  const supabase = await createSupabaseServerClient();

  const [{ data: accounts }, contacts, relationships] = await Promise.all([
    supabase
      .from('accounts')
      .select('id, name, account_number_mask')
      .eq('is_archived', false)
      .order('name'),
    fetchContactOptions(supabase, 'debtor'),
    fetchCatalogOptions(supabase, 'relationship'),
  ]);

  return (
    <div className="mx-auto max-w-lg">
      <LoanPortfolioForm
        accounts={withAccountLabels(accounts)}
        contacts={contacts}
        relationships={relationships}
      />
    </div>
  );
}
