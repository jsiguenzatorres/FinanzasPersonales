import { SubscriptionForm } from './subscription-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchHiddenCategoryIds, fetchVisibleGroups } from '@/lib/categories/hidden';
import { withoutHidden } from '@/lib/categories/rules';

export default async function NewSubscriptionPage() {
  const supabase = await createSupabaseServerClient();

  const hiddenIdsPromise = fetchHiddenCategoryIds(supabase);

  const [{ data: categories }, hiddenCategoryIds, categoryGroups] = await Promise.all([
    supabase
      .from('categories')
      .select('id, name')
      .is('archived_at', null)
      .not('parent_id', 'is', null)
      .order('name'),
    hiddenIdsPromise,
    hiddenIdsPromise.then((ids) => fetchVisibleGroups(supabase, ids)),
  ]);

  return (
    <div className="mx-auto max-w-lg">
      <SubscriptionForm
        categories={withoutHidden(categories ?? [], hiddenCategoryIds)}
        categoryGroups={categoryGroups}
      />
    </div>
  );
}
