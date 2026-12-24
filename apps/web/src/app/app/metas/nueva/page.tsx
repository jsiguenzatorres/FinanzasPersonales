import { GoalForm } from './goal-form';
import { loadDebtOverview } from '@/lib/debts/overview';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { getMySpaces } from '@/lib/collab/get-my-spaces';
import { withAccountLabels } from '@/lib/accounts/account-code';

export default async function NewGoalPage() {
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: accounts }, { data: profile }, spaces, goalTypes] = await Promise.all([
    supabase
      .from('accounts')
      .select('id, name, account_number_mask')
      .eq('is_archived', false)
      .order('name'),
    supabase.from('users').select('currency_default').eq('id', user!.id).single(),
    getMySpaces(),
    fetchCatalogOptions(supabase, 'goal_type'),
  ]);

  const currency = profile?.currency_default ?? 'USD';
  const { total: debt } = await loadDebtOverview(supabase, user!.id, currency);

  return (
    <div className="mx-auto max-w-lg">
      <GoalForm
        accounts={withAccountLabels(accounts)}
        currency={currency}
        debt={debt}
        spaces={spaces}
        goalTypes={goalTypes}
      />
    </div>
  );
}
