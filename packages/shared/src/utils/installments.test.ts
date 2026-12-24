import { describe, expect, it } from 'vitest';
import { computeAmortization } from './amortization';
import {
  billingDate,
  dueNow,
  effectiveAnnualRate,
  financedTerms,
  installmentSchedule,
  type InstallmentPlanLike,
  pendingToBill,
  planInterest,
  planProgress,
  planStatusAt,
  proposedFirstBillingDate,
  splitInstallments,
  upcomingInterest,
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

// ─── Cuotas CON intereses (diseño: docs/modules/mod-15-tarjetas.md §5.7) ─────────────────────────────────────────

const sum2 = (values: number[]): number =>
  Math.round(values.reduce((a, b) => a + b * 100, 0)) / 100;

describe('installmentSchedule', () => {
  // El ejemplo de referencia del diseño: $1,200 al 24 % anual en 12 cuotas.
  const ejemplo = installmentSchedule(1200, 24, 12);

  it('el ejemplo de referencia: cuota $113.47, la última $113.50 e intereses por $161.67', () => {
    expect(ejemplo.installment_amount).toBe(113.47);
    expect(ejemplo.last_amount).toBe(113.5);
    expect(ejemplo.total_interest).toBe(161.67);
    expect(ejemplo.total_payable).toBe(1361.67);
    expect(ejemplo.rows).toHaveLength(12);
  });

  it('reparte cada cuota en capital e interés sobre el saldo (cuotas 1, 2 y 12)', () => {
    expect(ejemplo.rows[0]).toEqual({
      number: 1,
      payment: 113.47,
      capital: 89.47,
      interest: 24,
      balance_after: 1110.53,
    });
    expect(ejemplo.rows[1]).toMatchObject({ capital: 91.26, interest: 22.21 });
    expect(ejemplo.rows[11]).toEqual({
      number: 12,
      payment: 113.5,
      capital: 111.27,
      interest: 2.23,
      balance_after: 0,
    });
  });

  it('el capital de todas las cuotas suma exacto el capital y las cuotas suman lo que se pagará', () => {
    expect(sum2(ejemplo.rows.map((r) => r.capital))).toBe(1200);
    expect(sum2(ejemplo.rows.map((r) => r.payment))).toBe(ejemplo.total_payable);
    expect(sum2(ejemplo.rows.map((r) => r.interest))).toBe(ejemplo.total_interest);
  });

  it('da los mismos números que los préstamos con interés compuesto (computeAmortization)', () => {
    const capitales = [100, 250.55, 1200, 9999.99, 15000];
    const tasas = [1, 6, 12.5, 18, 24, 36, 59.99];
    const cuotas = [2, 3, 6, 12, 18, 24, 36, 60];
    let comparadas = 0;
    for (const capital of capitales) {
      for (const tasa of tasas) {
        for (const n of cuotas) {
          const mia = installmentSchedule(capital, tasa, n);
          const prestamo = computeAmortization({
            principal: capital,
            interest_rate_monthly: tasa / 12,
            term_months: n,
            interest_type: 'compound',
            start_date: '2027-01-01',
            payment_day: 1,
          });
          const etiqueta = `${capital} al ${tasa}% en ${n}`;
          expect(mia.installment_amount, etiqueta).toBe(prestamo.monthly_payment);
          expect(mia.total_interest, etiqueta).toBe(prestamo.total_interest);
          expect(mia.total_payable, etiqueta).toBe(prestamo.total_to_collect);
          mia.rows.forEach((fila, i) => {
            const otra = prestamo.schedule[i]!;
            expect(
              [fila.payment, fila.capital, fila.interest, fila.balance_after],
              `${etiqueta} · cuota ${i + 1}`,
            ).toEqual([
              otra.payment,
              otra.principal_portion,
              otra.interest_portion,
              otra.balance_after,
            ]);
          });
          comparadas++;
        }
      }
    }
    expect(comparadas).toBe(280);
  });

  it('sin tasa es el reparto sin intereses de siempre (splitInstallments)', () => {
    for (const total of [90, 100, 250.55, 987.65, 1234.57]) {
      for (const n of [2, 3, 6, 7, 12, 60]) {
        const reparto = splitInstallments(total, n);
        const s = installmentSchedule(total, 0, n);
        expect(s.installment_amount, `${total} en ${n}`).toBe(reparto.installment_amount);
        expect(s.last_amount, `${total} en ${n}`).toBe(reparto.last_amount);
        expect(s.total_interest).toBe(0);
        expect(s.total_payable).toBe(total);
        expect(s.rows.every((r) => r.interest === 0)).toBe(true);
      }
    }
  });

  it('con un capital tan chico que no alcanza para tantas cuotas, las últimas salen en 0 (quien llama lo rechaza)', () => {
    const s = installmentSchedule(0.1, 0, 12);
    expect(s.last_amount).toBe(0);
    expect(sum2(s.rows.map((r) => r.capital))).toBe(0.1);
  });

  it('el saldo nunca es negativo, baja en cada cuota y termina en 0', () => {
    for (const [capital, tasa, n] of [
      [500, 30, 6],
      [3333.33, 18, 36],
      [75, 60, 24],
      [10000, 0.5, 60],
    ] as const) {
      const { rows } = installmentSchedule(capital, tasa, n);
      let anterior: number = capital;
      for (const fila of rows) {
        expect(fila.balance_after).toBeGreaterThanOrEqual(0);
        expect(fila.balance_after).toBeLessThan(anterior);
        anterior = fila.balance_after;
      }
      expect(rows.at(-1)!.balance_after).toBe(0);
      expect(sum2(rows.map((r) => r.capital))).toBe(capital);
    }
  });

  it('con la cuota que cobra el banco en lugar de la calculada, el capital sigue cuadrando y la última se ajusta', () => {
    const s = installmentSchedule(1200, 24, 12, 115);
    expect(s.installment_amount).toBe(115);
    expect(s.rows[0]).toMatchObject({ payment: 115, interest: 24, capital: 91 });
    expect(sum2(s.rows.map((r) => r.capital))).toBe(1200);
    expect(s.last_amount).toBeLessThan(115); // paga menos de intereses porque amortizó más rápido
    expect(s.total_interest).toBeLessThan(ejemplo.total_interest);
  });

  it('una cuota que no cubre el interés no amortiza, nunca da capital negativo y la última salda lo que queda', () => {
    const s = installmentSchedule(1000, 60, 3, 10); // el interés mensual es $50
    expect(s.rows[0]).toMatchObject({ capital: 0, interest: 50, payment: 50 });
    expect(s.rows.every((r) => r.capital >= 0)).toBe(true);
    expect(sum2(s.rows.map((r) => r.capital))).toBe(1000);
    expect(s.rows[2]!.balance_after).toBe(0);
  });

  it('rechaza datos imposibles', () => {
    expect(() => installmentSchedule(0, 24, 12)).toThrow(RangeError);
    expect(() => installmentSchedule(-5, 24, 12)).toThrow(RangeError);
    expect(() => installmentSchedule(Infinity, 24, 12)).toThrow(RangeError);
    expect(() => installmentSchedule(1200, -1, 12)).toThrow(RangeError);
    expect(() => installmentSchedule(1200, Number.NaN, 12)).toThrow(RangeError);
    expect(() => installmentSchedule(1200, 24, 1)).toThrow(RangeError);
    expect(() => installmentSchedule(1200, 24, 6.5)).toThrow(RangeError);
    expect(() => installmentSchedule(1200, 24, 12, 0)).toThrow(RangeError);
  });
});

describe('effectiveAnnualRate', () => {
  it('convierte la tasa nominal anual con capitalización mensual', () => {
    expect(effectiveAnnualRate(24)).toBe(26.82);
    expect(effectiveAnnualRate(36)).toBe(42.58);
    expect(effectiveAnnualRate(12)).toBe(12.68);
  });

  it('sin tasa es 0 y no acepta tasas negativas', () => {
    expect(effectiveAnnualRate(0)).toBe(0);
    expect(() => effectiveAnnualRate(-1)).toThrow(RangeError);
  });
});

describe('planProgress de un plan con intereses', () => {
  // $1,200 al 24 % en 12 cuotas; primer corte el 15 de enero de 2027.
  const conInteres = (over: Partial<InstallmentPlanLike> = {}): InstallmentPlanLike =>
    plan({
      total_amount: 1200,
      installments_count: 12,
      installment_amount: 113.47,
      interest_rate_annual: 24,
      first_billing_date: '2027-01-15',
      ...over,
    });

  it('antes del primer corte todo el capital sigue apartado en el cupo y la primera cuota es completa', () => {
    expect(planProgress(conInteres(), '2027-01-14')).toEqual({
      billed: 0,
      remaining: 12,
      pending_amount: 1200,
      next_billing_date: '2027-01-15',
      next_amount: 113.47,
      completed: false,
    });
  });

  it('al facturarse una cuota, lo apartado baja solo por su CAPITAL (no por la cuota completa)', () => {
    const p = planProgress(conInteres(), '2027-01-15');
    expect(p.billed).toBe(1);
    expect(p.pending_amount).toBe(1110.53);
    expect(p.next_billing_date).toBe('2027-02-15');
    expect(p.next_amount).toBe(113.47);
    expect(planProgress(conInteres(), '2027-03-20').pending_amount).toBe(926.19);
  });

  it('la última cuota es la que absorbe el redondeo y al facturarla no queda nada apartado', () => {
    const casiFin = planProgress(conInteres(), '2027-11-15');
    expect(casiFin.billed).toBe(11);
    expect(casiFin.next_amount).toBe(113.5);
    expect(casiFin.next_billing_date).toBe('2027-12-15');

    expect(planProgress(conInteres(), '2027-12-15')).toEqual({
      billed: 12,
      remaining: 0,
      pending_amount: 0,
      next_billing_date: null,
      next_amount: null,
      completed: true,
    });
  });

  it('el plan queda completado el día del último corte, igual que sin intereses', () => {
    expect(planStatusAt(conInteres(), '2027-12-14')).toBe('active');
    expect(planStatusAt(conInteres(), '2027-12-15')).toBe('completed');
  });

  it('lo exigible ahora es exactamente lo que el banco ya facturó, si el interés facturado está en el saldo', () => {
    const plan2 = conInteres();
    // Compra: el saldo sube por el capital. Nada se factura todavía.
    expect(dueNow(1200, [plan2], '2027-01-14')).toBe(0);
    // Dos cortes después, el interés de las dos cuotas ya está registrado en el saldo: 1200 + 24 + 22.21.
    expect(pendingToBill([plan2], '2027-02-16')).toBe(1019.27);
    expect(dueNow(1246.21, [plan2], '2027-02-16')).toBe(226.94); // 2 × 113.47
    // Con otra compra normal de $50 en el saldo, solo se suma esa compra.
    expect(dueNow(1296.21, [plan2], '2027-02-16')).toBe(276.94);
  });

  it('un plan con intereses cancelado ya no aparta nada', () => {
    expect(pendingToBill([conInteres({ status: 'cancelled' })], '2027-01-14')).toBe(0);
  });

  it('un plan con tasa 0 o sin tasa se comporta como siempre', () => {
    const base = plan();
    expect(planProgress({ ...base, interest_rate_annual: 0 }, '2027-02-20')).toEqual(
      planProgress(base, '2027-02-20'),
    );
  });
});

describe('planInterest', () => {
  const conInteres: InstallmentPlanLike = {
    total_amount: 1200,
    installments_count: 12,
    installment_amount: 113.47,
    interest_rate_annual: 24,
    first_billing_date: '2027-01-15',
    status: 'active',
  };

  it('antes del primer corte todo el interés está por facturar', () => {
    expect(planInterest(conInteres, '2027-01-14')).toEqual({
      billed: 0,
      pending: 161.67,
      total: 161.67,
    });
  });

  it('el interés facturado es el de las cuotas ya facturadas', () => {
    expect(planInterest(conInteres, '2027-01-15')).toEqual({
      billed: 24,
      pending: 137.67,
      total: 161.67,
    });
    expect(planInterest(conInteres, '2027-02-15')).toEqual({
      billed: 46.21,
      pending: 115.46,
      total: 161.67,
    });
  });

  it('al terminar se facturó todo', () => {
    expect(planInterest(conInteres, '2027-12-15')).toEqual({
      billed: 161.67,
      pending: 0,
      total: 161.67,
    });
    expect(planInterest(conInteres, '2030-01-01')).toEqual({
      billed: 161.67,
      pending: 0,
      total: 161.67,
    });
  });

  it('sin intereses todo es 0', () => {
    expect(planInterest(plan(), '2027-02-20')).toEqual({ billed: 0, pending: 0, total: 0 });
  });
});

describe('financedTerms', () => {
  it('es la tabla de siempre cuando la cuota calculada ya cubre el capital', () => {
    expect(financedTerms(1200, 24, 12)).toEqual(installmentSchedule(1200, 24, 12));
    expect(financedTerms(1200, 24, 12).installment_amount).toBe(113.47);
  });

  it('con una tasa minúscula sube la cuota un centavo para que cuota × cuotas cubra el capital', () => {
    // 100 en 3 cuotas al 0.01 %: la cuota calculada sale 33.33 y 33.33 × 3 = 99.99 no cubre el capital.
    expect(installmentSchedule(100, 0.01, 3).installment_amount).toBe(33.33);
    const terms = financedTerms(100, 0.01, 3);
    expect(terms.installment_amount).toBe(33.34);
    expect(terms.installment_amount * 3).toBeGreaterThanOrEqual(100);
    // La tabla sigue cuadrando: el capital de todas las filas suma exacto el capital.
    expect(Math.round(terms.rows.reduce((sum, row) => sum + row.capital, 0) * 100) / 100).toBe(100);
  });

  it('la cuota que se guarda cumple lo que la base exige en toda una cuadrícula de capitales, tasas y cuotas', () => {
    for (const capital of [0.5, 9.99, 100, 333.33, 1200, 5000.01])
      for (const rate of [0.01, 0.1, 1, 12, 24, 60, 100])
        for (const count of [2, 3, 6, 12, 36, 60]) {
          const terms = financedTerms(capital, rate, count);
          expect(Math.round(terms.installment_amount * count * 100)).toBeGreaterThanOrEqual(
            Math.round(capital * 100),
          );
        }
  });
});

describe('upcomingInterest y dueNow con el interés que aún no se registra', () => {
  const conInteres = (over: Partial<InstallmentPlanLike> = {}): InstallmentPlanLike =>
    plan({
      total_amount: 1200,
      installments_count: 12,
      installment_amount: 113.47,
      interest_rate_annual: 24,
      first_billing_date: '2027-01-15',
      ...over,
    });

  it('suma el interés de las cuotas que se facturan después de lo ya registrado y hasta la fecha', () => {
    const p = conInteres();
    // Registrado hasta el 20 de enero (cuota 1). Hasta el 20 de marzo se facturan las cuotas 2 y 3: 22.21 + 20.39.
    expect(upcomingInterest([p], '2027-01-20', '2027-03-20')).toBe(42.6);
    // Si lo registrado ya llega a esa fecha, no hay nada pendiente de registrar.
    expect(upcomingInterest([p], '2027-03-20', '2027-03-20')).toBe(0);
    expect(upcomingInterest([p], '2027-04-01', '2027-03-20')).toBe(0);
  });

  it('un corte que cae justo el día ya registrado no se cuenta otra vez, y el de la fecha final sí', () => {
    const p = conInteres();
    expect(upcomingInterest([p], '2027-01-15', '2027-02-15')).toBe(22.21);
  });

  it('ignora los planes sin intereses y los que no están activos', () => {
    expect(upcomingInterest([plan()], '2027-01-01', '2030-01-01')).toBe(0);
    expect(
      upcomingInterest([conInteres({ status: 'cancelled' })], '2027-01-01', '2030-01-01'),
    ).toBe(0);
  });

  it('para un pago futuro, lo exigible incluye el interés de las cuotas que se facturarán antes', () => {
    const p = conInteres();
    // Hoy (20 de enero) el saldo ya trae el interés de la cuota 1: 1200 + 24. Para el pago del 20 de marzo se habrán
    // facturado 3 cuotas: lo exigible es 3 × 113.47 aunque el interés de las cuotas 2 y 3 aún no se registre.
    expect(dueNow(1224, [p], '2027-01-20')).toBe(113.47);
    expect(dueNow(1224, [p], '2027-03-20', '2027-01-20')).toBe(340.41);
    // Sin decir hasta cuándo está registrado, se supone que todo lo anterior ya está en el saldo (como siempre).
    expect(dueNow(1224, [p], '2027-03-20')).toBe(297.81);
  });
});

describe('installmentPlanInputSchema con tasa', () => {
  const ok = { installments_count: 12, first_billing_date: '2027-01-15' };

  it('la tasa es opcional: sin ella son cuotas sin intereses', () => {
    const parsed = installmentPlanInputSchema.safeParse(ok);
    expect(parsed.success && parsed.data.interest_rate_annual).toBeUndefined();
  });

  it('acepta una tasa entre 0 y 100 y la conserva', () => {
    for (const rate of [0, 0.01, 24, 59.99, 100]) {
      const parsed = installmentPlanInputSchema.safeParse({ ...ok, interest_rate_annual: rate });
      expect(parsed.success && parsed.data.interest_rate_annual).toBe(rate);
    }
  });

  it('rechaza una tasa negativa, mayor a 100 o que no es número', () => {
    for (const rate of [-1, 100.01, 500, Number.NaN]) {
      expect(
        installmentPlanInputSchema.safeParse({ ...ok, interest_rate_annual: rate }).success,
      ).toBe(false);
    }
  });
});
