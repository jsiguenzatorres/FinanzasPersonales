import { describe, expect, it } from 'vitest';
import { installmentUpdateFor, previewInstallmentEdit, readInstallmentPlanChanges } from './edit';

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe('readInstallmentPlanChanges', () => {
  it('lee el número de cuotas y el primer corte', () => {
    const r = readInstallmentPlanChanges(
      formData({ installments_count: '6', first_billing_date: '2027-02-15' }),
      '2026-12-10',
    );
    expect(r).toEqual({
      ok: true,
      changes: { installments_count: 6, first_billing_date: '2027-02-15' },
    });
  });

  it('rechaza menos de 2 cuotas, más de 60 y los números no enteros', () => {
    for (const count of ['1', '61', '2.5', 'abc', '']) {
      const r = readInstallmentPlanChanges(
        formData({ installments_count: count, first_billing_date: '2027-02-15' }),
        null,
      );
      expect(r.ok).toBe(false);
    }
  });

  it('rechaza una fecha inválida o vacía', () => {
    for (const date of ['', '15/02/2027', '2027-13-45']) {
      const r = readInstallmentPlanChanges(
        formData({ installments_count: '3', first_billing_date: date }),
        null,
      );
      expect(r.ok).toBe(false);
    }
  });

  it('el primer corte no puede ser anterior a la compra, pero sí el mismo día', () => {
    const antes = readInstallmentPlanChanges(
      formData({ installments_count: '3', first_billing_date: '2026-12-09' }),
      '2026-12-10',
    );
    expect(antes).toEqual({
      ok: false,
      error: 'El primer corte de las cuotas no puede ser anterior a la compra.',
    });
    const mismoDia = readInstallmentPlanChanges(
      formData({ installments_count: '3', first_billing_date: '2026-12-10' }),
      '2026-12-10',
    );
    expect(mismoDia.ok).toBe(true);
  });

  it('sin fecha de compra conocida no pone límite', () => {
    const r = readInstallmentPlanChanges(
      formData({ installments_count: '3', first_billing_date: '2020-01-01' }),
      null,
    );
    expect(r.ok).toBe(true);
  });
});

describe('installmentUpdateFor', () => {
  it('recalcula la cuota con el total de la compra', () => {
    expect(
      installmentUpdateFor(90, { installments_count: 6, first_billing_date: '2027-02-15' }),
    ).toEqual({
      ok: true,
      update: { installments_count: 6, installment_amount: 15, first_billing_date: '2027-02-15' },
    });
  });

  it('un total que no se divide exacto redondea a centavos (la última absorbe la diferencia)', () => {
    const r = installmentUpdateFor(100, {
      installments_count: 3,
      first_billing_date: '2027-02-15',
    });
    expect(r).toMatchObject({ ok: true, update: { installment_amount: 33.33 } });
  });

  it('rechaza un monto que no alcanza para tantas cuotas', () => {
    const r = installmentUpdateFor(0.1, {
      installments_count: 12,
      first_billing_date: '2027-02-15',
    });
    expect(r.ok).toBe(false);
  });

  it('cumple la regla de la base: cuota × cuotas difiere del total menos de un centavo por cuota', () => {
    for (const [total, count] of [
      [100, 3],
      [90, 7],
      [1234.56, 12],
      [0.5, 2],
      [999.99, 60],
    ] as const) {
      const r = installmentUpdateFor(total, {
        installments_count: count,
        first_billing_date: '2027-01-01',
      });
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(Math.abs(total - r.update.installment_amount * count)).toBeLessThanOrEqual(
          count * 0.01 + 1e-9,
        );
      }
    }
  });
});

describe('previewInstallmentEdit', () => {
  const plan = {
    total_amount: 90,
    installments_count: 3,
    installment_amount: 30,
    first_billing_date: '2027-01-15',
    status: 'active',
  };

  it('sin cambios: igual que ahora y changed=false', () => {
    const p = previewInstallmentEdit(plan, { count: 3, firstDate: '2027-01-15' }, '2027-02-20');
    expect(p).not.toBeNull();
    expect(p!.changed).toBe(false);
    expect(p!.before).toEqual(p!.after);
    expect(p!.installment_amount).toBe(30);
    expect(p!.last_date).toBe('2027-03-15');
  });

  it('más cuotas: cada una vale menos y lo ya facturado se recalcula', () => {
    // A 2027-02-20 ya pasaron 2 cortes (15 ene y 15 feb): 2 de 3 = $60 facturado, $30 por facturar.
    const p = previewInstallmentEdit(plan, { count: 6, firstDate: '2027-01-15' }, '2027-02-20')!;
    expect(p.changed).toBe(true);
    expect(p.installment_amount).toBe(15);
    expect(p.before.billed).toBe(2);
    expect(p.before.pending_amount).toBe(30);
    expect(p.after.billed).toBe(2);
    expect(p.after.pending_amount).toBe(60);
    expect(p.last_date).toBe('2027-06-15');
  });

  it('mover el primer corte hacia adelante: menos cuotas facturadas', () => {
    const p = previewInstallmentEdit(plan, { count: 3, firstDate: '2027-02-15' }, '2027-02-20')!;
    expect(p.before.billed).toBe(2);
    expect(p.after.billed).toBe(1);
    expect(p.after.pending_amount).toBe(60);
    expect(p.last_date).toBe('2027-04-15');
  });

  it('con cuotas que no dividen exacto muestra la última distinta', () => {
    const p = previewInstallmentEdit(
      { ...plan, total_amount: 100, installment_amount: 33.33 },
      { count: 3, firstDate: '2027-01-15' },
      '2027-01-01',
    )!;
    expect(p.installment_amount).toBe(33.33);
    expect(p.last_amount).toBe(33.34);
  });

  it('devuelve null mientras los datos no sean válidos', () => {
    expect(
      previewInstallmentEdit(plan, { count: NaN, firstDate: '2027-01-15' }, '2027-02-20'),
    ).toBeNull();
    expect(
      previewInstallmentEdit(plan, { count: 1, firstDate: '2027-01-15' }, '2027-02-20'),
    ).toBeNull();
    expect(previewInstallmentEdit(plan, { count: 3, firstDate: '' }, '2027-02-20')).toBeNull();
    expect(
      previewInstallmentEdit(plan, { count: 3, firstDate: '2027-1-5' }, '2027-02-20'),
    ).toBeNull();
  });

  it('no modifica el plan recibido', () => {
    const copia = { ...plan };
    previewInstallmentEdit(plan, { count: 6, firstDate: '2027-02-15' }, '2027-02-20');
    expect(plan).toEqual(copia);
  });
});
