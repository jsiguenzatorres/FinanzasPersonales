/** Cómo se paga una compra. Un plan cancelado no cuenta: la compra se paga completa, como cualquier otra. */
export type PaymentTerms = 'single' | 'zero_rate' | 'with_interest';

export interface PlanTerms {
  installments_count: number;
  interest_rate_annual: number;
}

export const TERMS_LABELS: Record<PaymentTerms, string> = {
  single: 'Un solo pago',
  zero_rate: 'Cuotas a tasa cero',
  with_interest: 'Cuotas con intereses',
};

export function termsOf(plan: PlanTerms | null | undefined): PaymentTerms {
  if (!plan) return 'single';
  return plan.interest_rate_annual > 0 ? 'with_interest' : 'zero_rate';
}

/** «12 cuotas a tasa cero» o «12 cuotas al 18 % anual». */
export function planLabel(plan: PlanTerms): string {
  const rate =
    plan.interest_rate_annual > 0
      ? `al ${plan.interest_rate_annual.toLocaleString('es-SV')} % anual`
      : 'a tasa cero';
  return `${plan.installments_count} cuotas ${rate}`;
}

/** Si entre estas formas de pago hay alguna en cuotas; si no la hay, no vale la pena separar por ellas. */
export const hasInstallments = (terms: readonly string[]): boolean =>
  terms.includes('zero_rate') || terms.includes('with_interest');
