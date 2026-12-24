import { DebtForm } from './debt-form';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchContactOptions } from '@/lib/contacts/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function NewDebtPage() {
  const supabase = await createSupabaseServerClient();
  const [contacts, relationships, debtTypes] = await Promise.all([
    fetchContactOptions(supabase, 'creditor'),
    fetchCatalogOptions(supabase, 'relationship'),
    fetchCatalogOptions(supabase, 'liability_type'),
  ]);

  return (
    <div className="mx-auto max-w-lg">
      <DebtForm contacts={contacts} relationships={relationships} debtTypes={debtTypes} />
    </div>
  );
}
