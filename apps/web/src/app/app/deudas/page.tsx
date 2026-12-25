import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { TrendingDown, Flame, CheckCircle2 } from 'lucide-react';
import { LIABILITY_BEHAVIOR_LABELS } from '@flowfinance/shared/schemas';
import { ownershipOf, scopedAmount } from '@flowfinance/shared/utils';
import {
  OwnershipBadge,
  OwnershipSummary,
  ScopeTabs,
} from '@/components/debts/ownership';
import { loadDebtOwnership, splitsByCurrency } from '@/lib/debts/ownership';
import { SCOPE_LABELS, parseScope } from '@/lib/debts/scope';
import { ExportButton } from '@/components/export-button';
import { tableWithTotals, totalKpis } from '@/lib/reports/rows';
import type { Report } from '@/lib/reports/types';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogLabels, typeLabel } from '@/lib/catalogs/labels';

const STATUS_LABELS: Record<string, string> = {
  active: 'Activa',
  paid: 'Pagada',
  defaulted: 'En mora',
  restructured: 'Reestructurada',
  written_off: 'Incobrable',
};

const TOOLS = [
  {
    href: '/app/deudas/estrategia',
    title: 'Estrategia de pago',
    help: 'Bola de nieve o avalancha',
    action: 'Ver simulador',
  },
  {
    href: '/app/deudas/compromisos',
    title: 'Cuotas comprometidas',
    help: 'Cuánto debes cada mes y cuándo se libera',
    action: 'Ver meses',
  },
  {
    href: '/app/deudas/compromisos?ver=intereses',
    title: 'Costo de los intereses',
    help: 'Lo que pagas y lo que ahorras con tasa cero',
    action: 'Ver costo',
  },
];

