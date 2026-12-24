import { CatalogAdmin } from '@/components/catalog-admin';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function TripExpenseCategoriesSettingsPage() {
  const supabase = await createSupabaseServerClient();
  return (
    <CatalogAdmin
      kind="trip_expense_category"
      rows={await listCatalogRows(supabase, 'trip_expense_category')}
    />
  );
}
