import { CatalogAdmin } from '@/components/catalog-admin';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function SpaceKindsSettingsPage() {
  const supabase = await createSupabaseServerClient();
  return <CatalogAdmin kind="space_kind" rows={await listCatalogRows(supabase, 'space_kind')} />;
}
