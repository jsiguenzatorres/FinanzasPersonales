import { IncomeForm } from './income-form';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { withAccountLabels } from '@/lib/accounts/account-code';

export default async function NewIncomePage({
  searchParams,
}: {
  searchParams: Promise<{ repetir?: string }>;
}) {
  const { repetir } = await searchParams;
  const supabase = await createSupabaseServerClient();

  const [incomeTypes, { data: currencies }, { data: accounts }, { data: goals }] = await Promise.all([
    fetchCatalogOptions(supabase, 'income_type'),
    supabase.from('currencies').select('code, name').eq('is_active', true).order('code'),
    supabase
      .from('accounts')
      .select('id, name, currency, account_number_mask')
      .eq('is_archived', false)
      .order('created_at', { ascending: true }),
    supabase
      .from('goals')
      .select('id, name, auto_contribution_pct')
      .eq('status', 'active')
      .is('deleted_at', null)
      .not('auto_contribution_pct', 'is', null)
      .gt('auto_contribution_pct', 0),
  ]);

  return (
    <div className="mx-auto max-w-md">
      <IncomeForm
        incomeTypes={incomeTypes}
        currencies={currencies ?? []}
        accounts={withAccountLabels(accounts)}
        repeat={repetir === '1'}
        goals={(goals ?? []).map((g) => ({ ...g, auto_contribution_pct: g.auto_contribution_pct ?? 0 }))}
      />
    </div>
  );
}
