import Link from 'next/link';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@flowfinance/ui';
import { PieChart, Target } from 'lucide-react';
import { ExportButton } from '@/components/export-button';
import { tableWithTotals } from '@/lib/reports/rows';
import type { Report } from '@/lib/reports/types';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { postDueRepeats } from '@/lib/repeats/post';
import { copyPreviousBudgetAction, deleteBudgetAction } from '@/lib/budgets/actions';
import { previousBudget } from '@/lib/budgets/create';
import { loadCarryOption, monthName } from '@/lib/budgets/carry';
import { rolloverTotal, syncRollover } from '@/lib/budgets/rollover';
import { SubmitButton } from '@/components/submit-button';
import { SpendingByCategoryChart } from '@/components/spending-by-category-chart';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';
import { periodEnd, periodOf, todayIn } from '@flowfinance/shared/utils';

const STATUS_COLOR: Record<string, string> = {
  on_track: 'bg-ff-green',
  warning: 'bg-ff-yellow',
  over: 'bg-ff-red',
};

const STATUS_TINT: Record<string, string> = {
  on_track: 'bg-ff-green/10',
  warning: 'bg-ff-yellow/10',
  over: 'bg-ff-red/10',
};

const MODE_LABELS: Record<string, string> = {
  zero_based: 'Zero-Based',
  flexible: 'Flexible',
  '50_30_20': '50/30/20',
};

