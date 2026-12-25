import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { AlertTriangle, CalendarClock, HandCoins } from 'lucide-react';
import { loadDebtOwnership } from '@/lib/debts/ownership';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { portalUrlLabel } from '@/lib/portal/portal-url';
import { LoansReport } from '@/components/panel/loans-report';
import { PeopleList } from '@/components/statements/people-list';
import { ViewTabs } from '@/components/view-tabs';
import { planLabel } from '@/lib/installments/terms';
import { loadLoanFacts } from '@/lib/loans/load-loan-facts';
import { ExportButton } from '@/components/export-button';
import { tableWithTotals, totalKpis } from '@/lib/reports/rows';
import type { Report } from '@/lib/reports/types';

const STATUS_LABELS: Record<string, string> = {
  active: 'Activo',
  paid: 'Pagado',
  written_off: 'Incobrable',
};

const TABS = [
  { value: 'lista', label: 'Lista', href: '/app/prestamos' },
  { value: 'personas', label: 'Por persona', href: '/app/prestamos?ver=personas' },
  { value: 'resumen', label: 'Por fuente', href: '/app/prestamos?ver=resumen' },
];

export default async function FamilyLoansPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string }>;
}) {
  const { ver } = await searchParams;
  const view = ver === 'resumen' || ver === 'personas' ? ver : 'lista';
  const grouped = view === 'resumen';
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [{ data: loans }, ownership, { data: cards }, { data: debts }] = await Promise.all([
    supabase
      .from('family_loans')
      .select('*')
      // La base también deja leer los préstamos donde el usuario es el deudor (portal): esos no son suyos.
      .eq('user_id', user!.id)
      .order('status', { ascending: true })
      .order('delivery_date', { ascending: false }),
    loadDebtOwnership(supabase),
    supabase.from('credit_cards').select('id, bank_name, card_name'),
    supabase.from('debts').select('id, name'),
  ]);
  const cardNames = new Map((cards ?? []).map((c) => [c.id, `${c.bank_name} ${c.card_name}`]));
  const debtNames = new Map((debts ?? []).map((d) => [d.id, d.name]));
  /** Con qué se hizo el préstamo: si fue con tarjeta o crédito, el usuario también lo debe. */
  const fundedWith = (loanId: string) => {
    const funding = ownership.funding(loanId);
    if (funding.type === 'card') return `Con tarjeta ${cardNames.get(funding.id) ?? ''}`.trim();
    if (funding.type === 'debt') return `Con el crédito ${debtNames.get(funding.id) ?? ''}`.trim();
    return 'Con tu dinero';
  };

  // Compras a cuotas que se prestaron: así se sabe que se pagan en varios pagos.
  const { data: plans } = await supabase
    .from('cc_installment_plans')
    .select('transaction_id, installments_count, interest_rate_annual')
    .neq('status', 'cancelled')
    .not('transaction_id', 'is', null);
  const planByPurchase = new Map((plans ?? []).map((p) => [p.transaction_id, p]));
  const installmentsOf = (loan: { transaction_id: string | null }) => {
    const plan = loan.transaction_id ? planByPurchase.get(loan.transaction_id) : undefined;
    return plan ? planLabel(plan) : null;
  };

  const groups = grouped && loans?.length ? await loadLoanFacts(supabase, loans) : [];

  const active = (loans ?? []).filter((l) => l.status === 'active');
  // Por moneda y según de dónde salió el dinero.
  const fmtMoney = (n: number, currency: string) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(n);
  const totalsBy = (keep: (loan: (typeof active)[number]) => boolean) => {
    const totals = new Map<string, number>();
    for (const l of active.filter(keep)) totals.set(l.currency, (totals.get(l.currency) ?? 0) + l.balance);
    return [...totals].map(([currency, amount]) => fmtMoney(amount, currency)).join(' + ');
  };
  const sources = [
    { label: 'Con tarjetas de crédito', total: totalsBy((l) => ownership.funding(l.id).type === 'card') },
    { label: 'Con créditos', total: totalsBy((l) => ownership.funding(l.id).type === 'debt') },
    { label: 'Con tu dinero', total: totalsBy((l) => ownership.funding(l.id).type === 'cash') },
  ].filter((source) => source.total !== '');
  const overdue = active.filter((l) => {
    if (!l.agreed_payment_date) return false;
    return new Date(l.agreed_payment_date) < new Date();
  });

  const buildReport = (): Report => {
    const table = tableWithTotals(
      {
        title: 'Préstamos',
        columns: [
          { label: 'Persona', type: 'text' },
          { label: 'Entregado', type: 'date' },
          { label: 'Fecha acordada', type: 'date' },
          { label: 'Fuente utilizada', type: 'text' },
          { label: 'Forma de pago', type: 'text' },
          { label: 'Estado', type: 'text' },
          { label: 'Prestado', type: 'money' },
          { label: 'Por cobrar', type: 'money' },
        ],
        rows: (loans ?? []).map((l) => ({
          currency: l.currency,
          cells: [
            l.person_name,
            l.delivery_date,
            l.agreed_payment_date,
            l.status === 'active' && ownership.complete ? fundedWith(l.id) : null,
            installmentsOf(l),
            overdue.includes(l) ? 'Vencido' : (STATUS_LABELS[l.status] ?? l.status),
            l.original_amount,
            l.status === 'active' ? l.balance : 0,
          ],
        })),
      },
      [6, 7],
    );
    return {
      title: 'Préstamos familiares',
      fileName: 'prestamos',
      kpis: [
        ...totalKpis('Total pendiente', table, 7),
        { label: 'Vencidos sin abonar', value: overdue.length, type: 'count' },
      ],
      tables: [table],
    };
  };
  const report = view === 'lista' && loans?.length ? buildReport() : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl">Préstamos Familiares</h1>
        <div className="flex shrink-0 gap-2">
          {report && <ExportButton report={report} />}
          <Button asChild>
            <Link href="/app/prestamos/nuevo">+ Nuevo préstamo</Link>
          </Button>
        </div>
      </div>

      {(loans ?? []).length > 0 && (
        <ViewTabs tabs={TABS} current={view} />
      )}
      {groups === null && (
        <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
          No se pudo cargar el resumen de préstamos. Recarga la página para intentarlo de nuevo.
        </p>
      )}
      {groups && groups.length > 0 && <LoansReport groups={groups} />}
      {view === 'personas' && (loans ?? []).length > 0 && <PeopleList />}

      {view === 'lista' && active.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Card className="animate-fade-in-up border-t-[3px] border-t-ff-yellow">
            <CardContent className="py-4">
              <p className="text-xs text-muted-foreground">Total pendiente</p>
              <p className="font-mono text-xl text-ff-yellow">
                {totalsBy(() => true)}
              </p>
              {ownership.complete && (
                <ul className="mt-3 space-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
                  {sources.map((source) => (
                    <li key={source.label} className="flex justify-between gap-3">
                      <span>{source.label}</span>
                      <span className="font-mono text-foreground">{source.total}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card
            className={`animate-fade-in-up border-t-[3px] ${overdue.length > 0 ? 'border-t-ff-red' : 'border-t-ff-green'}`}
            style={{ animationDelay: '40ms' }}
          >
            <CardContent className="py-4">
              <p className="text-xs text-muted-foreground">Vencidos sin abonar</p>
              <p className={`font-mono text-xl ${overdue.length > 0 ? 'text-ff-red' : 'text-ff-green'}`}>
                {overdue.length}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {!loans || loans.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full animate-empty-breathe bg-ff-yellow/10">
              <HandCoins className="h-6 w-6 text-ff-yellow" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">
              Aún no tienes préstamos registrados. Registra el primero cuando le prestes dinero a un
              familiar o amigo.
            </p>
            <Button asChild size="sm" className="mt-1">
              <Link href="/app/prestamos/nuevo">+ Nuevo préstamo</Link>
            </Button>
          </CardContent>
        </Card>
      ) : view !== 'lista' ? null : (
        <div className="animate-fade-in-up overflow-hidden rounded-xl border border-border bg-card">
          {loans.map((loan, i) => {
            const isOverdue =
              loan.status === 'active' && loan.agreed_payment_date && new Date(loan.agreed_payment_date) < new Date();
            const initial = loan.person_name.charAt(0).toUpperCase();
            return (
              <Link
                key={loan.id}
                href={`/app/prestamos/${loan.id}`}
                className={`flex items-center gap-3 px-4 py-3 transition-colors hover:bg-landing-terracotta/5 active:bg-landing-terracotta/10 ${
                  i > 0 ? 'border-t border-border' : ''
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-xs ${
                    isOverdue ? 'bg-ff-red/10 text-ff-red' : 'bg-ff-yellow/10 text-ff-yellow'
                  }`}
                >
                  {initial}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{loan.person_name}</p>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {loan.relationship ?? 'Sin relación especificada'} · {loan.delivery_date}
                    {isOverdue && (
                      <span className="flex items-center gap-1 rounded-full bg-ff-red/10 px-2 py-0.5 text-ff-red">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        vencido
                      </span>
                    )}
                  </p>
                  {loan.status === 'active' && ownership.complete && (
                    <p className="truncate text-xs text-muted-foreground">{fundedWith(loan.id)}</p>
                  )}
                  {installmentsOf(loan) && (
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                      <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {installmentsOf(loan)}
                    </span>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm">
                    {new Intl.NumberFormat('es-SV', { style: 'currency', currency: loan.currency }).format(
                      loan.balance,
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {STATUS_LABELS[loan.status] ?? loan.status} · de{' '}
                    {new Intl.NumberFormat('es-SV', { style: 'currency', currency: loan.currency }).format(
                      loan.original_amount,
                    )}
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