export default async function DebtsPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; de?: string }>;
}) {
  const { message, de } = await searchParams;
  const scope = parseScope(de);
  const supabase = await createSupabaseServerClient();
  const { data: debts } = await supabase
    .from('debts')
    .select('*')
    .is('deleted_at', null)
    .order('status', { ascending: true })
    .order('payoff_priority', { ascending: true, nullsFirst: false });
  const [debtTypeLabels, ownership] = await Promise.all([
    fetchCatalogLabels(supabase, 'liability_type'),
    loadDebtOwnership(supabase),
  ]);

  const active = (debts ?? []).filter((d) => d.status === 'active');
  const splits = new Map((debts ?? []).map((d) => [d.id, ownership.debt(d)]));
  const totals = splitsByCurrency(
    active.map((d) => ({ currency: d.currency, split: splits.get(d.id)! })),
  );
  const hasFamily = totals.some(({ split }) => split.family > 0);
  // Una deuda compartida aparece en las dos vistas, en cada una con su parte.
  const shown = (debts ?? []).filter(
    (d) =>
      scope === 'all' ||
      ownershipOf(splits.get(d.id)!) === 'mixed' ||
      ownershipOf(splits.get(d.id)!) === scope,
  );

  const buildReport = (): Report => {
    const table = tableWithTotals(
      {
        title: 'Deudas',
        columns: [
          { label: 'Deuda', type: 'text' },
          { label: 'Acreedor', type: 'text' },
          { label: 'Tipo', type: 'text' },
          { label: 'Tasa anual', type: 'text' },
          { label: 'Estado', type: 'text' },
          { label: 'Para', type: 'text' },
          { label: 'Monto original', type: 'money' },
          { label: 'Saldo', type: 'money' },
        ],
        rows: shown.map((d) => {
          const split = splits.get(d.id)!;
          return {
            currency: d.currency,
            cells: [
              d.name,
              d.creditor,
              typeLabel(debtTypeLabels, d.liability_type_id, d.type, LIABILITY_BEHAVIOR_LABELS),
              `${d.interest_rate_annual} %`,
              STATUS_LABELS[d.status] ?? d.status,
              ownershipOf(split) === 'own' ? 'Propia' : split.people.map((p) => p.name).join(', '),
              d.original_amount,
              scopedAmount(split, scope),
            ],
          };
        }),
      },
      [6, 7],
    );
    return {
      title: 'Deudas',
      fileName: 'deudas',
      subtitle: hasFamily ? SCOPE_LABELS[scope] : undefined,
      kpis: totalKpis('Saldo', table, 7),
      tables: [table],
    };
  };
  const report = shown.length > 0 ? buildReport() : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl">Deudas</h1>
        <div className="flex shrink-0 gap-2">
          {report && <ExportButton report={report} />}
          <Button asChild>
            <Link href="/app/deudas/nueva">+ Nueva deuda</Link>
          </Button>
        </div>
      </div>

      {message && (
        <p className="flex items-center gap-2 rounded-xl border border-ff-green/25 bg-ff-green/10 px-4 py-3 text-sm text-ff-green">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {message}
        </p>
      )}

      {active.length > 0 && (
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <OwnershipSummary title="Total que debes" groups={totals} complete={ownership.complete}>
            {!hasFamily && ownership.complete && (
              <p className="text-xs text-muted-foreground">
                ¿Alguna es para un familiar o amigo? Ábrela y vincula su préstamo para verla aparte.
              </p>
            )}
          </OwnershipSummary>
          <Card className="animate-fade-in-up border-t-[3px] border-t-ff-orange" style={{ animationDelay: '40ms' }}>
            <CardContent className="divide-y divide-border py-1">
              {TOOLS.map((tool) => (
                <div key={tool.href} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-xs text-muted-foreground">{tool.title}</p>
                    <p className="text-sm">{tool.help}</p>
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <Link href={tool.href}>{tool.action}</Link>
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {(hasFamily || scope !== 'all') && <ScopeTabs path="/app/deudas" scope={scope} />}

      {!debts || debts.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full animate-empty-breathe bg-ff-red/10">
              <TrendingDown className="h-6 w-6 text-ff-red" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">
              Aún no tienes deudas registradas. No incluyas tarjetas de crédito aquí — esas ya se
              trackean en el módulo Tarjetas.
            </p>
            <Button asChild size="sm" className="mt-1">
              <Link href="/app/deudas/nueva">+ Nueva deuda</Link>
            </Button>
          </CardContent>
        </Card>
      ) : shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {scope === 'family'
            ? 'No tienes deudas adquiridas para familiares o amigos.'
            : 'No tienes deudas propias.'}
        </p>
      ) : (
        <div className="animate-fade-in-up overflow-hidden rounded-xl border border-border bg-card">
          {shown.map((debt, i) => {
            const split = splits.get(debt.id)!;
            const fmt = (n: number) =>
              new Intl.NumberFormat('es-SV', { style: 'currency', currency: debt.currency }).format(n);
            const isNext = debt.payoff_priority === 1 && debt.status === 'active';
            return (
              <Link
                key={debt.id}
                href={`/app/deudas/${debt.id}`}
                className={`flex items-center gap-3 px-4 py-3 transition-colors hover:bg-landing-terracotta/5 active:bg-landing-terracotta/10 ${
                  i > 0 ? 'border-t border-border' : ''
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                    isNext ? 'bg-ff-orange/10' : 'bg-ff-red/10'
                  }`}
                >
                  {isNext ? (
                    <Flame className="h-4 w-4 text-ff-orange" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="h-4 w-4 text-ff-red" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {debt.name}
                    {isNext && (
                      <span className="ml-2 rounded-full bg-ff-orange/10 px-2 py-0.5 text-xs text-ff-orange">
                        próxima a atacar
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {debt.creditor}
                    {debt.credit_reference ? ` (ref. ${debt.credit_reference})` : ''} ·{' '}
                    {typeLabel(debtTypeLabels, debt.liability_type_id, debt.type, LIABILITY_BEHAVIOR_LABELS)} · {debt.interest_rate_annual}% anual
                  </p>
                  <OwnershipBadge split={split} />
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm">{fmt(scopedAmount(split, scope))}</p>
                  <p className="text-xs text-muted-foreground">
                    {scope !== 'all' && ownershipOf(split) === 'mixed'
                      ? `parte de ${fmt(debt.current_balance)}`
                      : `${STATUS_LABELS[debt.status] ?? debt.status} · de ${fmt(debt.original_amount)}`}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
