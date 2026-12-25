import { describe, expect, it } from 'vitest';
import { MAX_COMMITMENT_MONTHS, debtCommitments, installmentCommitments } from './commitments';
import { financedTerms, planInterest, planProgress } from './installments';

const total = (rows: readonly { amount: number }[]) =>
  Math.round(rows.reduce((sum, r) => sum + r.amount * 100, 0)) / 100;

describe('installmentCommitments', () => {
  const plan = {
    total_amount: 100,
    installments_count: 3,
    installment_amount: 33.33,
    first_billing_date: '2026-11-30',
    status: 'active',
  };

  it('solo cuenta las cuotas por facturar, y la última absorbe el redondeo', () => {
    expect(installmentCommitments(plan, '2026-12-24')).toEqual([
      { date: '2026-12-30', amount: 33.33, interest: 0 },
      { date: '2027-01-30', amount: 33.34, interest: 0 },
    ]);
  });

  it('a tasa cero suman exactamente lo que falta por facturar', () => {
    for (const today of ['2026-11-01', '2026-11-30', '2026-12-31', '2027-03-01']) {
      expect(total(installmentCommitments(plan, today))).toBe(
        planProgress(plan, today).pending_amount,
      );
    }
  });

  it('con intereses incluye el interés de cada cuota', () => {
    const terms = financedTerms(1200, 24, 12);
    const financed = {
      ...plan,
      total_amount: 1200,
      installments_count: 12,
      installment_amount: terms.installment_amount,
      interest_rate_annual: 24,
    };
    const rows = installmentCommitments(financed, '2027-01-15');
    expect(rows).toHaveLength(10);
    const interest = Math.round(rows.reduce((s, r) => s + r.interest * 100, 0)) / 100;
    expect(interest).toBe(planInterest(financed, '2027-01-15').pending);
  });

  it('un plan cancelado no compromete nada', () => {
    expect(installmentCommitments({ ...plan, status: 'cancelled' }, '2026-12-24')).toEqual([]);
  });
});

describe('debtCommitments', () => {
  const debt = {
    current_balance: 250,
    interest_rate_annual: 0,
    monthly_payment: 100,
    next_payment_date: '2027-01-31',
  };

  it('termina con un pago menor y respeta el fin de mes', () => {
    expect(debtCommitments(debt, '2026-12-24')).toEqual({
      settles: true,
      payments: [
        { date: '2027-01-31', amount: 100, interest: 0 },
        { date: '2027-02-28', amount: 100, interest: 0 },
        { date: '2027-03-31', amount: 50, interest: 0 },
      ],
    });
  });

  it('lo pagado es el saldo más los intereses', () => {
    const { payments } = debtCommitments({ ...debt, interest_rate_annual: 18 }, '2026-12-24');
    const interest = payments.reduce((sum, p) => sum + p.interest, 0);
    expect(total(payments)).toBeCloseTo(250 + interest, 2);
    expect(interest).toBeGreaterThan(0);
  });

  it('una fecha vieja se lleva al mes que toca, y sin fecha empieza el mes que viene', () => {
    expect(
      debtCommitments({ ...debt, next_payment_date: '2026-10-05' }, '2026-12-24').payments[0]!.date,
    ).toBe('2027-01-05');
    expect(
      debtCommitments({ ...debt, next_payment_date: null }, '2026-12-24').payments[0]!.date,
    ).toBe('2027-01-24');
  });

  it('avisa si la mensualidad no alcanza para terminar', () => {
    const { payments, settles } = debtCommitments(
      { ...debt, current_balance: 10_000, interest_rate_annual: 24 },
      '2026-12-24',
    );
    expect(settles).toBe(false);
    expect(payments).toHaveLength(MAX_COMMITMENT_MONTHS);
  });

  it('sin mensualidad no hay nada que proyectar', () => {
    expect(debtCommitments({ ...debt, monthly_payment: null }, '2026-12-24')).toEqual({
      payments: [],
      settles: false,
    });
  });
});
