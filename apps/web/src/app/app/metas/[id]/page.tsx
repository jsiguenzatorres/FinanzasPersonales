import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { Target } from 'lucide-react';
import { GOAL_BEHAVIOR_LABELS } from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogLabels, typeLabel } from '@/lib/catalogs/labels';
import { deleteGoalAction } from '@/lib/goals/actions';
import { goalDebtRef, loadGoalDebts } from '@/lib/goals/debts';
import { ContributionForm } from './contribution-form';
import { ConfettiBurst } from '@/components/confetti-burst';

const STATUS_LABELS: Record<string, string> = {
  active: 'Activa',
  paused: 'Pausada',
  completed: 'Completada',
  abandoned: 'Abandonada',
};

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Manual',
  auto_income: 'Automático desde ingreso',
};

export default async function GoalDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ celebrate?: string }>;
}) {
  const { id } = await params;
  const { celebrate } = await searchParams;
  const supabase = await createSupabaseServerClient();

  const { data: goal } = await supabase.from('goals').select('*').eq('id', id).single();
  if (!goal) notFound();
  const goalTypeLabels = await fetchCatalogLabels(supabase, 'goal_type');

  const { data: contributions } = await supabase
    .from('goal_contributions')
    .select('*')
    .eq('goal_id', id)
    .order('contribution_date', { ascending: false })
    .order('created_at', { ascending: false });

  // En una meta ligada a una deuda el avance sale de su saldo, no de abonos a mano.
  const start = goal.debt_start_balance;
  const debtRef = goalDebtRef(goal);
  const debt = debtRef
    ? (await loadGoalDebts(supabase, goal.user_id, debtRef)).find((d) => d.ref === debtRef)
    : undefined;

  const fmt = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency: goal.currency }).format(n);
  const pct = Math.min(goal.progress_pct ?? 0, 100);

  const nearComplete = pct >= 90 && pct < 100;

  return (
    <div className="mx-auto max-w-md space-y-6">
      <ConfettiBurst active={celebrate === '1'} />

      <Link href="/app/metas" className="text-sm text-muted-foreground hover:underline">
        ← Metas
      </Link>

      <Card className="animate-fade-in-up">
        <CardContent className="space-y-3 py-5">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ff-green/10 ${nearComplete ? 'animate-target-pulse' : ''}`}
            >
              <Target className="h-5 w-5 text-ff-green" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">
                {typeLabel(goalTypeLabels, goal.goal_type_id, goal.type, GOAL_BEHAVIOR_LABELS)} ·{' '}
                {STATUS_LABELS[goal.status] ?? goal.status}
              </p>
              <p className="font-mono text-2xl text-ff-green">{fmt(goal.current_amount)}</p>
              <p className="text-xs text-muted-foreground">de {fmt(goal.target_amount)}</p>
            </div>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full ${pct >= 100 ? 'bg-ff-green' : 'bg-primary'}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-right text-xs text-muted-foreground">{pct.toFixed(0)}%</p>

          <div className="grid grid-cols-2 gap-2 text-sm text-muted-foreground">
            {goal.target_date && <p>Fecha límite: {goal.target_date}</p>}
            {goal.monthly_contribution && <p>Meta mensual: {fmt(goal.monthly_contribution)}</p>}
            {goal.auto_contribution_pct != null && goal.auto_contribution_pct > 0 && (
              <p>Auto-aporte: {goal.auto_contribution_pct}% de ingresos</p>
            )}
          </div>
          {goal.description && <p className="text-sm text-muted-foreground">{goal.description}</p>}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/metas/${id}/editar`}>Editar</Link>
            </Button>
            <form action={deleteGoalAction}>
              <input type="hidden" name="goal_id" value={id} />
              <Button type="submit" variant="ghost" size="sm" className="text-ff-red">
                Eliminar
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>

      {start !== null && (
        <Card>
          <CardContent className="space-y-3 py-5">
            <p className="text-sm font-medium">
              {debt ? `Sigue tu deuda «${debt.name}»` : 'Sigue una deuda de quien creó la meta'}
            </p>
            {debt && (
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Al empezar debías</dt>
                  <dd className="font-mono">{fmt(start)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Hoy debes</dt>
                  <dd className="font-mono">{fmt(debt.balance)}</dd>
                </div>
              </dl>
            )}
            <p className="text-sm text-muted-foreground">
              {debt && !debt.open
                ? 'Eliminaste esta deuda, así que la meta ya no avanza. Edítala para elegir otra.'
                : goal.status === 'completed'
                  ? 'La completaste. Aunque la deuda vuelva a subir, se queda completada.'
                  : debt && debt.balance > start
                    ? 'Hoy debes más que al empezar, por eso el avance está en cero.'
                    : 'El avance se actualiza solo cuando cambia el saldo de la deuda.'}
            </p>
            {debt?.open && debt.balance > 0 && (
              <Button asChild size="sm">
                <Link href={debt.href}>{debt.kind === 'manual' ? 'Actualizar el saldo' : 'Registrar un pago'}</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {goal.status !== 'abandoned' && start === null && (
        <Card>
          <CardContent className="py-5">
            <p className="mb-3 text-sm font-medium">Registrar movimiento</p>
            <ContributionForm goalId={id} currency={goal.currency} />
          </CardContent>
        </Card>
      )}

      {contributions && contributions.length > 0 && (
        <Card>
          <CardContent className="space-y-2 py-5">
            <p className="text-sm font-medium">
              {start === null ? 'Historial' : 'Abonos de antes (no cuentan en el avance)'}
            </p>
            {contributions.map((c) => (
              <div key={c.id} className="flex items-center justify-between text-sm">
                <div>
                  <span className="text-muted-foreground">{c.contribution_date}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {SOURCE_LABELS[c.source ?? 'manual'] ?? c.source}
                  </span>
                </div>
                <span className={`font-mono ${c.amount >= 0 ? 'text-ff-green' : 'text-ff-red'}`}>
                  {c.amount >= 0 ? '+' : ''}
                  {fmt(c.amount)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Button asChild variant="outline" className="w-full">
        <Link href="/app/metas">Volver</Link>
      </Button>
    </div>
  );
}
