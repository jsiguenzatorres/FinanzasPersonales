import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import {
  ShieldCheck,
  PiggyBank,
  TrendingDown,
  ShoppingBag,
  Plane,
  GraduationCap,
  Landmark,
  Target,
} from 'lucide-react';
import { GOAL_BEHAVIOR_LABELS } from '@flowfinance/shared/schemas';
import { DebtReport } from '@/components/debts/debt-report';
import { loadDebtOverview } from '@/lib/debts/overview';
import { ExportButton } from '@/components/export-button';
import type { Report } from '@/lib/reports/types';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogLabels, typeLabel } from '@/lib/catalogs/labels';

const STATUS_LABELS: Record<string, string> = {
  active: 'Activa',
  paused: 'Pausada',
  completed: 'Completada',
  abandoned: 'Abandonada',
};

const TYPE_META: Record<string, { icon: typeof Target; tint: string; iconColor: string }> = {
  emergency_fund: { icon: ShieldCheck, tint: 'bg-ff-green/10', iconColor: 'text-ff-green' },
  savings: { icon: PiggyBank, tint: 'bg-ff-green/10', iconColor: 'text-ff-green' },
  debt_payoff: { icon: TrendingDown, tint: 'bg-ff-red/10', iconColor: 'text-ff-red' },
  purchase: { icon: ShoppingBag, tint: 'bg-ff-purple/10', iconColor: 'text-ff-purple' },
  travel: { icon: Plane, tint: 'bg-ff-blue/10', iconColor: 'text-ff-blue' },
  education: { icon: GraduationCap, tint: 'bg-ff-blue/10', iconColor: 'text-ff-blue' },
  retirement: { icon: Landmark, tint: 'bg-ff-orange/10', iconColor: 'text-ff-orange' },
  other: { icon: Target, tint: 'bg-ff-green/10', iconColor: 'text-ff-green' },
};

export default async function GoalsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: goals } = await supabase
    .from('goals')
    .select('*')
    .is('deleted_at', null)
    .order('status', { ascending: true })
    .order('priority', { ascending: true });
  const goalTypeLabels = await fetchCatalogLabels(supabase, 'goal_type');
  // Con una meta de pagar deudas en marcha, se ve cuánto de lo que se debe es propio y cuánto de familiares.
  const debtGoal = (goals ?? []).find((g) => g.type === 'debt_payoff' && g.status === 'active');
  const overview = debtGoal
    ? await loadDebtOverview(supabase, debtGoal.user_id, debtGoal.currency)
    : null;

  const report: Report | null = goals?.length
    ? {
        title: 'Metas financieras',
        fileName: 'metas',
        tables: [
          {
            title: 'Metas',
            currency: goals[0]!.currency,
            columns: [
              { label: 'Meta', type: 'text' },
              { label: 'Tipo', type: 'text' },
              { label: 'Estado', type: 'text' },
              { label: 'Fecha límite', type: 'date' },
              { label: 'Llevas', type: 'money' },
              { label: 'Objetivo', type: 'money' },
              { label: '% de avance', type: 'percent' },
            ],
            rows: goals.map((g) => ({
              currency: g.currency,
              cells: [
                g.name,
                typeLabel(goalTypeLabels, g.goal_type_id, g.type, GOAL_BEHAVIOR_LABELS),
                STATUS_LABELS[g.status] ?? g.status,
                g.target_date,
                g.current_amount,
                g.target_amount,
                g.progress_pct ?? 0,
              ],
            })),
          },
        ],
      }
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl">Metas financieras</h1>
        <div className="flex shrink-0 gap-2">
          {report && <ExportButton report={report} />}
          <Button asChild>
            <Link href="/app/metas/nueva">+ Nueva meta</Link>
          </Button>
        </div>
      </div>

      {overview && <DebtReport overview={overview} />}

      {!goals || goals.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full animate-empty-breathe bg-ff-green/10">
              <Target className="h-6 w-6 text-ff-green" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">
              Aún no tienes metas. Crea la primera — fondo de emergencia, un viaje, lo que sea que estés
              ahorrando.
            </p>
            <Button asChild size="sm" className="mt-1">
              <Link href="/app/metas/nueva">+ Nueva meta</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {goals.map((goal, i) => {
            const pct = Math.min(goal.progress_pct ?? 0, 100);
            const fmt = (n: number) =>
              new Intl.NumberFormat('es-SV', { style: 'currency', currency: goal.currency }).format(n);
            const meta = TYPE_META[goal.type] ?? TYPE_META.other!;
            const Icon = meta.icon;
            return (
              <Link key={goal.id} href={`/app/metas/${goal.id}`}>
                <Card
                  className="animate-fade-in-up transition-all duration-200 hover:-translate-y-0.5 hover:border-landing-terracotta/50 active:scale-[0.98] active:translate-y-0"
                  style={{ animationDelay: `${Math.min(i * 40, 400)}ms` }}
                >
                  <CardContent className="space-y-3 py-5">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] ${meta.tint} ${pct >= 90 && pct < 100 ? 'animate-target-pulse' : ''}`}
                      >
                        <Icon className={`h-5 w-5 ${meta.iconColor}`} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-medium">{goal.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {typeLabel(goalTypeLabels, goal.goal_type_id, goal.type, GOAL_BEHAVIOR_LABELS)} · {STATUS_LABELS[goal.status] ?? goal.status}
                        </p>
                      </div>
                    </div>

                    <div>
                      <p className="font-mono text-lg">{fmt(goal.current_amount)}</p>
                      <p className="text-xs text-muted-foreground">
                        de {fmt(goal.target_amount)}
                        {goal.target_date && ` · antes de ${goal.target_date}`}
                      </p>
                    </div>

                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full transition-all duration-700 ${pct >= 100 ? 'bg-ff-green' : 'bg-primary'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
