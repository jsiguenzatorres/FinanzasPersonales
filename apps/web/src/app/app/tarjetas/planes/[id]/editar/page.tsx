import { notFound } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@flowfinance/ui';
import { CalendarClock } from 'lucide-react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchPlanById, todayIso } from '@/lib/installments/queries';
import { PlanEditForm } from './plan-edit-form';

export default async function EditInstallmentPlanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const plan = await fetchPlanById(supabase, id);
  // Solo se editan los planes activos: uno cancelado ya no se factura por cuotas.
  if (!plan || plan.status !== 'active') notFound();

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
        <CardContent>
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
        </CardContent>
      </Card>
    </div>
  );
}
