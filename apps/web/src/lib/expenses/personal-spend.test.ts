import { describe, expect, it } from 'vitest';
import { personalSpend } from './personal-spend';

const row = (id: string, amount: number, kind = 'expense') => ({ id, amount, kind });

describe('personalSpend', () => {
  it('cuenta las compras con tarjeta, los intereses y las comisiones', () => {
    const rows = [row('a', 40), row('b', 100, 'cc_charge'), row('c', 5, 'interest_paid')];
    expect(personalSpend(rows, [])).toBe(145);
  });

  it('una devolución resta', () => {
    expect(personalSpend([row('a', 100, 'cc_charge'), row('b', 30, 'refund')], [])).toBe(70);
  });

  it('no cuenta lo prestado: la parte, la compra completa o varias personas', () => {
    const rows = [row('a', 100, 'cc_charge'), row('b', 50), row('c', 80, 'cc_charge')];
    const lent = [
      { transaction_id: 'a', linked_amount: 30 },
      { transaction_id: 'b', linked_amount: null },
      { transaction_id: 'c', linked_amount: 50 },
      { transaction_id: 'c', linked_amount: 30 },
    ];
    expect(personalSpend(rows, lent)).toBe(70);
  });
});
