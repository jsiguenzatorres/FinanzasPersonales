import { describe, expect, it } from 'vitest';
import {
  billingDate,
  dueNow,
  type InstallmentPlanLike,
  pendingToBill,
  planProgress,
  planStatusAt,
  proposedFirstBillingDate,
  splitInstallments,
} from './installments';
import { installmentPlanInputSchema } from '../schemas/installment';

const plan = (over: Partial<InstallmentPlanLike> = {}): InstallmentPlanLike => ({
  total_amount: 90,
  installments_count: 3,
  installment_amount: 30,
  first_billing_date: '2027-01-15',
  status: 'active',
  ...over,
});

describe('splitInstallments', () => {
  it('reparte en partes iguales cuando el total es divisible (ventilador de 90 en 3)', () => {
    expect(splitInstallments(90, 3)).toEqual({ installment_amount: 30, last_amount: 30 });
  });

  it('la última cuota absorbe el redondeo (100 en 3: 33.33, 33.33 y 33.34)', () => {
    expect(splitInstallments(100, 3)).toEqual({ installment_amount: 33.33, last_amount: 33.34 });
  });

  it('la última puede quedar más chica cuando el redondeo sube la cuota', () => {
    const { installment_amount, last_amount } = splitInstallments(100.01, 3);
    expect(installment_amount).toBe(33.34);
    expect(last_amount).toBe(33.33);
  });

  it('las cuotas siempre suman el total exacto', () => {
    for (const [total, count] of [
      [100, 3],
      [89.99, 7],
      [1234.56, 12],
      [0.5, 2],
      [19.99, 6],
      [1000, 48],
    ] as const) {
      const { installment_amount, last_amount } = splitInstallments(total, count);
      const sum = Math.round((installment_amount * (count - 1) + last_amount) * 100);
      expect(sum).toBe(Math.round(total * 100));
    }
  });

  it('cumple la regla de la base: cuota × cuotas no se aparta del total más de un centavo por cuota', () => {
    for (const [total, count] of [
      [100, 3],
      [89.99, 7],
      [1234.56, 12],
      [19.99, 6],
    ] as const) {
      const { installment_amount } = splitInstallments(total, count);
      expect(Math.abs(total - installment_amount * count)).toBeLessThanOrEqual(count * 0.01 + 1e-9);
    }
  });

  it('rechaza menos de 2 cuotas y totales que no son positivos', () => {
    expect(() => splitInstallments(90, 1)).toThrow(RangeError);
    expect(() => splitInstallments(90, 2.5)).toThrow(RangeError);
    expect(() => splitInstallments(0, 3)).toThrow(RangeError);
    expect(() => splitInstallments(-5, 3)).toThrow(RangeError);
  });
});

describe('billingDate', () => {
  it('cada cuota cae un mes después con el mismo día', () => {
    expect(billingDate('2027-01-15', 0)).toBe('2027-01-15');
    expect(billingDate('2027-01-15', 1)).toBe('2027-02-15');
    expect(billingDate('2027-01-15', 2)).toBe('2027-03-15');
  });

  it('pasa de diciembre a enero cambiando de año', () => {
    expect(billingDate('2026-11-10', 1)).toBe('2026-12-10');
    expect(billingDate('2026-11-10', 2)).toBe('2027-01-10');
    expect(billingDate('2026-11-10', 14)).toBe('2028-01-10');
  });

  it('un corte del 31 usa el último día de los meses cortos y vuelve al 31 sin arrastrar el ajuste', () => {
    expect(billingDate('2027-01-31', 1)).toBe('2027-02-28');
    expect(billingDate('2027-01-31', 2)).toBe('2027-03-31');
    expect(billingDate('2027-01-31', 3)).toBe('2027-04-30');
    expect(billingDate('2027-01-31', 4)).toBe('2027-05-31');
  });

  it('un corte del 29 o 30 en febrero: año común y bisiesto', () => {
    expect(billingDate('2027-01-29', 1)).toBe('2027-02-28');
    expect(billingDate('2027-01-30', 1)).toBe('2027-02-28');
    expect(billingDate('2028-01-29', 1)).toBe('2028-02-29');
    expect(billingDate('2028-01-30', 1)).toBe('2028-02-29');
    expect(billingDate('2028-01-31', 1)).toBe('2028-02-29');
  });

  it('rechaza fechas mal escritas', () => {
    expect(() => billingDate('15/01/2027', 0)).toThrow(RangeError);
  });
});

describe('proposedFirstBillingDate', () => {
  it('propone el próximo corte de la tarjeta', () => {
    expect(proposedFirstBillingDate('2026-12-10', 15)).toBe('2026-12-15');
    expect(proposedFirstBillingDate('2026-12-20', 15)).toBe('2027-01-15');
  });

  it('si la compra cae en el día de corte, propone ese mismo día', () => {
    expect(proposedFirstBillingDate('2026-12-15', 15)).toBe('2026-12-15');
  });

  it('con corte 31 en un mes corto usa el último día', () => {
    expect(proposedFirstBillingDate('2027-02-10', 31)).toBe('2027-02-28');
  });
});

