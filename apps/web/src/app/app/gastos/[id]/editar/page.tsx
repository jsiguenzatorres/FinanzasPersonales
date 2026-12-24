import { notFound } from 'next/navigation';
import { ExpenseForm } from '../../nuevo/expense-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMySpaces } from '@/lib/collab/get-my-spaces';
import { cardOptionLabel } from '@/lib/credit-cards/movement';
import { fetchHiddenCategoryIds, fetchVisibleGroups, includeCurrentCategory } from '@/lib/categories/hidden';
import { withoutHidden } from '@/lib/categories/rules';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';
import { fetchPlanForTransaction } from '@/lib/installments/queries';
import { withAccountLabels } from '@/lib/accounts/account-code';

export default async function EditExpensePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const hiddenIdsPromise = fetchHiddenCategoryIds(supabase);

  const [{ data: expense }, { data: categoryRows }, { data: accounts }, { data: currencies }, { data: cards }, spaces, hiddenCategoryIds, categoryGroups, names] =
    await Promise.all([
      supabase.from('transactions').select('*').eq('id', id).is('deleted_at', null).single(),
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

  if (!expense) notFound();

  // Si la compra se paga en cuotas, el formulario bloquea el monto, la moneda y la tarjeta.
  const plan = await fetchPlanForTransaction(supabase, expense.id);
  const activePlan = plan && plan.status === 'active' ? plan : null;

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
        categories={categories}
        categoryGroups={categoryGroups}
        accounts={withAccountLabels(accounts)}
        cards={cardOptions}
        currencies={currencies ?? []}
        spaces={spaces}
        installmentPlan={
          activePlan
            ? {
                count: activePlan.installments_count,
                amount: new Intl.NumberFormat('es-SV', { style: 'currency', currency: expense.currency }).format(
                  activePlan.installment_amount,
                ),
                rate: activePlan.interest_rate_annual,
              }
            : undefined
        }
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
