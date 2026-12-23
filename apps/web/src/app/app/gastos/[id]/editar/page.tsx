import { notFound } from 'next/navigation';
import { ExpenseForm } from '../../nuevo/expense-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMySpaces } from '@/lib/collab/get-my-spaces';
import { cardOptionLabel } from '@/lib/credit-cards/movement';
import { fetchHiddenCategoryIds, fetchVisibleGroups, includeCurrentCategory } from '@/lib/categories/hidden';
import { withoutHidden } from '@/lib/categories/rules';

export default async function EditExpensePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const hiddenIdsPromise = fetchHiddenCategoryIds(supabase);

  const [{ data: expense }, { data: categoryRows }, { data: accounts }, { data: currencies }, { data: cards }, spaces, hiddenCategoryIds, categoryGroups] =
    await Promise.all([
      supabase.from('transactions').select('*').eq('id', id).is('deleted_at', null).single(),
      supabase
        .from('categories')
        .select('id, name, parent_id')
        .is('archived_at', null)
        .not('parent_id', 'is', null),
      supabase
        .from('accounts')
        .select('id, name, currency')
        .eq('is_archived', false)
        .order('created_at', { ascending: true }),
      supabase.from('currencies').select('code').eq('is_active', true).order('code'),
      supabase
        .from('credit_cards')
        .select('id, bank_name, card_name, currency, card_type')
        .eq('status', 'active')
        .order('created_at', { ascending: true }),
      getMySpaces(),
      hiddenIdsPromise,
      hiddenIdsPromise.then((ids) => fetchVisibleGroups(supabase, ids)),
    ]);

  if (!expense) notFound();

  // La categoría actual del gasto sigue como opción aunque ya se haya ocultado o archivado.
  const rawCategories = await includeCurrentCategory(
    supabase,
    withoutHidden(categoryRows ?? [], hiddenCategoryIds, [expense.category_id]),
    expense.category_id,
  );

  const parentIds = Array.from(
    new Set((rawCategories ?? []).map((c) => c.parent_id).filter((id): id is string => !!id)),
  );

  const { data: parents } =
    parentIds.length > 0
      ? await supabase.from('categories').select('id, name').in('id', parentIds)
      : { data: [] as { id: string; name: string }[] };

  const parentMap = new Map((parents ?? []).map((p) => [p.id, p.name]));

  const categories = (rawCategories ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    groupName: (c.parent_id && parentMap.get(c.parent_id)) || 'Otros',
  }));

  const cardOptions = (cards ?? []).map((c) => ({
    id: c.id,
    label: cardOptionLabel(c),
    currency: c.currency,
  }));

  return (
    <div className="mx-auto max-w-md">
      <ExpenseForm
        categories={categories}
        categoryGroups={categoryGroups}
        accounts={accounts ?? []}
        cards={cardOptions}
        currencies={currencies ?? []}
        spaces={spaces}
        initialValues={{
          id: expense.id,
          merchant_name: expense.merchant_name ?? '',
          description: expense.description ?? '',
          amount: String(expense.amount),
          currency: expense.currency,
          transaction_date: expense.transaction_date,
          category_id: expense.category_id ?? '',
          payment_method: expense.card_id ? 'card' : 'account',
          account_id: expense.account_id ?? undefined,
          card_id: expense.card_id ?? undefined,
          receipt_url: expense.receipt_url ?? undefined,
          collab_space_id: expense.collab_space_id ?? undefined,
        }}
      />
    </div>
  );
}
