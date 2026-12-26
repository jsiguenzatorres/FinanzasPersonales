import { describe, expect, it } from 'vitest';
import { budgetSpend } from './spend';

const parents = new Map([['farmacia', 'salud']]);
const row = (id: string, amount: number, category_id: string | null, kind = 'expense') => ({ id, amount, category_id, kind });

describe('lo ya gastado al crear un presupuesto', () => {
  it('suma las subcategorías en su grupo y resta los reembolsos', () => {
    const rows = [
      row('a', 20, 'salud'),
      row('b', 15.1, 'farmacia', 'cc_charge'),
      row('c', 5, 'salud', 'refund'),
      row('d', 99, 'otra'),
      row('e', 3, null),
    ];
    expect(budgetSpend(rows, [], parents, ['salud', 'hogar'])).toEqual(
      new Map([
        ['salud', 30.1],
        ['hogar', 0],
      ]),
    );
  });

  it('no cuenta lo que se prestó a un familiar, completo o en parte', () => {
    const rows = [row('a', 100, 'salud'), row('b', 40, 'salud'), row('c', 10, 'salud')];
    const loans = [
      { transaction_id: 'a', linked_amount: 60 },
      { transaction_id: 'b', linked_amount: null },
      { transaction_id: 'de-otro-mes', linked_amount: null },
    ];
    expect(budgetSpend(rows, loans, parents, ['salud']).get('salud')).toBe(50);
  });
});
