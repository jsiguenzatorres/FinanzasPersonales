import { CatalogAdmin } from '@/components/catalog-admin';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function LoanDeliveryModesSettingsPage() {
  const supabase = await createSupabaseServerClient();
  return (
    <CatalogAdmin
      kind="loan_delivery_mode"
      rows={await listCatalogRows(supabase, 'loan_delivery_mode')}
    />
  );
}
