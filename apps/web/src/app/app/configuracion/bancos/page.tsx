import { CatalogAdmin } from '@/components/catalog-admin';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function BanksSettingsPage() {
  const supabase = await createSupabaseServerClient();
  return <CatalogAdmin kind="bank" rows={await listCatalogRows(supabase, 'bank')} />;
}
