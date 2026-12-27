import { ExpenseForm } from './expense-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMySpaces } from '@/lib/collab/get-my-spaces';
import { cardOptionLabel } from '@/lib/credit-cards/movement';
import { fetchHiddenCategoryIds, fetchVisibleGroups } from '@/lib/categories/hidden';
import { withoutHidden } from '@/lib/categories/rules';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';
import { withAccountLabels } from '@/lib/accounts/account-code';

export default async function NewExpensePage({
  searchParams,
}: {
  searchParams: Promise<{ repetir?: string }>;
}) {
  const { repetir } = await searchParams;
  const supabase = await createSupabaseServerClient();
  const hiddenIdsPromise = fetchHiddenCategoryIds(supabase);

  const [{ data: categoryRows }, { data: accounts }, { data: currencies }, { data: cards }, spaces, hiddenCategoryIds, categoryGroups, names] =
    await Promise.all([
      supabase
        .from('categories')
        .select('id, name, parent_id')
        .is('archived_at', null)
        .not('parent_id', 'is', null),
      supabase
        .from('accounts')
        .select('id, name, currency, account_number_mask')
        .eq('is_archived', false)
        .order('created_at', { ascending: true }),
      supabase.from('currencies').select('code').eq('is_active', true).order('code'),
      supabase
        .from('credit_cards')
        .select('id, bank_name, card_name, currency, card_type, cut_day')
        .eq('status', 'active')
        .order('created_at', { ascending: true }),
      getMySpaces(),
      hiddenIdsPromise,
      hiddenIdsPromise.then((ids) => fetchVisibleGroups(supabase, ids)),
      fetchCategoryNameOverrides(supabase),
    ]);

  const rawCategories = withoutHidden(categoryRows ?? [], hiddenCategoryIds);

  const parentIds = Array.from(
    new Set((rawCategories ?? []).map((c) => c.parent_id).filter((id): id is string => !!id)),
  );

  const { data: parents } =
    parentIds.length > 0
      ? await supabase.from('categories').select('id, name').in('id', parentIds)
      : { data: [] as { id: string; name: string }[] };

  // Los nombres que el usuario le puso a las categorías del sistema (Configuración → Categorías de gasto).
  const parentMap = new Map(applyCategoryNames(parents ?? [], names).map((p) => [p.id, p.name]));

  const categories = applyCategoryNames(rawCategories ?? [], names).map((c) => ({
    id: c.id,
    name: c.name,
    groupName: (c.parent_id && parentMap.get(c.parent_id)) || 'Otros',
  }));

  const cardOptions = (cards ?? []).map((c) => ({
    id: c.id,
    label: cardOptionLabel(c),
    currency: c.currency,
    cardType: c.card_type === 'debit' ? ('debit' as const) : ('credit' as const),
    cutDay: c.cut_day,
  }));

  return (
    <div className="mx-auto max-w-md">
      <ExpenseForm
        categoryGroups={categoryGroups}
        categories={categories}
        accounts={withAccountLabels(accounts)}
        cards={cardOptions}
        currencies={currencies ?? []}
        spaces={spaces}
        repeat={repetir === '1'}
      />
    </div>
  );
}
