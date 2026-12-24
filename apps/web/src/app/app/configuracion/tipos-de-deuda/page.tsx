import { CatalogAdmin } from '@/components/catalog-admin';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function LiabilityTypesSettingsPage() {
  const supabase = await createSupabaseServerClient();
  return (
    <CatalogAdmin kind="liability_type" rows={await listCatalogRows(supabase, 'liability_type')} />
  );
}
