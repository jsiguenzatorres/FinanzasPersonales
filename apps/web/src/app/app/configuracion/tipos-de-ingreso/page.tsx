import { CatalogAdmin } from '@/components/catalog-admin';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function IncomeTypesSettingsPage() {
  const supabase = await createSupabaseServerClient();
  return <CatalogAdmin kind="income_type" rows={await listCatalogRows(supabase, 'income_type')} />;
}
