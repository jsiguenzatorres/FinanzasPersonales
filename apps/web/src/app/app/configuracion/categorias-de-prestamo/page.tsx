import { CatalogAdmin } from '@/components/catalog-admin';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function LoanCategoriesSettingsPage() {
  const supabase = await createSupabaseServerClient();
  return (
    <CatalogAdmin kind="loan_category" rows={await listCatalogRows(supabase, 'loan_category')} />
  );
}
