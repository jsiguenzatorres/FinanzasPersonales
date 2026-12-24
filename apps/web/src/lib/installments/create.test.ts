import { describe, expect, it } from 'vitest';
import { readInstallmentForm } from './create';

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const on = (extra: Record<string, string> = {}) =>
  formData({
    installments_enabled: 'on',
    installments_count: '3',
    first_billing_date: '2027-01-15',
    ...extra,
  });

describe('readInstallmentForm', () => {
  it('sin la casilla marcada no hay plan, aunque lleguen los demás campos', () => {
    expect(
      readInstallmentForm(
        formData({ installments_count: '3', first_billing_date: '2027-01-15' }),
        '2027-01-10',
      ),
    ).toEqual({
      ok: true,
      plan: null,
    });
  });

  it('con la casilla marcada devuelve el plan', () => {
    expect(readInstallmentForm(on(), '2027-01-10')).toEqual({
      ok: true,
      plan: { installments_count: 3, first_billing_date: '2027-01-15' },
    });
  });

  it('acepta que el primer corte sea el mismo día de la compra', () => {
    expect(readInstallmentForm(on({ first_billing_date: '2027-01-10' }), '2027-01-10').ok).toBe(
      true,
    );
  });

  it('rechaza un primer corte anterior a la compra', () => {
    const result = readInstallmentForm(on({ first_billing_date: '2027-01-09' }), '2027-01-10');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('anterior a la compra');
  });

  it('rechaza un número de cuotas fuera de 2 a 60 o que no es entero', () => {
    for (const count of ['0', '1', '61', '2.5', '-3', 'x', '']) {
      expect(readInstallmentForm(on({ installments_count: count }), '2027-01-10').ok).toBe(false);
    }
  });

  it('rechaza una fecha mal escrita o ausente', () => {
    expect(readInstallmentForm(on({ first_billing_date: '15/01/2027' }), '2027-01-10').ok).toBe(
      false,
    );
    expect(readInstallmentForm(on({ first_billing_date: '' }), '2027-01-10').ok).toBe(false);
  });

  it('rechaza una fecha con formato correcto pero que no existe', () => {
    for (const date of ['2027-13-45', '2027-02-30', '2027-00-10']) {
      const result = readInstallmentForm(on({ first_billing_date: date }), '2027-01-10');
      expect(result).toEqual({ ok: false, error: 'Indica una fecha válida para el primer corte.' });
    }
  });
});