describe('planProgress', () => {
  it('antes del primer corte no se ha facturado nada: todo está pendiente', () => {
    const p = planProgress(plan(), '2027-01-14');
    expect(p).toEqual({
      billed: 0,
      remaining: 3,
      pending_amount: 90,
      next_billing_date: '2027-01-15',
      next_amount: 30,
      completed: false,
    });
  });

  it('el día del corte la cuota ya cuenta como facturada', () => {
    const p = planProgress(plan(), '2027-01-15');
    expect(p.billed).toBe(1);
    expect(p.pending_amount).toBe(60);
    expect(p.next_billing_date).toBe('2027-02-15');
  });

  it('entre cortes mantiene lo que va facturado', () => {
    const p = planProgress(plan(), '2027-02-20');
    expect(p.billed).toBe(2);
    expect(p.remaining).toBe(1);
    expect(p.pending_amount).toBe(30);
    expect(p.next_billing_date).toBe('2027-03-15');
  });

  it('al facturar la última cuota el plan queda completo y no queda nada pendiente', () => {
    const p = planProgress(plan(), '2027-03-15');
    expect(p).toEqual({
      billed: 3,
      remaining: 0,
      pending_amount: 0,
      next_billing_date: null,
      next_amount: null,
      completed: true,
    });
  });

  it('pasado el plazo no factura de más', () => {
    const p = planProgress(plan(), '2030-01-01');
    expect(p.billed).toBe(3);
    expect(p.pending_amount).toBe(0);
  });

  it('con redondeo, lo pendiente y la próxima cuota respetan que la última es distinta', () => {
    const redondeo = plan({ total_amount: 100, installment_amount: 33.33 });
    expect(planProgress(redondeo, '2027-01-14').pending_amount).toBe(100);
    expect(planProgress(redondeo, '2027-01-15').pending_amount).toBe(66.67);
    expect(planProgress(redondeo, '2027-02-15').pending_amount).toBe(33.34);
    expect(planProgress(redondeo, '2027-02-15').next_amount).toBe(33.34);
    expect(planProgress(redondeo, '2027-03-15').pending_amount).toBe(0);
  });

  it('una compra con corte 31 se factura el último día de los meses cortos', () => {
    const p = plan({ first_billing_date: '2027-01-31' });
    expect(planProgress(p, '2027-02-27').billed).toBe(1);
    expect(planProgress(p, '2027-02-28').billed).toBe(2);
    expect(planProgress(p, '2027-03-30').billed).toBe(2);
    expect(planProgress(p, '2027-03-31').billed).toBe(3);
  });
});

describe('planStatusAt', () => {
  it('antes del último corte el plan está activo', () => {
    expect(planStatusAt(plan(), '2027-01-10')).toBe('active');
    expect(planStatusAt(plan(), '2027-03-14')).toBe('active');
  });

  it('el día del último corte y después queda completado', () => {
    expect(planStatusAt(plan(), '2027-03-15')).toBe('completed');
    expect(planStatusAt(plan(), '2030-01-01')).toBe('completed');
  });

  it('solo mira las fechas: el estado guardado no cuenta', () => {
    expect(planStatusAt(plan({ status: 'completed' }), '2027-01-10')).toBe('active');
    expect(planStatusAt(plan({ status: 'cancelled' }), '2027-04-01')).toBe('completed');
  });
});

describe('pendingToBill y dueNow', () => {
  it('lo pendiente suma solo los planes activos', () => {
    const planes = [
      plan(),
      plan({ total_amount: 60, installments_count: 2, installment_amount: 30 }),
      plan({ status: 'cancelled' }),
      plan({ status: 'completed' }),
    ];
    expect(pendingToBill(planes, '2027-01-10')).toBe(150);
  });

  it('el ventilador: saldo 90, nada facturado → exigible 0 (el banco aún no cobra nada)', () => {
    expect(dueNow(90, [plan()], '2027-01-10')).toBe(0);
  });

  it('con otras compras en el saldo, solo cuenta lo que ya se factura', () => {
    // saldo 250 = 160 de otras compras + 90 del ventilador a cuotas
    expect(dueNow(250, [plan()], '2027-01-10')).toBe(160);
    expect(dueNow(250, [plan()], '2027-01-15')).toBe(190);
    expect(dueNow(250, [plan()], '2027-03-15')).toBe(250);
  });

  it('sin planes el exigible es el saldo', () => {
    expect(dueNow(250, [], '2027-01-10')).toBe(250);
  });

  it('un plan cancelado deja todo exigible', () => {
    expect(dueNow(90, [plan({ status: 'cancelled' })], '2027-01-10')).toBe(90);
  });

  it('nunca baja de cero aunque el saldo sea menor que lo pendiente (p. ej. después de un pago grande)', () => {
    expect(dueNow(20, [plan()], '2027-01-10')).toBe(0);
    expect(dueNow(0, [plan()], '2027-01-10')).toBe(0);
  });

  it('suma en centavos sin errores de coma flotante', () => {
    const planes = [plan({ total_amount: 0.3, installments_count: 3, installment_amount: 0.1 })];
    expect(pendingToBill(planes, '2027-01-10')).toBe(0.3);
    expect(dueNow(0.3, planes, '2027-01-10')).toBe(0);
  });
});

describe('installmentPlanInputSchema', () => {
  const ok = { installments_count: 3, first_billing_date: '2027-01-15' };

  it('acepta un plan válido', () => {
    expect(installmentPlanInputSchema.safeParse(ok).success).toBe(true);
    expect(installmentPlanInputSchema.safeParse({ ...ok, installments_count: 60 }).success).toBe(
      true,
    );
  });

  it('exige entre 2 y 60 cuotas enteras', () => {
    expect(installmentPlanInputSchema.safeParse({ ...ok, installments_count: 1 }).success).toBe(
      false,
    );
    expect(installmentPlanInputSchema.safeParse({ ...ok, installments_count: 61 }).success).toBe(
      false,
    );
    expect(installmentPlanInputSchema.safeParse({ ...ok, installments_count: 2.5 }).success).toBe(
      false,
    );
    expect(
      installmentPlanInputSchema.safeParse({ ...ok, installments_count: Number.NaN }).success,
    ).toBe(false);
  });

  it('exige una fecha válida', () => {
    expect(
      installmentPlanInputSchema.safeParse({ ...ok, first_billing_date: '15/01/2027' }).success,
    ).toBe(false);
  });
});
