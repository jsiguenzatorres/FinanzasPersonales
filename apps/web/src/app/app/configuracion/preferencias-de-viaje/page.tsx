import { CatalogAdmin } from '@/components/catalog-admin';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function TripPreferencesSettingsPage() {
  const supabase = await createSupabaseServerClient();
  return (
    <CatalogAdmin
      kind="trip_preference"
      rows={await listCatalogRows(supabase, 'trip_preference')}
    />
  );
}
