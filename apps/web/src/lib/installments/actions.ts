'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { installmentUpdateFor, readInstallmentPlanChanges } from './edit';
import { planStatusAt } from '@flowfinance/shared/utils';
import { fetchPlanById, todayIso } from './queries';
import { interestEditLock, planHasInterest, postInterestForPlans } from './interest';

/**
 * Cancela el plan de cuotas de una compra sin borrar la compra: el banco dejó de financiarla y todo el saldo se
 * cobra de una vez. La compra y su cargo siguen igual; solo deja de apartarse lo que faltaba por facturar.
 *
 * En un plan con intereses, antes de cancelar se registra el interés de las cuotas que el banco ya facturó (si un corte
 * pasó desde que se abrió la pantalla): un plan cancelado ya no registra intereses, y ese dinero se perdería. Si no se
 * puede registrar, no se cancela: es mejor volver a intentar que dejar la deuda de la tarjeta corta.
 */
export async function cancelInstallmentPlanAction(formData: FormData) {
  const planId = formData.get('plan_id');
  if (typeof planId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  const plan = await fetchPlanById(supabase, planId);
  if (plan && plan.status === 'active' && planHasInterest(plan)) {
    const failed = await postInterestForPlans(supabase, [plan], todayIso());
    if (failed.has(plan.id)) {
      redirect(
        '/app/tarjetas?error=' +
          encodeURIComponent(
            'No se pudo registrar el interés de las cuotas ya facturadas, así que las cuotas no se cancelaron. Inténtalo de nuevo en un momento.',
          ),
      );
    }
  }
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
 *
 * Un plan con intereses también cambia su tasa, pero solo mientras no se haya registrado el interés de ninguna cuota
 * (`interestEditLock`): después ese dinero ya está en la deuda de la tarjeta y el plan no se puede tocar sin descuadrarla.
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

  // Un plan con intereses solo se edita antes de que se registre su primer interés (se pone al día antes de decidir).
  const withInterest = planHasInterest(plan);
  if (withInterest) {
    const lock = await interestEditLock(supabase, plan, todayIso());
    if (lock.locked) {
      redirect(
        '/app/tarjetas?error=' +
          encodeURIComponent(
            lock.posted > 0
              ? 'Ya se registraron intereses de este plan, así que no se puede editar. Si el banco dejó de financiar la compra, cancela las cuotas; si te equivocaste al registrarla, elimina la compra y vuelve a registrarla.'
              : 'No pudimos comprobar si este plan ya tiene intereses registrados. Inténtalo de nuevo en un momento.',
          ),
      );
    }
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

  const read = readInstallmentPlanChanges(formData, purchaseDate, { withInterest });
  if (!read.ok) redirect(`${back}?error=${encodeURIComponent(read.error)}`);

  const next = installmentUpdateFor(Number(plan.total_amount), read.changes);
  if (!next.ok) redirect(`${back}?error=${encodeURIComponent(next.error)}`);

  // El estado sale de las fechas nuevas: un plan terminado con fechas corregidas puede volver a estar activo. Uno con
  // intereses nunca se guarda como completado aquí: se deja activo y se completa al leerlo, después de registrar el
  // interés de todas sus cuotas (si no, un plan completado se quedaría sin sus intereses).
  const status = withInterest ? 'active' : planStatusAt({ ...plan, ...next.update }, todayIso());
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
