import { notFound } from 'next/navigation';
import { SubscriptionForm } from '../../nueva/subscription-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchHiddenCategoryIds, fetchVisibleGroups, includeCurrentCategory } from '@/lib/categories/hidden';
import { withoutHidden } from '@/lib/categories/rules';

export default async function EditSubscriptionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const hiddenIdsPromise = fetchHiddenCategoryIds(supabase);

  const [{ data: sub }, { data: categoryRows }, hiddenCategoryIds, categoryGroups] = await Promise.all([
    supabase.from('subscriptions').select('*').eq('id', id).single(),
    supabase
      .from('categories')
      .select('id, name, parent_id')
      .is('archived_at', null)
      .not('parent_id', 'is', null)
      .order('name'),
    hiddenIdsPromise,
    hiddenIdsPromise.then((ids) => fetchVisibleGroups(supabase, ids)),
  ]);

  if (!sub) notFound();

  // La categoría actual de la suscripción sigue como opción aunque ya se haya ocultado o archivado.
  const categories = await includeCurrentCategory(
    supabase,
    withoutHidden(categoryRows ?? [], hiddenCategoryIds, [sub.category_id]),
    sub.category_id,
  );

  return (
    <div className="mx-auto max-w-lg">
      <SubscriptionForm
        categories={categories}
        categoryGroups={categoryGroups}
        initialValues={{
          id: sub.id,
          service_name: sub.service_name,
          plan: sub.plan ?? '',
          amount: String(sub.amount),
          currency: sub.currency,
          frequency: sub.frequency,
          next_charge_date: sub.next_charge_date,
          start_date: sub.start_date,
          category_id: sub.category_id ?? '',
          cancel_url: sub.cancel_url ?? '',
          notes: sub.notes ?? '',
          usage_score: sub.usage_score ? String(sub.usage_score) : '',
          is_active: sub.is_active,
        }}
      />
    </div>
  );
}
