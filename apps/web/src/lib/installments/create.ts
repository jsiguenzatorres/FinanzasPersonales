import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { installmentPlanInputSchema, type InstallmentPlanInput } from '@flowfinance/shared/schemas';
import { financedTerms, splitInstallments } from '@flowfinance/shared/utils';
import { isRealIsoDate } from './edit';

type Client = SupabaseClient<Database>;

export type InstallmentFormResult =
  { ok: true; plan: InstallmentPlanInput | null } | { ok: false; error: string };

export type InstallmentCreateResult = { ok: true } | { ok: false; error: string };

export const INSTALLMENT_SAVE_ERROR =
  'No se pudo guardar el plan de cuotas. No se registró la compra: inténtalo de nuevo.';

/**
 * Lee del formulario si la compra con tarjeta de crédito se paga en cuotas (`installments_enabled`,
 * `installments_count`, `first_billing_date`). Sin la casilla marcada no hay plan. Si se eligió «con intereses»
 * (`installments_kind` = `interest`) también pide la tasa anual (`interest_rate_annual`, en %, mayor a 0); sin esa
 * opción las cuotas son sin intereses y cualquier tasa que llegue se ignora. El primer corte no puede ser anterior a
 * la compra.
 */
export function readInstallmentForm(
  formData: FormData,
  purchaseDate: string,
): InstallmentFormResult {
  if (formData.get('installments_enabled') !== 'on') return { ok: true, plan: null };

  const withInterest = formData.get('installments_kind') === 'interest';
  const rawRate = String(formData.get('interest_rate_annual') ?? '').trim();
  const parsed = installmentPlanInputSchema.safeParse({
    installments_count: Number(formData.get('installments_count')),
    first_billing_date: formData.get('first_billing_date'),
    interest_rate_annual: withInterest ? (rawRate === '' ? Number.NaN : Number(rawRate)) : 0,
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Revisa los datos de las cuotas.',
    };
  }
  if (!isRealIsoDate(parsed.data.first_billing_date)) {
    return { ok: false, error: 'Indica una fecha válida para el primer corte.' };
  }
  if (parsed.data.first_billing_date < purchaseDate) {
    return { ok: false, error: 'El primer corte de las cuotas no puede ser anterior a la compra.' };
  }
  if (withInterest && !((parsed.data.interest_rate_annual ?? 0) > 0)) {
    return { ok: false, error: 'Indica la tasa anual de las cuotas con intereses (mayor a 0).' };
  }
  return { ok: true, plan: parsed.data };
}

/**
 * Guarda el acuerdo de cuotas de una compra ya registrada con tarjeta de crédito. Solo se guarda el acuerdo: el cargo
 * (por el total) ya subió el saldo de la tarjeta y las cuotas facturadas se calculan después a partir de los cortes.
 * Con intereses, `total` es el CAPITAL (lo que se cargó) y se guarda la cuota nivelada (capital + interés) con la
 * tasa; el interés de cada cuota entra a la tarjeta cuando el banco la factura (ver `postInterestForPlans`).
 * Si falla, quien llama deshace la compra.
 */
export async function createInstallmentPlan(
  supabase: Client,
  args: {
    userId: string;
    cardId: string;
    transactionId: string;
    description: string;
    total: number;
    plan: InstallmentPlanInput;
  },
): Promise<InstallmentCreateResult> {
  const rate = args.plan.interest_rate_annual ?? 0;
  const { installment_amount, last_amount } =
    rate > 0
      ? financedTerms(args.total, rate, args.plan.installments_count)
      : splitInstallments(args.total, args.plan.installments_count);
  if (!(installment_amount >= 0.01 && last_amount >= 0.01)) {
    return { ok: false, error: 'El monto es muy pequeño para repartirlo en tantas cuotas.' };
  }

  const { error } = await supabase.from('cc_installment_plans').insert({
    user_id: args.userId,
    card_id: args.cardId,
    transaction_id: args.transactionId,
    description: args.description.trim().slice(0, 120) || 'Compra a cuotas',
    total_amount: args.total,
    installments_count: args.plan.installments_count,
    installment_amount,
    interest_rate_annual: rate,
    first_billing_date: args.plan.first_billing_date,
    status: 'active',
  });
  if (error) return { ok: false, error: INSTALLMENT_SAVE_ERROR };
  return { ok: true };
}

/** Deshace una compra recién registrada (se marca como eliminada: el saldo de la tarjeta vuelve solo). */
export async function undoPurchase(supabase: Client, transactionId: string): Promise<void> {
  await supabase
    .from('transactions')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', transactionId);
}

/**
 * Cancela los planes de una compra que siguen vigentes (al eliminarla o anularla): los activos y también los que ya
 * facturaron todas sus cuotas (`completed`), para que «cancelado» siga significando «la compra se anuló». Devuelve
 * false si la base no lo pudo hacer (quien elimina la compra no debe seguir adelante).
 */
export async function cancelPlansOfTransaction(
  supabase: Client,
  transactionId: string,
): Promise<boolean> {
  const { error } = await supabase
    .from('cc_installment_plans')
    .update({ status: 'cancelled' })
    .eq('transaction_id', transactionId)
    .in('status', ['active', 'completed']);
  return !error;
}
