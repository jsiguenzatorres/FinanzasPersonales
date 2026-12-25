import { redirect } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle, Button } from '@flowfinance/ui';
import { HandCoins, BadgePercent, CheckCircle2 } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { deletePortalAccessAction, portalSignOutAction } from '@/lib/portal/actions';
import { parsePortalStatement } from '@/lib/portal/statement';
import { LegalLinks } from '@/components/legal/legal-links';

const FAMILY_STATUS_LABELS: Record<string, string> = {
  active: 'Pendiente',
  paid: 'Pagado',
  written_off: 'Condonado',
};

const PORTFOLIO_STATUS_LABELS: Record<string, string> = {
  active: 'Pendiente',
  paid: 'Pagado',
  defaulted: 'En mora',
  restructured: 'Reestructurado',
  written_off: 'Incobrable',
};

function fmtMoney(amount: number, currency: string) {
  return new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(amount);
}

function fmtDate(date: string | null) {
  if (!date) return '—';
  return new Date(`${date}T00:00:00`).toLocaleDateString('es-SV', { dateStyle: 'medium' });
}

export default async function PortalDashboardPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) redirect('/portal');
  const email = user.email;

  // Todo el estado de cuenta sale de una función de la base que devuelve solo los
  // campos que se muestran aquí (ver migración 20261223120100). El deudor ya no
  // puede leer las tablas de préstamos ni el perfil de quien le prestó.
  const [{ data: rawStatement }, { data: profile }] = await Promise.all([
    supabase.rpc('portal_get_statement'),
    // Quien también tiene cuenta en la app la elimina desde Configuración.
    supabase.from('users').select('id').eq('id', user.id).maybeSingle(),
  ]);
  const statement = parsePortalStatement(rawStatement);

  const allFamily = statement.family_loans;
  const allPortfolio = statement.portfolio_loans;
  const pendingFamily = allFamily.filter((l) => l.status === 'active');
  const closedFamily = allFamily.filter((l) => l.status !== 'active');
  const pendingPortfolio = allPortfolio.filter((l) => l.status === 'active' || l.status === 'defaulted');
  const closedPortfolio = allPortfolio.filter((l) => l.status !== 'active' && l.status !== 'defaulted');

  const hasAnyLoan = allFamily.length > 0 || allPortfolio.length > 0;

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl">Tu estado de cuenta</h1>
          <p className="text-sm text-muted-foreground">{email}</p>
        </div>
        <form action={portalSignOutAction}>
          <Button type="submit" variant="ghost" size="sm">
            Cerrar sesión
          </Button>
        </form>
      </div>

      {!hasAnyLoan && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No encontramos préstamos registrados con este correo.
          </CardContent>
        </Card>
      )}

      {pendingFamily.length > 0 && (
        <section className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">Préstamos pendientes</p>
          {pendingFamily.map((loan) => (
            <Card key={loan.id} className="animate-fade-in-up">
              <CardHeader className="flex-row items-center gap-3 space-y-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-ff-yellow/10">
                  <HandCoins className="h-5 w-5 text-ff-yellow" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-base">{loan.lender_name}</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Entregado {fmtDate(loan.delivery_date)}
                    {loan.agreed_payment_date && ` · vence ${fmtDate(loan.agreed_payment_date)}`}
                  </p>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 pt-0">
                <div className="flex items-baseline justify-between">
                  <p className="font-mono text-xl">{fmtMoney(loan.balance, loan.currency)}</p>
                  <p className="text-xs text-muted-foreground">de {fmtMoney(loan.original_amount, loan.currency)}</p>
                </div>
                {loan.payments.length > 0 && (
                  <div className="space-y-1 border-t border-border pt-3">
                    <p className="text-xs font-medium text-muted-foreground">Pagos</p>
                    {loan.payments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">{fmtDate(p.paid_at)}</span>
                        <span className="font-mono">{fmtMoney(p.amount, loan.currency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      {pendingPortfolio.length > 0 && (
        <section className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">Préstamos con interés pendientes</p>
          {pendingPortfolio.map((loan) => (
            <Card key={loan.id} className="animate-fade-in-up">
              <CardHeader className="flex-row items-center gap-3 space-y-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-ff-yellow/10">
                  <BadgePercent className="h-5 w-5 text-ff-yellow" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-base">{loan.lender_name}</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {loan.interest_rate_monthly}% mensual ({loan.interest_type === 'compound' ? 'compuesto' : 'simple'}) ·{' '}
                    {loan.term_months} meses · cobro día {loan.payment_day}
                  </p>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 pt-0">
                <div className="flex items-baseline justify-between">
                  <p className="font-mono text-xl">{fmtMoney(loan.balance_pending, loan.currency)}</p>
                  <p className="text-xs text-muted-foreground">
                    cuota {fmtMoney(loan.monthly_payment ?? 0, loan.currency)}
                  </p>
                </div>
                {loan.payments.length > 0 && (
                  <div className="space-y-1 border-t border-border pt-3">
                    <p className="text-xs font-medium text-muted-foreground">Pagos</p>
                    {loan.payments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">
                          {fmtDate(p.payment_date)}
                          {p.installment_number && ` · cuota #${p.installment_number}`}
                        </span>
                        <span className="font-mono">{fmtMoney(p.amount, loan.currency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      {(closedFamily.length > 0 || closedPortfolio.length > 0) && (
        <section className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">Historial cerrado</p>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {[...closedFamily.map((l) => ({ ...l, kind: 'family' as const })), ...closedPortfolio.map((l) => ({ ...l, kind: 'portfolio' as const }))].map(
              (loan, i) => (
                <div key={loan.id} className={`flex items-center gap-3 px-4 py-3 ${i > 0 ? 'border-t border-border' : ''}`}>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ff-green/10">
                    <CheckCircle2 className="h-4 w-4 text-ff-green" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{loan.lender_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {loan.kind === 'family'
                        ? (FAMILY_STATUS_LABELS[loan.status] ?? loan.status)
                        : (PORTFOLIO_STATUS_LABELS[loan.status] ?? loan.status)}
                    </p>
                  </div>
                  <p className="shrink-0 font-mono text-sm text-muted-foreground">
                    {fmtMoney(loan.kind === 'family' ? loan.original_amount : loan.principal, loan.currency)}
                  </p>
                </div>
              ),
            )}
          </div>
        </section>
      )}

      {!profile && (
        <details className="rounded-xl border border-border bg-card px-4">
          <summary className="flex min-h-12 cursor-pointer items-center text-sm text-muted-foreground">
            Eliminar mi acceso
          </summary>
          <div className="space-y-3 pb-4 text-sm text-muted-foreground">
            <p>
              Borramos tu correo de nuestros accesos y cerramos tu sesión. Los préstamos siguen en la cuenta de quien los registró: si
              quieres que corrija o borre tus datos, pídeselo a esa persona.
            </p>
            <p>Si después quieres consultar tu saldo, puedes pedir un enlace nuevo.</p>
            <form action={deletePortalAccessAction}>
              <SubmitButton variant="destructive">Eliminar mi acceso</SubmitButton>
            </form>
          </div>
        </details>
      )}

      <LegalLinks className="text-center text-xs text-muted-foreground" />
    </div>
  );
}