export default async function BudgetPage() {
  const supabase = await createSupabaseServerClient();
  const today = todayIn(null);
  await postDueRepeats(supabase, today);

  const { data: budget } = await supabase
    .from('budgets')
    .select('*')
    .lte('period_start', today)
    .gte('period_end', today)
    .is('collab_space_id', null)
    .order('period_start', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!budget) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const previous = user ? await previousBudget(supabase, user.id, periodOf(today, 'month').from) : null;
    const previousMonth = previous ? monthName(previous.period_start) : '';
    const carry =
      user && previous
        ? await loadCarryOption(
            supabase,
            user.id,
            periodOf(today, 'month').from,
            previous.currency,
            previous.rollover_unspent,
          )
        : null;
    const carryTotal = Object.values(carry?.byCategory ?? {}).reduce((sum, amount) => sum + amount, 0);
    const previousTotal = previous?.lines.reduce((sum, line) => sum + line.allocated_amount, 0) ?? 0;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl">Presupuesto</h1>
          <Button asChild>
            <Link href="/app/presupuesto/nuevo">+ Crear presupuesto</Link>
          </Button>
        </div>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full animate-empty-breathe bg-ff-blue/10">
              <Target className="h-6 w-6 text-ff-blue" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">No tienes un presupuesto activo para este mes.</p>
            {previous ? (
              <>
                <p className="text-sm text-muted-foreground">
                  El de {previousMonth} tenía{' '}
                  {new Intl.NumberFormat('es-SV', { style: 'currency', currency: previous.currency }).format(previousTotal)}{' '}
                  en {previous.lines.length} {previous.lines.length === 1 ? 'categoría' : 'categorías'}.
                </p>
                <form action={copyPreviousBudgetAction} className="flex flex-col items-center gap-3">
                  {carry && (
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="rollover_unspent" className="h-4 w-4" defaultChecked={carry.checked} />
                      <span>
                        Sumar lo que sobró:{' '}
                        <span>
                          {new Intl.NumberFormat('es-SV', { style: 'currency', currency: previous.currency }).format(
                            carryTotal,
                          )}
                        </span>
                      </span>
                    </label>
                  )}
                  <SubmitButton size="sm">Usar el de {previousMonth}</SubmitButton>
                </form>
                <Button asChild size="sm" variant="outline">
                  <Link href="/app/presupuesto/nuevo">Crear uno distinto</Link>
                </Button>
              </>
            ) : (
              <Button asChild size="sm" className="mt-1">
                <Link href="/app/presupuesto/nuevo">+ Crear presupuesto</Link>
              </Button>
            )}
          </CardContent>
        </Card>
        <Link
        href="/app/presupuesto/limites"
        className="inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-4"
      >
        Límites por tarjeta o cuenta
      </Link>
      </div>
    );
  }

  // Un gasto atrasado del mes pasado cambia lo que sobró. Con la opción apagada, deja todo en cero.
  await syncRollover(supabase, budget);

  const [{ data: budgetCategories }, { data: allCategories }, names] = await Promise.all([
    supabase
      .from('budget_categories')
      .select('*')
      .eq('budget_id', budget.id)
      .order('allocated_amount', { ascending: false }),
    supabase.from('categories').select('id, name, icon, color'),
    fetchCategoryNameOverrides(supabase),
  ]);

  const categoryMap = new Map(applyCategoryNames(allCategories ?? [], names).map((c) => [c.id, c]));
  const categories = budgetCategories ?? [];

  const totalSpent = categories.reduce((sum, c) => sum + c.spent_amount, 0);
  // El límite es lo asignado este mes más lo que sobró del anterior.
  const carried = rolloverTotal(categories);
  const totalLimit = budget.total_allocated + carried;
  const executionPct = totalLimit > 0 ? (totalSpent / totalLimit) * 100 : 0;

  const dayOfMonth = Number(today.slice(8));
  const daysInMonth = Number(periodEnd(today, 'month').slice(8));

  const greenCount = categories.filter((c) => c.status === 'on_track').length;
  const yellowCount = categories.filter((c) => c.status === 'warning').length;
  const redCount = categories.filter((c) => c.status === 'over').length;

  const fmt = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency: budget.currency }).format(n);

  const report: Report = {
    title: 'Presupuesto',
    fileName: 'presupuesto',
    subtitle: `Modo ${MODE_LABELS[budget.mode] ?? budget.mode} · ${budget.period_start} a ${budget.period_end}`,
    kpis: [
      { label: 'Presupuestado', value: budget.total_allocated, type: 'money', currency: budget.currency },
      ...(carried > 0
        ? [{ label: 'Del mes pasado', value: carried, type: 'money' as const, currency: budget.currency }]
        : []),
      { label: 'Gastado', value: totalSpent, type: 'money', currency: budget.currency },
      { label: 'Ejecutado', value: executionPct, type: 'percent' },
    ],
    tables: [
      tableWithTotals(
        {
          title: 'Categorías',
          currency: budget.currency,
          columns: [
            { label: 'Categoría', type: 'text' },
            { label: 'Asignado', type: 'money' },
            { label: 'Del mes pasado', type: 'money' },
            { label: 'Gastado', type: 'money' },
            { label: 'Disponible', type: 'money' },
            { label: '% usado', type: 'percent' },
          ],
          rows: categories.map((bc) => ({
            cells: [
              categoryMap.get(bc.category_id)?.name ?? 'Categoría',
              bc.allocated_amount,
              bc.rollover_amount,
              bc.spent_amount,
              bc.allocated_amount + bc.rollover_amount - bc.spent_amount,
              bc.allocated_amount + bc.rollover_amount > 0
                ? (bc.spent_amount / (bc.allocated_amount + bc.rollover_amount)) * 100
                : null,
            ],
          })),
        },
        [1, 2, 3, 4],
      ),
    ],
  };

  const chartData = categories.map((bc) => {
    const cat = categoryMap.get(bc.category_id);
    return {
      id: bc.category_id,
      name: cat?.name ?? 'Categoría',
      icon: cat?.icon ?? '●',
      color: cat?.color ?? '#8884d8',
      value: bc.spent_amount,
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Presupuesto</h1>
          <p className="text-sm text-muted-foreground">
            Modo {MODE_LABELS[budget.mode] ?? budget.mode} · {budget.period_start} a {budget.period_end}
          </p>
          <Link
            href="/app/presupuesto/limites"
            className="inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-4"
          >
            Límites por tarjeta o cuenta
          </Link>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {categories.length > 0 && <ExportButton report={report} />}
          <Button asChild variant="outline" size="sm">
            <Link href={`/app/presupuesto/${budget.id}/editar`}>Editar</Link>
          </Button>
          <form action={deleteBudgetAction}>
            <input type="hidden" name="budget_id" value={budget.id} />
            <Button type="submit" variant="ghost" size="sm" className="text-ff-red">
              Eliminar
            </Button>
          </form>
        </div>
      </div>

      <Card className="animate-fade-in-up">
        <CardContent className="py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] ${
                  executionPct >= 100 ? 'bg-ff-red/10' : executionPct >= 80 ? 'bg-ff-yellow/10' : 'bg-ff-green/10'
                }`}
              >
                <PieChart
                  className={`h-5 w-5 animate-bar-breathe ${
                    executionPct >= 100 ? 'text-ff-red' : executionPct >= 80 ? 'text-ff-yellow' : 'text-ff-green'
                  }`}
                  aria-hidden="true"
                />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Ejecutado</p>
                <p className="font-mono text-2xl">
                  {fmt(totalSpent)}{' '}
                  <span className="text-sm text-muted-foreground">/ {fmt(totalLimit)}</span>
                </p>
                {carried > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Incluye <span>{fmt(carried)}</span> que sobró del mes pasado
                  </p>
                )}
              </div>
            </div>
            <p
              className={`font-mono text-3xl ${
                executionPct >= 100
                  ? 'text-ff-red'
                  : executionPct >= 80
                    ? 'text-ff-yellow'
                    : 'text-ff-green'
              }`}
            >
              {executionPct.toFixed(0)}%
            </p>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full transition-all duration-700 ${
                executionPct >= 100 ? 'bg-ff-red' : executionPct >= 80 ? 'bg-ff-yellow' : 'bg-ff-green'
              }`}
              style={{ width: `${Math.min(executionPct, 100)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Día {dayOfMonth} de {daysInMonth} · {greenCount} verdes · {yellowCount} amarillas · {redCount}{' '}
            rojas
          </p>
        </CardContent>
      </Card>

      {categories.length > 0 && (
        <Card className="animate-fade-in-up">
          <CardHeader>
            <CardTitle className="text-base">Gastos por categoría</CardTitle>
          </CardHeader>
          <CardContent>
            <SpendingByCategoryChart data={chartData} currency={budget.currency} />
          </CardContent>
        </Card>
      )}

      {categories.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground">
          Este presupuesto no tiene categorías asignadas.
        </p>
      ) : (
        <div className="animate-fade-in-up overflow-hidden rounded-xl border border-border bg-card">
          {categories.map((bc, i) => {
            const cat = categoryMap.get(bc.category_id);
            const limit = bc.allocated_amount + bc.rollover_amount;
            const pct = limit > 0 ? (bc.spent_amount / limit) * 100 : 0;
            const status = bc.status ?? 'on_track';
            return (
              <div key={bc.id} className={`px-4 py-3 ${i > 0 ? 'border-t border-border' : ''}`}>
                <div className="flex items-center gap-3">
                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm ${STATUS_TINT[status]}`}>
                    {cat?.icon ?? '●'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{cat?.name ?? 'Categoría'}</p>
                    {bc.rollover_amount > 0 && (
                      <p className="text-xs text-muted-foreground">
                        Incluye <span>{fmt(bc.rollover_amount)}</span> del mes pasado
                      </p>
                    )}
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full transition-all duration-700 ${STATUS_COLOR[status]}`}
                        style={{ width: `${Math.min(pct, 100)}%` }}
                      />
                    </div>
                  </div>
                  <p className="shrink-0 font-mono text-sm">
                    {fmt(bc.spent_amount)} / {fmt(limit)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
