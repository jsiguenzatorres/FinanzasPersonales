import { CatalogAdmin } from '@/components/catalog-admin';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function RelationshipsSettingsPage() {
  const supabase = await createSupabaseServerClient();
  return (
    <CatalogAdmin kind="relationship" rows={await listCatalogRows(supabase, 'relationship')} />
  );
}
