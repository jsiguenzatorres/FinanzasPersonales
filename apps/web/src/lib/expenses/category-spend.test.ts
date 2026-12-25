import { describe, expect, it } from 'vitest';
import { monthlyAverageByGroup, spentInCategory } from './category-spend';

/** Base falsa que, como la real, entrega 1,000 filas como máximo. */
function db(rows: { amount: number; kind: string; category_id: string }[], fail = false) {
  const query = (list: unknown[]) => {
    const q = {
      select: () => q,
      eq: () => q,
      neq: () => q,
      is: () => q,
      gte: () => q,
      lte: () => q,
      order: () => q,
      in: (column: string, ids: string[]) =>
        column === 'category_id' ? query(rows.filter((r) => ids.includes(r.category_id))) : q,
      range: async (from: number, to: number) =>
        fail
          ? { data: null, error: 'x' }
          : { data: list.slice(from, Math.min(to + 1, from + 1000)), error: null },
      then: (done: (r: unknown) => unknown) => Promise.resolve({ data: [{ id: 'hija' }], error: null }).then(done),
    };
    return q;
  };
  return { from: () => query(rows) } as never;
}
const RANGE = { from: '2026-12-01', to: '2026-12-31' };
const many = Array.from({ length: 2500 }, () => ({ amount: 0.1, kind: 'expense', category_id: 'hija' }));

describe('gasto por categoría', () => {
  it('suma más de 1,000 movimientos, con subcategorías y reembolsos', async () => {
    const rows = [
      ...many,
      { amount: 10, kind: 'cc_charge', category_id: 'madre' },
      { amount: 5, kind: 'refund', category_id: 'madre' },
      { amount: 99, kind: 'expense', category_id: 'otra' },
    ];
    expect(await spentInCategory(db(rows), 'u', 'madre', RANGE)).toBe(255);
  });

  it('si no se pudo leer falla, y las sugerencias quedan vacías', async () => {
    await expect(spentInCategory(db(many, true), 'u', 'madre', RANGE)).rejects.toThrow();
    expect((await monthlyAverageByGroup(db(many, true), 'u', RANGE, new Map())).size).toBe(0);
  });

  it('el promedio junta las subcategorías en su grupo', async () => {
    const average = await monthlyAverageByGroup(db(many), 'u', RANGE, new Map([['hija', 'madre']]));
    expect(average.get('madre')).toBeCloseTo(250 / 3);
  });
});
