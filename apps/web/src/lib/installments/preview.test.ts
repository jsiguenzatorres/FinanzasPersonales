import { describe, expect, it } from 'vitest';
import { buildInstallmentPreview } from './preview';

const base = { total: 1200, count: 12, firstDate: '2027-01-15' };

describe('buildInstallmentPreview', () => {
  it('sin tasa son cuotas sin intereses: el total entre las cuotas y la última absorbe el redondeo', () => {
    expect(buildInstallmentPreview({ total: 100, count: 3, firstDate: '2027-01-15' })).toEqual({
      kind: 'free',
      installment_amount: 33.33,
      last_amount: 33.34,
      last_date: '2027-03-15',
    });
    expect(buildInstallmentPreview({ ...base, rate: 0 })?.kind).toBe('free');
  });

  it('con tasa muestra la cuota, la primera partida en capital e interés y lo que costará financiar', () => {
    // El ejemplo de referencia del diseño: $1,200 al 24 % anual en 12 cuotas.
    expect(buildInstallmentPreview({ ...base, rate: 24 })).toEqual({
      kind: 'interest',
      installment_amount: 113.47,
      last_amount: 113.5,
      last_date: '2027-12-15',
      first_capital: 89.47,
      first_interest: 24,
      total_interest: 161.67,
      total_payable: 1361.67,
      effective_rate: 26.82,
    });
  });

  it('mientras falte o sea inválido un dato no hay vista previa', () => {
    expect(buildInstallmentPreview({ ...base, total: 0 })).toBeNull();
    expect(buildInstallmentPreview({ ...base, total: Number.NaN })).toBeNull();
    expect(buildInstallmentPreview({ ...base, count: 1 })).toBeNull();
    expect(buildInstallmentPreview({ ...base, count: 61 })).toBeNull();
    expect(buildInstallmentPreview({ ...base, count: 2.5 })).toBeNull();
    expect(buildInstallmentPreview({ ...base, firstDate: '' })).toBeNull();
    expect(buildInstallmentPreview({ ...base, firstDate: '15/01/2027' })).toBeNull();
    expect(buildInstallmentPreview({ ...base, rate: -1 })).toBeNull();
    expect(buildInstallmentPreview({ ...base, rate: 101 })).toBeNull();
    expect(buildInstallmentPreview({ ...base, rate: Number.NaN })).toBeNull();
  });

  it('el último corte respeta el fin de mes', () => {
    expect(
      buildInstallmentPreview({ total: 300, count: 3, firstDate: '2027-01-31', rate: 12 })
        ?.last_date,
    ).toBe('2027-03-31');
    expect(
      buildInstallmentPreview({ total: 300, count: 2, firstDate: '2027-01-31', rate: 12 })
        ?.last_date,
    ).toBe('2027-02-28');
  });
});
