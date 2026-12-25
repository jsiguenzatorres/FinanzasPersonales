import { notFound } from 'next/navigation';
import { IncomeForm } from '../../nueva/income-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { deductionFields } from '@/lib/income/deductions';
import { withAccountLabels } from '@/lib/accounts/account-code';

export default async function EditIncomePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const [{ data: income }, { data: currencies }, { data: accounts }] = await Promise.all([
    supabase.from('income_entries').select('*').eq('id', id).is('deleted_at', null).single(),
    supabase.from('currencies').select('code, name').eq('is_active', true).order('code'),
    supabase
      .from('accounts')
      .select('id, name, currency, account_number_mask')
      .eq('is_archived', false)
      .order('created_at', { ascending: true }),
  ]);

  if (!income) notFound();

  const incomeTypes = await fetchCatalogOptions(supabase, 'income_type', income.income_type_id);

  return (
    <div className="mx-auto max-w-md">
      <IncomeForm
        incomeTypes={incomeTypes}
        currencies={currencies ?? []}
        accounts={withAccountLabels(accounts)}
        goals={[]}
        initialValues={{
          id: income.id,
          income_type_id: income.income_type_id,
          source_name: income.source_name,
          gross_amount: String(income.gross_amount),
          net_amount: String(income.net_amount),
          currency: income.currency,
          income_date: income.income_date,
          account_id: income.account_id ?? '',
          is_collected: income.is_collected,
          expected_date: income.expected_date ?? undefined,
          notes: income.notes ?? undefined,
          deductions: deductionFields(income.deductions),
        }}
      />
    </div>
  );
}
