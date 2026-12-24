import { installmentPlanInputSchema, type InstallmentPlanInput } from '@flowfinance/shared/schemas';
import {
  billingDate,
  planProgress,
  splitInstallments,
  type InstallmentPlanLike,
  type InstallmentPlanProgress,
} from '@flowfinance/shared/utils';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Una fecha ISO que existe de verdad (el formato solo no basta: 2027-13-45 tiene el formato pero no existe). */
export function isRealIsoDate(iso: string): boolean {
  if (!ISO_DATE.test(iso)) return false;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso;
}

export type InstallmentEditResult =
  { ok: true; changes: InstallmentPlanInput } | { ok: false; error: string };

/**
 * Lee del formulario de «Editar cuotas» el número de cuotas y el primer corte. Es lo mismo que se pide al crear el
 * plan, con la misma regla: el primer corte no puede ser anterior a la compra (si se conoce su fecha).
 */
export function readInstallmentPlanChanges(
  formData: FormData,
  purchaseDate: string | null,
): InstallmentEditResult {
  const parsed = installmentPlanInputSchema.safeParse({
    installments_count: Number(formData.get('installments_count')),
    first_billing_date: formData.get('first_billing_date'),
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
  if (purchaseDate && parsed.data.first_billing_date < purchaseDate) {
    return { ok: false, error: 'El primer corte de las cuotas no puede ser anterior a la compra.' };
  }
  return { ok: true, changes: parsed.data };
}

export type InstallmentUpdateResult =
  | {
      ok: true;
      update: {
        installments_count: number;
        installment_amount: number;
        first_billing_date: string;
      };
    }
  | { ok: false; error: string };

/**
 * Lo que se guarda al editar el plan: el total de la compra no cambia, así que el monto de cada cuota se recalcula
 * con el nuevo número de cuotas (la última absorbe el redondeo, igual que al crearlo).
 */
export function installmentUpdateFor(
  total: number,
  changes: InstallmentPlanInput,
): InstallmentUpdateResult {
  const { installment_amount, last_amount } = splitInstallments(total, changes.installments_count);
  if (!(installment_amount >= 0.01 && last_amount >= 0.01)) {
    return { ok: false, error: 'El monto es muy pequeño para repartirlo en tantas cuotas.' };
  }
  return {
    ok: true,
    update: {
      installments_count: changes.installments_count,
      installment_amount,
      first_billing_date: changes.first_billing_date,
    },
  };
}

export interface InstallmentEditPreview {
  /** Valor de cada cuota con el nuevo número de cuotas, y el de la última (absorbe el redondeo). */
  installment_amount: number;
  last_amount: number;
  /** Corte en que se factura la última cuota con los nuevos datos. */
  last_date: string;
  /** Avance del plan tal como está hoy y como quedaría con los cambios, a la misma fecha. */
  before: InstallmentPlanProgress;
  after: InstallmentPlanProgress;
  /** Cambia el número de cuotas o el primer corte respecto a lo guardado. */
  changed: boolean;
}

/**
 * Vista previa de editar un plan: cuánto vale cada cuota y qué pasaría con lo ya facturado y con lo que falta. Las
 * cuotas facturadas no se guardan: salen de las fechas, así que cambiar el primer corte o el número de cuotas
 * también cambia cuántas cuentan como ya facturadas a hoy. Devuelve null si los datos aún no son válidos.
 */
export function previewInstallmentEdit(
  plan: InstallmentPlanLike,
  input: { count: number; firstDate: string },
  today: string,
): InstallmentEditPreview | null {
  const parsed = installmentPlanInputSchema.safeParse({
    installments_count: input.count,
    first_billing_date: input.firstDate,
  });
  if (!parsed.success || !isRealIsoDate(input.firstDate)) return null;

  const { installments_count, first_billing_date } = parsed.data;
  const { installment_amount, last_amount } = splitInstallments(
    plan.total_amount,
    installments_count,
  );
  if (!(installment_amount >= 0.01 && last_amount >= 0.01)) return null;

  return {
    installment_amount,
    last_amount,
    last_date: billingDate(first_billing_date, installments_count - 1),
    before: planProgress(plan, today),
    after: planProgress(
      { ...plan, installments_count, installment_amount, first_billing_date },
      today,
    ),
    changed:
      installments_count !== plan.installments_count ||
      first_billing_date !== plan.first_billing_date,
  };
}
