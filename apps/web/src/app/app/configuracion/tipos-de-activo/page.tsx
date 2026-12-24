import { CatalogAdmin } from '@/components/catalog-admin';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function AssetTypesSettingsPage() {
  const supabase = await createSupabaseServerClient();
  return <CatalogAdmin kind="asset_type" rows={await listCatalogRows(supabase, 'asset_type')} />;
}
