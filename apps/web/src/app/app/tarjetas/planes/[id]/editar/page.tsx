import { notFound } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@flowfinance/ui';
import { planStatusAt } from '@flowfinance/shared/utils';
import { CalendarClock } from 'lucide-react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchPlanById, todayIso } from '@/lib/installments/queries';
import { planHasInterest } from '@/lib/installments/interest';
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
            {card ? ` · ${card.bank_name} ${card.card_name}` : ''} — total {total}. El total no
            cambia: solo cómo lo reparte el banco.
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
          {planHasInterest(plan) ? (
            <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
              Las cuotas con intereses ya tienen su calendario de capital e intereses, y el interés
              de cada cuota se registra en tu tarjeta cuando el banco la factura; por eso todavía no
              se pueden editar. Si el banco dejó de financiar la compra, cancela las cuotas desde
              Tarjetas; si te equivocaste al registrarla, elimina la compra y vuelve a registrarla
              (los intereses ya registrados se quedan, porque el banco ya los facturó).
            </p>
          ) : (
            <PlanEditForm
              planId={plan.id}
              currency={currency}
              totalAmount={plan.total_amount}
              installmentsCount={plan.installments_count}
              installmentAmount={plan.installment_amount}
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
