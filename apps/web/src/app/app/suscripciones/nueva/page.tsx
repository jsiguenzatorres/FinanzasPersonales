import { SubscriptionForm } from './subscription-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchHiddenCategoryIds } from '@/lib/categories/hidden';
import { withoutHidden } from '@/lib/categories/rules';

export default async function NewSubscriptionPage() {
  const supabase = await createSupabaseServerClient();

  const [{ data: categories }, hiddenCategoryIds] = await Promise.all([
    supabase
      .from('categories')
      .select('id, name')
      .is('archived_at', null)
      .not('parent_id', 'is', null)
      .order('name'),
    fetchHiddenCategoryIds(supabase),
  ]);

  return (
    <div className="mx-auto max-w-lg">
      <SubscriptionForm categories={withoutHidden(categories ?? [], hiddenCategoryIds)} />
    </div>
  );
}
