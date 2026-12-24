import { CatalogAdmin } from '@/components/catalog-admin';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function GoalTypesSettingsPage() {
  const supabase = await createSupabaseServerClient();
  return <CatalogAdmin kind="goal_type" rows={await listCatalogRows(supabase, 'goal_type')} />;
}
