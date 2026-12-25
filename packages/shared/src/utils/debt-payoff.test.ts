import { describe, it, expect } from 'vitest';
import { simulateDebtPayoff } from './debt-payoff';

describe('simulateDebtPayoff — avalancha (tasa más alta primero)', () => {
  it('ordena por tasa de interés descendente', () => {
    const result = simulateDebtPayoff(
      [
        { id: 'a', current_balance: 1000, interest_rate_annual: 10, monthly_payment: 100 },
        { id: 'b', current_balance: 500, interest_rate_annual: 25, monthly_payment: 50 },
        { id: 'c', current_balance: 2000, interest_rate_annual: 15, monthly_payment: 100 },
      ],
      200,
      'avalanche',
    );
    expect(result.order).toEqual(['b', 'c', 'a']);
  });

  it('todas las deudas quedan pagadas con suficiente extra mensual', () => {
    const result = simulateDebtPayoff(
      [
        { id: 'a', current_balance: 1000, interest_rate_annual: 12, monthly_payment: 100 },
        { id: 'b', current_balance: 500, interest_rate_annual: 20, monthly_payment: 50 },
      ],
      300,
      'avalanche',
    );
    expect(result.months_to_freedom).not.toBeNull();
    expect(result.payoff_month_by_debt['a']).toBeDefined();
    expect(result.payoff_month_by_debt['b']).toBeDefined();
  });
});

describe('simulateDebtPayoff — bola de nieve (saldo más pequeño primero)', () => {
  it('ordena por saldo ascendente', () => {
    const result = simulateDebtPayoff(
      [
        { id: 'a', current_balance: 3000, interest_rate_annual: 15, monthly_payment: 100 },
        { id: 'b', current_balance: 500, interest_rate_annual: 8, monthly_payment: 50 },
        { id: 'c', current_balance: 1500, interest_rate_annual: 20, monthly_payment: 80 },
      ],
      200,
      'snowball',
    );
    expect(result.order).toEqual(['b', 'c', 'a']);
  });

  it('la deuda más pequeña se paga primero, no la de mayor tasa', () => {
    const result = simulateDebtPayoff(
      [
        { id: 'small-low-rate', current_balance: 200, interest_rate_annual: 5, monthly_payment: 50 },
        { id: 'big-high-rate', current_balance: 5000, interest_rate_annual: 25, monthly_payment: 150 },
      ],
      300,
      'snowball',
    );
    expect(result.payoff_month_by_debt['small-low-rate']).toBeLessThan(
      result.payoff_month_by_debt['big-high-rate']!,
    );
  });
});

describe('simulateDebtPayoff — comparación avalancha vs. bola de nieve', () => {
  it('avalancha paga igual o menos interés total que bola de nieve para el mismo escenario', () => {
    const debts = [
      { id: 'a', current_balance: 2000, interest_rate_annual: 8, monthly_payment: 60 },
      { id: 'b', current_balance: 1000, interest_rate_annual: 24, monthly_payment: 40 },
      { id: 'c', current_balance: 3000, interest_rate_annual: 15, monthly_payment: 90 },
    ];
    const avalanche = simulateDebtPayoff(debts, 250, 'avalanche');
    const snowball = simulateDebtPayoff(debts, 250, 'snowball');

    expect(avalanche.total_interest_paid).toBeLessThanOrEqual(snowball.total_interest_paid);
  });
});

describe('simulateDebtPayoff — caso degenerado', () => {
  it('devuelve months_to_freedom null si el pago mínimo no cubre ni el interés', () => {
    const result = simulateDebtPayoff(
      [{ id: 'a', current_balance: 10000, interest_rate_annual: 36, monthly_payment: 10 }],
      0,
      'avalanche',
    );
    expect(result.months_to_freedom).toBeNull();
  });
});

describe('simulateDebtPayoff — plan mes a mes', () => {
  const debts = [
    { id: 'a', current_balance: 300, interest_rate_annual: 0, monthly_payment: 100 },
    { id: 'b', current_balance: 500, interest_rate_annual: 0, monthly_payment: 50 },
  ];
  const plan = simulateDebtPayoff(debts, 50, 'snowball');

  it('paga la misma cantidad todos los meses, salvo el último', () => {
    const paid = plan.schedule.map(({ lines }) => lines.reduce((sum, l) => sum + l.payment, 0));
    expect(paid).toEqual([200, 200, 200, 200]);
    expect(plan.months_to_freedom).toBe(4);
  });

  it('lo que le sobra a una deuda pasa a la siguiente el mismo mes', () => {
    expect(plan.payoff_month_by_debt).toEqual({ a: 2, b: 4 });
    expect(plan.schedule[1]!.lines).toEqual([
      { id: 'a', interest: 0, payment: 150, balance: 0 },
      { id: 'b', interest: 0, payment: 50, balance: 400 },
    ]);
  });

  it('una deuda que se salda con un solo pago dura un mes, no dos', () => {
    const one = simulateDebtPayoff([{ ...debts[0]!, current_balance: 80 }], 0, 'avalanche');
    expect(one.months_to_freedom).toBe(1);
  });

  it('sin saldo no hay nada que pagar', () => {
    const none = simulateDebtPayoff([{ ...debts[0]!, current_balance: 0 }], 0, 'avalanche');
    expect(none).toMatchObject({ months_to_freedom: 0, schedule: [] });
  });
});
