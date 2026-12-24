'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { installmentUpdateFor, readInstallmentPlanChanges } from './edit';
import { planStatusAt } from '@flowfinance/shared/utils';
import { fetchPlanById, todayIso } from './queries';
import { planHasInterest } from './interest';

/**
 * Cancela el plan de cuotas de una compra sin borrar la compra: el banco dejó de financiarla y todo el saldo se
 * cobra de una vez. La compra y su cargo siguen igual; solo deja de apartarse lo que faltaba por facturar.
 */
export async function cancelInstallmentPlanAction(formData: FormData) {
  const planId = formData.get('plan_id');
  if (typeof planId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  await supabase
    .from('cc_installment_plans')
    .update({ status: 'cancelled' })
    .eq('id', planId)
    .eq('status', 'active');

  for (const path of ['/app/tarjetas', '/app/calendario', '/app']) revalidatePath(path);
  redirect('/app/tarjetas');
}

const PLAN_PATHS = ['/app/tarjetas', '/app/calendario', '/app', '/app/gastos', '/app/prestamos'];

/**
 * Cambia el número de cuotas y el primer corte de un plan que no está cancelado (por ejemplo, el banco dio otro plazo
 * o el primer corte se anotó mal). El total de la compra no cambia: el monto de cada cuota se recalcula y la última
 * absorbe el redondeo. Las cuotas ya facturadas se calculan a partir de las fechas, así que se recalculan solas.
 *
 * También se pueden corregir los planes ya completados: si con las fechas nuevas todavía falta alguna cuota, el plan
 * vuelve a quedar activo; si ya se facturaron todas, queda completado. Por eso el estado se guarda junto con el resto.
 */
export async function updateInstallmentPlanAction(formData: FormData) {
  const planId = formData.get('plan_id');
  if (typeof planId !== 'string' || !planId) return;
  const back = `/app/tarjetas/planes/${planId}/editar`;

  const supabase = await createSupabaseServerClient();
  const plan = await fetchPlanById(supabase, planId);
  if (!plan || plan.status === 'cancelled') {
    redirect('/app/tarjetas?error=' + encodeURIComponent('Ese plan de cuotas ya no está activo.'));
  }

  // Un plan con intereses ya tiene su tabla de cuotas e intereses registrados al facturar: por ahora no se edita.
  if (planHasInterest(plan)) {
    redirect(
      '/app/tarjetas?error=' +
        encodeURIComponent(
          'Las cuotas con intereses todavía no se pueden editar. Si el banco dejó de financiar la compra, cancela las cuotas.',
        ),
    );
  }

  // El primer corte no puede ser anterior a la compra: se lee la fecha de la compra del propio plan.
  let purchaseDate: string | null = null;
  if (plan.transaction_id) {
    const { data: purchase } = await supabase
      .from('transactions')
      .select('transaction_date')
      .eq('id', plan.transaction_id)
      .maybeSingle();
    purchaseDate = purchase?.transaction_date ?? null;
  }

  const read = readInstallmentPlanChanges(formData, purchaseDate);
  if (!read.ok) redirect(`${back}?error=${encodeURIComponent(read.error)}`);

  const next = installmentUpdateFor(Number(plan.total_amount), read.changes);
  if (!next.ok) redirect(`${back}?error=${encodeURIComponent(next.error)}`);

  // El estado sale de las fechas nuevas: un plan terminado con fechas corregidas puede volver a estar activo.
  const status = planStatusAt({ ...plan, ...next.update }, todayIso());
  const { data: updated, error } = await supabase
    .from('cc_installment_plans')
    .update({ ...next.update, status })
    .eq('id', plan.id)
    .in('status', ['active', 'completed'])
    .select('id');
  if (error) redirect(`${back}?error=${encodeURIComponent(error.message)}`);
  if (!updated || updated.length === 0) {
    redirect('/app/tarjetas?error=' + encodeURIComponent('Ese plan de cuotas ya no está activo.'));
  }

  for (const path of PLAN_PATHS) revalidatePath(path);
  redirect('/app/tarjetas');
}
