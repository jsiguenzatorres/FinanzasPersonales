import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button, Card, CardContent, Input, Label } from '@flowfinance/ui';
import { TrendingDown } from 'lucide-react';
import { LIABILITY_BEHAVIOR_LABELS } from '@flowfinance/shared/schemas';
import { ownershipOf, splitLike } from '@flowfinance/shared/utils';
import { OwnershipBadge, SplitBar, SplitLine } from '@/components/debts/ownership';
import { loadDebtOwnership } from '@/lib/debts/ownership';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogLabels, typeLabel } from '@/lib/catalogs/labels';
import {
  deleteDebtAction,
  createDebtPaymentAction,
  linkLoanToDebtAction,
  unlinkLoanFromDebtAction,
} from '@/lib/debts/actions';
import { ConfettiBurst } from '@/components/confetti-burst';
import { linkableLoans, pendingByCurrency } from '@/lib/debts/rules';

const STATUS_LABELS: Record<string, string> = {
  active: 'Activa',
  paid: 'Pagada',
  defaulted: 'En mora',
  restructured: 'Reestructurada',
  written_off: 'Incobrable',
};

export default async function DebtDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ celebrate?: string }>;
}) {
  const { id } = await params;
  const { celebrate } = await searchParams;
  const supabase = await createSupabaseServerClient();

  const { data: debt } = await supabase.from('debts').select('*').eq('id', id).single();
  if (!debt) notFound();
  const debtTypeLabels = await fetchCatalogLabels(supabase, 'liability_type');

  const [{ data: payments }, { data: fundedLoans }, { data: activeLoans }, ownership] = await Promise.all([
    supabase
      .from('debt_payments')
      .select('*')
      .eq('debt_id', id)
      .order('payment_date', { ascending: false }),
    // Préstamos familiares que se financiaron con esta deuda.
    supabase
      .from('family_loans')
      .select('id, person_name, balance, original_amount, currency, status')
      .eq('funded_by_debt_id', id)
      .order('delivery_date', { ascending: false }),
    // Préstamos activos que se pueden vincular a esta deuda (los que hoy usan otro crédito también: pasan a este).
    supabase
      .from('family_loans')
      .select('id, person_name, balance, original_amount, currency, status, funded_by_debt_id')
      .eq('status', 'active'),
    loadDebtOwnership(supabase),
  ]);
  const split = ownership.debt(debt);
  const pending = pendingByCurrency(fundedLoans ?? []);
  const candidates = debt.status === 'active' ? linkableLoans(activeLoans ?? [], id) : [];
  // Nombre del otro crédito que hoy financia a cada candidato, para que se vea qué se está cambiando.
  const otherDebtIds = [...new Set(candidates.map((l) => l.funded_by_debt_id).filter((d): d is string => !!d))];
  const { data: otherDebts } = otherDebtIds.length
    ? await supabase.from('debts').select('id, name').in('id', otherDebtIds)
    : { data: [] as { id: string; name: string }[] };
  const otherDebtName = new Map((otherDebts ?? []).map((d) => [d.id, d.name]));
  const money = (n: number, currency: string) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(n);

  const fmt = (n: number) => new Intl.NumberFormat('es-SV', { style: 'currency', currency: debt.currency }).format(n);
  const today = new Date().toISOString().slice(0, 10);
  const paidOff = debt.original_amount - debt.current_balance;
  const paidPct = debt.original_amount > 0 ? (paidOff / debt.original_amount) * 100 : 0;

  return (
    <div className="mx-auto max-w-md space-y-6">
      <ConfettiBurst active={celebrate === '1'} />

      <Link href="/app/deudas" className="text-sm text-muted-foreground hover:underline">
        ← Deudas
      </Link>


      <Card className="animate-fade-in-up">
        <CardContent className="space-y-3 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ff-red/10">
              <TrendingDown className="h-5 w-5 text-ff-red" aria-hidden="true" />
            </div>
            <div>
          <p className="text-sm text-muted-foreground">
            {debt.creditor} · {typeLabel(debtTypeLabels, debt.liability_type_id, debt.type, LIABILITY_BEHAVIOR_LABELS)} · {debt.interest_rate_annual}% anual
          </p>
          {debt.credit_reference && (
            <p className="text-xs text-muted-foreground">Referencia del crédito: {debt.credit_reference}</p>
          )}
          <p className="font-mono text-2xl text-ff-red">{fmt(debt.current_balance)}</p>
          <p className="text-xs text-muted-foreground">
            de {fmt(debt.original_amount)} · {STATUS_LABELS[debt.status] ?? debt.status}
            {debt.payoff_priority === 1 && debt.status === 'active' && (
              <span className="ml-1 text-ff-yellow">· próxima a atacar</span>
              )}
            </p>
            </div>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-ff-green" style={{ width: `${Math.min(paidPct, 100)}%` }} />
          </div>
          <p className="text-right text-xs text-muted-foreground">{paidPct.toFixed(0)}% pagado</p>

          {ownershipOf(split) !== 'own' && (
            <div className="space-y-2 rounded-lg bg-muted/60 px-3 py-2.5">
              <OwnershipBadge split={split} />
              <SplitBar split={split} />
              <SplitLine split={split} currency={debt.currency} />
              {debt.monthly_payment !== null && debt.monthly_payment > 0 && (
                <p className="text-xs text-muted-foreground">
                  De la cuota de {fmt(debt.monthly_payment)}, a familiares les corresponden{' '}
                  {fmt(splitLike(split, debt.monthly_payment).family)}.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Es de ellos lo que todavía te deben. Si ya te pagaron y aún no lo abonas aquí, esa parte
                cuenta como tuya.
              </p>
            </div>
          )}

          {debt.next_payment_date && (
            <p className="text-sm text-muted-foreground">
              Próximo pago: {debt.next_payment_date}
              {debt.next_payment_amount && ` · ${fmt(debt.next_payment_amount)}`}
            </p>
          )}
          {debt.notes && <p className="text-sm text-muted-foreground">{debt.notes}</p>}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/deudas/${id}/editar`}>Editar</Link>
            </Button>
            <form action={deleteDebtAction}>
              <input type="hidden" name="debt_id" value={id} />
              <Button type="submit" variant="ghost" size="sm" className="text-ff-red">
                Eliminar
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>

      {debt.status === 'active' && (
        <Card>
          <CardContent className="space-y-3 py-5">
            <p className="text-sm font-medium">Registrar abono</p>
            <p className="text-xs text-muted-foreground">
              El interés se estima automáticamente sobre el saldo actual — no necesitas calcularlo tú.
            </p>
            <form action={createDebtPaymentAction} className="grid grid-cols-2 gap-3">
              <input type="hidden" name="debt_id" value={id} />
              <div className="space-y-1.5">
                <Label htmlFor="amount">Monto</Label>
                <Input
                  id="amount"
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  defaultValue={debt.monthly_payment ?? undefined}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="payment_date">Fecha</Label>
                <Input id="payment_date" name="payment_date" type="date" required defaultValue={today} />
              </div>
              <Button type="submit" size="sm" className="col-span-2">
                Registrar abono
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {((fundedLoans && fundedLoans.length > 0) || candidates.length > 0) && (
        <Card>
          <CardContent className="space-y-2 py-5">
            <p className="text-sm font-medium">Préstamos familiares financiados con esta deuda</p>
            <p className="text-xs text-muted-foreground">
              Pediste este crédito para prestarlo. Tu patrimonio no cambia: la deuda y lo que te deben ya
              se cuentan cada uno por su lado.
            </p>
            {(fundedLoans ?? []).map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-2 text-sm">
                <Link href={`/app/prestamos/${l.id}`} className="flex flex-1 items-center justify-between hover:underline">
                  <span>
                    {l.person_name}
                    {l.status !== 'active' && (
                      <span className="text-muted-foreground">
                        {' '}
                        · {l.status === 'paid' ? 'pagado' : 'incobrable'}
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-ff-yellow">
                    {money(l.balance, l.currency)}{' '}
                    <span className="text-xs text-muted-foreground">de {money(l.original_amount, l.currency)}</span>
                  </span>
                </Link>
                <form action={unlinkLoanFromDebtAction}>
                  <input type="hidden" name="debt_id" value={id} />
                  <input type="hidden" name="loan_id" value={l.id} />
                  <Button
                    type="submit"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-muted-foreground"
                    aria-label={`Quitar a ${l.person_name} de este crédito`}
                  >
                    Quitar
                  </Button>
                </form>
              </div>
            ))}
            {pending.length > 0 && (
              <p className="border-t border-border pt-2 text-sm">
                Te falta cobrar por estos préstamos:{' '}
                <span className="font-mono text-ff-yellow">
                  {pending.map((p) => money(p.amount, p.currency)).join(' + ')}
                </span>
              </p>
            )}

            {candidates.length > 0 && (
              <form action={linkLoanToDebtAction} className="space-y-2 border-t border-border pt-3">
                <input type="hidden" name="debt_id" value={id} />
                <Label htmlFor="loan_id">Vincular un préstamo a este crédito</Label>
                <select
                  id="loan_id"
                  name="loan_id"
                  required
                  defaultValue=""
                  className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="" disabled>
                    Elige un préstamo
                  </option>
                  {candidates.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.person_name} · {money(l.balance, l.currency)}
                      {l.funded_by_debt_id
                        ? ` · hoy con «${otherDebtName.get(l.funded_by_debt_id) ?? 'otro crédito'}»`
                        : ''}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  Si el préstamo ya estaba vinculado a otro crédito, pasa a este.
                </p>
                <Button type="submit" variant="outline" size="sm">
                  Vincular préstamo
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      {payments && payments.length > 0 && (
        <Card>
          <CardContent className="space-y-2 py-5">
            <p className="text-sm font-medium">Historial de abonos</p>
            {payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  {p.payment_date}
                  {p.is_extra && <span className="text-ff-green"> · extra</span>}
                </span>
                <span className="font-mono text-ff-green">{fmt(p.amount)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Button asChild variant="outline" className="w-full">
        <Link href="/app/deudas">Volver</Link>
      </Button>
    </div>
  );
}
