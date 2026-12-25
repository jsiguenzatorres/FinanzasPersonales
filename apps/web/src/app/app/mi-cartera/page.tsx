import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { BadgePercent } from 'lucide-react';
import { ExportButton } from '@/components/export-button';
import { tableWithTotals, totalKpis } from '@/lib/reports/rows';
import type { Report } from '@/lib/reports/types';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { portalUrlLabel } from '@/lib/portal/portal-url';
import { PlusNotice } from '@/components/plus/plus-notice';
import { isPlusLocked } from '@/lib/plans/access';

const STATUS_LABELS: Record<string, string> = {
  active: 'Activo',
  paid: 'Pagado',
  defaulted: 'En mora',
  restructured: 'Reestructurado',
  written_off: 'Incobrable',
};

const STATUS_TINT: Record<string, string> = {
  active: 'bg-ff-yellow/10 text-ff-yellow',
  paid: 'bg-ff-green/10 text-ff-green',
  defaulted: 'bg-ff-red/10 text-ff-red',
  restructured: 'bg-ff-blue/10 text-ff-blue',
  written_off: 'bg-muted text-muted-foreground',
};

export default async function LoanPortfolioPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: loans } = await supabase
    .from('loan_portfolio')
    .select('*')
    // La base también deja leer los préstamos donde el usuario es el deudor (portal): esos no son suyos.
    .eq('user_id', user!.id)
    .is('deleted_at', null)
    .order('status', { ascending: true })
    .order('start_date', { ascending: false });

  const locked = await isPlusLocked(supabase);

  const active = (loans ?? []).filter((l) => l.status === 'active');
  const totalPending = active.reduce((sum, l) => sum + l.balance_pending, 0);

  const buildReport = (rows: NonNullable<typeof loans>): Report => {
    const table = tableWithTotals(
      {
        title: 'Préstamos con interés',
        columns: [
          { label: 'Persona', type: 'text' },
          { label: 'Interés mensual', type: 'text' },
          { label: 'Plazo', type: 'text' },
          { label: 'Estado', type: 'text' },
          { label: 'Total a cobrar', type: 'money' },
          { label: 'Pendiente', type: 'money' },
        ],
        rows: rows.map((l) => ({
          currency: l.currency,
          cells: [
            l.borrower_name,
            `${l.interest_rate_monthly} %`,
            `${l.term_months} meses`,
            STATUS_LABELS[l.status] ?? l.status,
            l.total_to_collect,
            l.balance_pending,
          ],
        })),
      },
      [4, 5],
    );
    return {
      title: 'Préstamos con interés',
      fileName: 'mi-cartera',
      kpis: totalKpis('Pendiente de cobrar', table, 5),
      tables: [table],
    };
  };
  const report = loans?.length ? buildReport(loans) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl">Préstamos con interés</h1>
        <div className="flex shrink-0 gap-2">
          {report && <ExportButton report={report} />}
          {!locked && (
            <Button asChild>
              <Link href="/app/mi-cartera/nuevo">+ Nuevo préstamo</Link>
            </Button>
          )}
        </div>
      </div>

      {locked && <PlusNotice />}

      {active.length > 0 && (
        <Card className="animate-fade-in-up border-t-[3px] border-t-ff-yellow">
          <CardContent className="py-5 text-center">
            <p className="text-sm text-muted-foreground">Total pendiente de cobrar</p>
            <p className="font-mono text-xl text-ff-yellow">
              {new Intl.NumberFormat('es-SV', { style: 'currency', currency: 'USD' }).format(totalPending)}
            </p>
          </CardContent>
        </Card>
      )}

      {!loans || loans.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full animate-empty-breathe bg-ff-yellow/10">
              <BadgePercent className="h-6 w-6 text-ff-yellow" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">
              Aún no tienes préstamos con interés registrados. A diferencia de Préstamos Familiares,
              este módulo es para dinero que prestas cobrando interés.
            </p>
            {!locked && (
              <Button asChild size="sm" className="mt-1">
                <Link href="/app/mi-cartera/nuevo">+ Nuevo préstamo</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="animate-fade-in-up overflow-hidden rounded-xl border border-border bg-card">
          {loans.map((loan, i) => {
            const fmt = (n: number) =>
              new Intl.NumberFormat('es-SV', { style: 'currency', currency: loan.currency }).format(n);
            const tint = STATUS_TINT[loan.status] ?? STATUS_TINT.active!;
            const initial = loan.borrower_name.charAt(0).toUpperCase();
            return (
              <Link
                key={loan.id}
                href={`/app/mi-cartera/${loan.id}`}
                className={`flex items-center gap-3 px-4 py-3 transition-colors hover:bg-landing-terracotta/5 active:bg-landing-terracotta/10 ${
                  i > 0 ? 'border-t border-border' : ''
                }`}
              >
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-xs ${tint}`}>
                  {initial}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{loan.borrower_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {loan.interest_rate_monthly}% mensual · {loan.term_months} meses
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm">{fmt(loan.balance_pending)}</p>
                  <p className="text-xs text-muted-foreground">
                    {STATUS_LABELS[loan.status] ?? loan.status} · de {fmt(loan.total_to_collect ?? 0)}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {(loans ?? []).length > 0 && (
        <p className="text-center text-xs text-muted-foreground">
          Comparte{' '}
          <span className="font-mono">{portalUrlLabel()}</span> con tus deudores para que consulten
          su estado de cuenta.
        </p>
      )}
    </div>
  );
}
