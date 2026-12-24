import { installmentPlanInputSchema, type InstallmentPlanInput } from '@flowfinance/shared/schemas';
import {
  billingDate,
  effectiveAnnualRate,
  financedTerms,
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
 * plan, con la misma regla: el primer corte no puede ser anterior a la compra (si se conoce su fecha). En un plan con
 * intereses (`withInterest`) también se lee la tasa anual, que tiene que seguir siendo mayor a 0: un plan con
 * intereses no se convierte en uno sin intereses (para eso se cancela). Un plan sin intereses ignora cualquier tasa.
 */
export function readInstallmentPlanChanges(
  formData: FormData,
  purchaseDate: string | null,
  options: { withInterest?: boolean } = {},
): InstallmentEditResult {
  const rawRate = String(formData.get('interest_rate_annual') ?? '').trim();
  const parsed = installmentPlanInputSchema.safeParse({
    installments_count: Number(formData.get('installments_count')),
    first_billing_date: formData.get('first_billing_date'),
    ...(options.withInterest
      ? { interest_rate_annual: rawRate === '' ? Number.NaN : Number(rawRate) }
      : {}),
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
  if (options.withInterest && !((parsed.data.interest_rate_annual ?? 0) > 0)) {
    return { ok: false, error: 'Indica la tasa anual de las cuotas con intereses (mayor a 0).' };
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
        /** Solo en un plan con intereses. */
        interest_rate_annual?: number;
      };
    }
  | { ok: false; error: string };

/**
 * Lo que se guarda al editar el plan: el total de la compra (el capital, si lleva intereses) no cambia, así que el
 * monto de cada cuota se recalcula con el nuevo número de cuotas (la última absorbe el redondeo, igual que al crearlo).
 * Con tasa (`changes.interest_rate_annual` > 0) la cuota es la nivelada con intereses y la tasa también se guarda.
 */
export function installmentUpdateFor(
  total: number,
  changes: InstallmentPlanInput,
): InstallmentUpdateResult {
  const rate = changes.interest_rate_annual ?? 0;
  const { installment_amount, last_amount } =
    rate > 0
      ? financedTerms(total, rate, changes.installments_count)
      : splitInstallments(total, changes.installments_count);
  if (!(installment_amount >= 0.01 && last_amount >= 0.01)) {
    return { ok: false, error: 'El monto es muy pequeño para repartirlo en tantas cuotas.' };
  }
  return {
    ok: true,
    update: {
      installments_count: changes.installments_count,
      installment_amount,
      first_billing_date: changes.first_billing_date,
      ...(rate > 0 ? { interest_rate_annual: rate } : {}),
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
  /** Cambia el número de cuotas, el primer corte o la tasa respecto a lo guardado. */
  changed: boolean;
  /** Solo en un plan con intereses: lo que costaría financiar con los datos nuevos. */
  interest: {
    rate: number;
    total_interest: number;
    total_payable: number;
    /** Tasa efectiva anual en %. */
    effective_rate: number;
    /** La primera cuota partida en capital e interés. */
    first_capital: number;
    first_interest: number;
  } | null;
}

/**
 * Vista previa de editar un plan: cuánto vale cada cuota y qué pasaría con lo ya facturado y con lo que falta. Las
 * cuotas facturadas no se guardan: salen de las fechas, así que cambiar el primer corte o el número de cuotas
 * también cambia cuántas cuentan como ya facturadas a hoy. Con un plan con intereses, `input.rate` es la tasa nueva
 * (por defecto la guardada) y debe seguir siendo mayor a 0. Devuelve null si los datos aún no son válidos.
 */
export function previewInstallmentEdit(
  plan: InstallmentPlanLike,
  input: { count: number; firstDate: string; rate?: number },
  today: string,
): InstallmentEditPreview | null {
  const currentRate = plan.interest_rate_annual ?? 0;
  const withInterest = currentRate > 0;
  const rate = withInterest ? (input.rate ?? currentRate) : 0;
  const parsed = installmentPlanInputSchema.safeParse({
    installments_count: input.count,
    first_billing_date: input.firstDate,
    ...(withInterest ? { interest_rate_annual: rate } : {}),
  });
  if (!parsed.success || !isRealIsoDate(input.firstDate)) return null;
  if (withInterest && !(rate > 0)) return null;

  const { installments_count, first_billing_date } = parsed.data;
  const financed = withInterest ? financedTerms(plan.total_amount, rate, installments_count) : null;
  const { installment_amount, last_amount } =
    financed ?? splitInstallments(plan.total_amount, installments_count);
  if (!(installment_amount >= 0.01 && last_amount >= 0.01)) return null;

  const first = financed?.rows[0] ?? null;
  return {
    installment_amount,
    last_amount,
    last_date: billingDate(first_billing_date, installments_count - 1),
    before: planProgress(plan, today),
    after: planProgress(
      {
        ...plan,
        installments_count,
        installment_amount,
        first_billing_date,
        ...(withInterest ? { interest_rate_annual: rate } : {}),
      },
      today,
    ),
    changed:
      installments_count !== plan.installments_count ||
      first_billing_date !== plan.first_billing_date ||
      rate !== currentRate,
    interest:
      financed && first
        ? {
            rate,
            total_interest: financed.total_interest,
            total_payable: financed.total_payable,
            effective_rate: effectiveAnnualRate(rate),
            first_capital: first.capital,
            first_interest: first.interest,
          }
        : null,
  };
}
