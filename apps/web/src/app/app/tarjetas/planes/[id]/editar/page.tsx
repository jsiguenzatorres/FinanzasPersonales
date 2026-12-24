import { notFound } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@flowfinance/ui';
import { planStatusAt } from '@flowfinance/shared/utils';
import { CalendarClock } from 'lucide-react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchPlanById, todayIso } from '@/lib/installments/queries';
import { interestEditLock, planHasInterest } from '@/lib/installments/interest';
import { PlanEditForm } from './plan-edit-form';

export default async function EditInstallmentPlanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const plan = await fetchPlanById(supabase, id);
  // Un plan cancelado ya no se factura por cuotas; uno completado sí se puede corregir (si las fechas estaban mal).
  if (!plan || plan.status === 'cancelled') notFound();
  const finished = planStatusAt(plan, todayIso()) === 'completed';

  const [{ data: card }, { data: purchase }] = await Promise.all([
    supabase
      .from('credit_cards')
      .select('bank_name, card_name, currency')
      .eq('id', plan.card_id)
      .maybeSingle(),
    plan.transaction_id
      ? supabase
          .from('transactions')
          .select('transaction_date')
          .eq('id', plan.transaction_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  // Con intereses solo se edita antes de registrar el primero (esto también pone al día los de los cortes ya pasados).
  const withInterest = planHasInterest(plan);
  const lock = withInterest
    ? await interestEditLock(supabase, plan, todayIso())
    : { locked: false, posted: 0 };

  const currency = card?.currency ?? 'USD';
  const total = new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(
    plan.total_amount,
  );

  return (
    <div className="mx-auto max-w-md">
      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-landing-terracotta/10">
            <CalendarClock className="h-5 w-5 text-landing-terracotta" aria-hidden="true" />
          </div>
          <CardTitle>Editar cuotas</CardTitle>
          <CardDescription>
            {plan.description}
            {card ? ` · ${card.bank_name} ${card.card_name}` : ''} —{' '}
            {withInterest
              ? `capital ${total} al ${plan.interest_rate_annual} % anual. El capital no cambia`
              : `total ${total}. El total no cambia`}
            : solo cómo lo reparte el banco.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {finished && (
            <p className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
              Ya se facturaron todas las cuotas de este plan. Si el número de cuotas o el primer
              corte estaban mal anotados, corrígelos aquí: si todavía faltan cuotas con las fechas
              nuevas, el plan vuelve a quedar activo.
            </p>
          )}
          {lock.locked ? (
            <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
              {lock.posted > 0
                ? `Ya se registró el interés de ${lock.posted} ${lock.posted === 1 ? 'cuota' : 'cuotas'} en tu tarjeta (el banco las facturó), así que este plan ya no se puede editar: cambiarlo descuadraría lo que debes. `
                : 'No pudimos comprobar si este plan ya tiene intereses registrados; inténtalo de nuevo en un momento. '}
              Si el banco dejó de financiar la compra, cancela las cuotas desde Tarjetas; si te
              equivocaste al registrarla, elimina la compra y vuelve a registrarla (sus intereses
              registrados se eliminan junto con ella).
            </p>
          ) : (
            <PlanEditForm
              planId={plan.id}
              currency={currency}
              totalAmount={plan.total_amount}
              installmentsCount={plan.installments_count}
              installmentAmount={plan.installment_amount}
              interestRate={plan.interest_rate_annual}
              firstBillingDate={plan.first_billing_date}
              purchaseDate={purchase?.transaction_date ?? null}
              today={todayIso()}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
