import { notFound } from 'next/navigation';
import { GoalForm } from '../../nueva/goal-form';
import { loadDebtOverview } from '@/lib/debts/overview';
import { goalDebtRef, loadGoalDebts } from '@/lib/goals/debts';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMySpaces } from '@/lib/collab/get-my-spaces';
import { withAccountLabels } from '@/lib/accounts/account-code';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';

export default async function EditGoalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const [{ data: goal }, { data: accounts }, spaces] = await Promise.all([
    supabase.from('goals').select('*').eq('id', id).single(),
    supabase.from('accounts').select('id, name, account_number_mask').eq('is_archived', false).order('name'),
    getMySpaces(),
  ]);

  if (!goal) notFound();

  // Los tipos del usuario más el que la meta ya tiene (aunque esté oculto). Si la meta no trae su tipo del catálogo,
  // se propone el que corresponde a su valor interno; si tampoco hay, el formulario ofrece dejarlo como está.
  const goalTypes = await fetchCatalogOptions(supabase, 'goal_type', goal.goal_type_id);
  const currentTypeId =
    goal.goal_type_id ?? goalTypes.find((t) => t.behavior === goal.type)?.id ?? '';

  const debtRef = goalDebtRef(goal);
  const [{ total: debt }, goalDebts] = await Promise.all([
    loadDebtOverview(supabase, goal.user_id, goal.currency),
    loadGoalDebts(supabase, goal.user_id, debtRef),
  ]);

  return (
    <div className="mx-auto max-w-lg">
      <GoalForm
        accounts={withAccountLabels(accounts)}
        currency={goal.currency}
        debt={debt}
        goalDebts={goalDebts}
        spaces={spaces}
        goalTypes={goalTypes}
        initialValues={{
          id: goal.id,
          name: goal.name,
          description: goal.description ?? '',
          target_amount: String(goal.target_amount),
          account_id: goal.account_id ?? '',
          target_date: goal.target_date ?? '',
          monthly_contribution: goal.monthly_contribution ? String(goal.monthly_contribution) : '',
          auto_contribution_pct: goal.auto_contribution_pct ? String(goal.auto_contribution_pct) : '',
          priority: goal.priority ? String(goal.priority) : '5',
          status: goal.status,
          collab_space_id: goal.collab_space_id ?? undefined,
          goal_type_id: currentTypeId,
          type: goal.type,
          debt_ref: debtRef,
          debt_start_balance: goal.debt_start_balance,
        }}
      />
    </div>
  );
}
