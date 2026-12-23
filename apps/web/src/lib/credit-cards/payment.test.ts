import { describe, expect, it } from 'vitest';
import { minimumPayment } from './payment';

describe('minimumPayment', () => {
  it('es el porcentaje de lo exigible, con piso de $10', () => {
    expect(minimumPayment(1000, 5)).toBe(50);
    expect(minimumPayment(100, 5)).toBe(10);
  });

  it('usa 5 % cuando la tarjeta no trae porcentaje', () => {
    expect(minimumPayment(1000, null)).toBe(50);
  });

  it('nunca pide más de lo que se debe', () => {
    expect(minimumPayment(6, 5)).toBe(6);
  });

  it('sin nada exigible (todo lo que debe son cuotas por facturar) no hay mínimo', () => {
    expect(minimumPayment(0, 5)).toBe(0);
    expect(minimumPayment(-3, 5)).toBe(0);
  });

  it('redondea a centavos', () => {
    expect(minimumPayment(333.33, 5)).toBe(16.67);
  });
});
