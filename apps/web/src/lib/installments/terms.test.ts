import { describe, expect, it } from 'vitest';
import { hasInstallments, planLabel, termsOf } from './terms';

describe('forma de pago', () => {
  it('distingue un solo pago, tasa cero y con intereses', () => {
    expect(termsOf(undefined)).toBe('single');
    expect(termsOf({ installments_count: 12, interest_rate_annual: 0 })).toBe('zero_rate');
    expect(termsOf({ installments_count: 12, interest_rate_annual: 18 })).toBe('with_interest');
  });

  it('dice en cuántas cuotas y a qué tasa', () => {
    expect(planLabel({ installments_count: 12, interest_rate_annual: 0 })).toBe(
      '12 cuotas a tasa cero',
    );
    expect(planLabel({ installments_count: 6, interest_rate_annual: 18.5 })).toBe(
      '6 cuotas al 18.5 % anual',
    );
  });

  it('solo vale la pena separar si hay algo en cuotas', () => {
    expect(hasInstallments(['single', 'income'])).toBe(false);
    expect(hasInstallments(['single', 'zero_rate'])).toBe(true);
  });
});
