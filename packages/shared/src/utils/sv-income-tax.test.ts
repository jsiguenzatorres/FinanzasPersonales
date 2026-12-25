import { describe, expect, it } from 'vitest';
import { estimateSvAnnualTax, svAnnualTaxOn, svDefaultTaxYear, svFilingDeadline } from './sv-income-tax';

const none = {
  salary: 0,
  afp: 0,
  isss: 0,
  otherIncome: 0,
  otherCosts: 0,
  medical: 0,
  education: 0,
  withheld: 0,
};

describe('svAnnualTaxOn', () => {
  it('aplica la tabla del artículo 37', () => {
    expect(svAnnualTaxOn(6_600)).toBe(0);
    expect(svAnnualTaxOn(7_600)).toBe(312.12);
    expect(svAnnualTaxOn(9_142.86)).toBe(466.41);
    expect(svAnnualTaxOn(10_142.86)).toBe(920);
    expect(svAnnualTaxOn(22_857.14)).toBe(3_462.86);
    expect(svAnnualTaxOn(23_857.14)).toBe(3_762.86);
  });
});

describe('estimateSvAnnualTax', () => {
  it('salario de hasta $9,100: deducción fija, sin gastos médicos ni colegiatura', () => {
    // $800 al mes: AFP 58 e ISSS 24.
    const r = estimateSvAnnualTax({ ...none, salary: 9_600, afp: 696, isss: 288, medical: 500, withheld: 413.64 });
    expect(r).toMatchObject({ fixedDeduction: 1_600, medical: 0, taxable: 7_016, tax: 253.72, filing: 'refund' });
    expect(r.balance).toBe(-159.92);
  });

  it('salario mayor: gastos médicos y colegiatura, cada uno hasta $800', () => {
    const r = estimateSvAnnualTax({ ...none, salary: 18_000, afp: 1_305, isss: 360, medical: 1_200, education: 300 });
    expect(r).toMatchObject({ fixedDeduction: 0, medical: 800, education: 300, taxable: 15_235 });
    expect(r.tax).toBe(1_938.43);
    expect(r.filing).toBe('required');
  });

  it('con retención exacta no hay que declarar, salvo desde $60,000', () => {
    const exact = (salary: number) => {
      const { tax } = estimateSvAnnualTax({ ...none, salary });
      return estimateSvAnnualTax({ ...none, salary, withheld: tax }).filing;
    };
    expect(exact(30_000)).toBe('not_required');
    expect(exact(60_001)).toBe('required');
  });

  it('con otras rentas no hay deducción fija y los gastos no pasan de esa renta', () => {
    const r = estimateSvAnnualTax({ ...none, salary: 5_000, otherIncome: 1_000, otherCosts: 4_000 });
    expect(r).toMatchObject({ fixedDeduction: 0, costs: 1_000, taxable: 5_000, tax: 0, filing: 'not_required' });
    expect(estimateSvAnnualTax({ ...none, otherIncome: 1_000, withheld: 100 })).toMatchObject({
      balance: -100,
      filing: 'required',
    });
  });

  it('un salario pequeño con retención corta no queda como obligado', () => {
    expect(estimateSvAnnualTax({ ...none, salary: 9_000 }).filing).toBe('short');
  });
});

describe('plazo y año', () => {
  it('hasta el 30 de abril se mira el año anterior, si tiene reglas', () => {
    expect(svFilingDeadline(2026)).toBe('2027-04-30');
    expect(svDefaultTaxYear('2026-12-25')).toBe(2026);
    expect(svDefaultTaxYear('2026-02-01')).toBe(2026);
    expect(svDefaultTaxYear('2027-04-30')).toBe(2026);
    expect(svDefaultTaxYear('2027-05-01')).toBe(2027);
  });
});
