import { describe, expect, it } from 'vitest';
import { calculateSvPayrollDeductions } from './sv-payroll';

describe('calculateSvPayrollDeductions', () => {
  it('no retiene renta hasta $550 de base', () => {
    // 600 − 18 − 43.50 = 538.50
    expect(calculateSvPayrollDeductions(600)).toEqual({
      isss: 18,
      afp: 43.5,
      isr: 0,
      taxableBase: 538.5,
      totalDeductions: 61.5,
      netAmount: 538.5,
    });
  });

  it.each([
    // [salario, base, renta]
    [800, 718, 34.47], // 17.67 + 10 % de 168
    [1500, 1361.25, 153.2], // 60 + 20 % de 466.01
    [3000, 2752.5, 502.89], // 288.57 + 30 % de 714.40
  ])('salario %d: base %d, renta %d', (gross, taxableBase, isr) => {
    expect(calculateSvPayrollDeductions(gross)).toMatchObject({ taxableBase, isr });
  });

  it('hasta $9,100 al año resta la deducción de $1,600 antes de la tabla', () => {
    // 750 − 22.50 − 54.38 = 673.13; menos 133.33 queda en el tramo exento
    expect(calculateSvPayrollDeductions(750)).toMatchObject({ taxableBase: 673.13, isr: 0 });
    // 758.33 × 12 = 9,099.96: todavía entra
    expect(calculateSvPayrollDeductions(758.33).isr).toBe(0);
    // 758.34 × 12 = 9,100.08: ya no
    expect(calculateSvPayrollDeductions(758.34)).toMatchObject({ taxableBase: 680.61, isr: 30.73 });
  });

  it('el ISSS tiene tope de $30', () => {
    expect(calculateSvPayrollDeductions(1000).isss).toBe(30);
    expect(calculateSvPayrollDeductions(2500).isss).toBe(30);
  });

  it('la AFP no tiene tope', () => {
    expect(calculateSvPayrollDeductions(10_000).afp).toBe(725);
  });
});
