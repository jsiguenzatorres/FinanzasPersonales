import { describe, expect, it } from 'vitest';
import {
  leftoverByCategory,
  previousMonthStart,
  rolloverTotal,
  syncRollover,
  type RolloverBudget,
} from './rollover';

const line = (
  category_id: string,
  allocated_amount: number,
  spent_amount: number,
  rollover_amount = 0,
) => ({
  category_id,
  allocated_amount,
  spent_amount,
  rollover_amount,
});

describe('leftoverByCategory', () => {
  it('pasa lo que no se gastó, contando lo que ya venía de antes', () => {
    const leftover = leftoverByCategory([line('comida', 100, 60.1, 20), line('ocio', 50, 50)]);
    expect(leftover.get('comida')).toBe(59.9);
    expect(leftover.get('ocio')).toBe(0);
  });

  it('no descuenta lo gastado de más', () => {
    expect(leftoverByCategory([line('comida', 100, 130)]).get('comida')).toBe(0);
  });
});

it('suma lo que vino del mes anterior', () => {
  expect(rolloverTotal([{ rollover_amount: 0.1 }, { rollover_amount: 0.2 }])).toBe(0.3);
});

it.each([
  ['2026-12-01', '2026-11-01'],
  ['2027-01-01', '2026-12-01'],
  ['2027-03-01', '2027-02-01'],
])('el mes anterior a %s empieza el %s', (month, previous) => {
  expect(previousMonthStart(month)).toBe(previous);
});

/** Base de mentira: el presupuesto anterior, sus líneas y las del actual. Apunta lo que se escribe. */
function fakeDb(options: {
  previous?: ReturnType<typeof line>[];
  current: ReturnType<typeof line>[];
  fail?: boolean;
}) {
  const updates: Record<string, number> = {};
  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    let change: { rollover_amount: number } | undefined;
    const result = () => {
      if (change) {
        updates[String(filters.id)] = change.rollover_amount;
        return { error: null };
      }
      if (table === 'budgets') {
        if (options.fail) return { data: null, error: { message: 'sin conexión' } };
        return { data: options.previous ? { id: 'anterior' } : null, error: null };
      }
      const lines = filters.budget_id === 'anterior' ? options.previous : options.current;
      return { data: lines?.map((l) => ({ ...l, id: l.category_id })), error: null };
    };
    const chain: Record<string, unknown> = {
      select: () => chain,
      is: () => chain,
      order: () => chain,
      limit: () => chain,
      eq: (column: string, value: unknown) => ((filters[column] = value), chain),
      update: (value: { rollover_amount: number }) => ((change = value), chain),
      maybeSingle: () => Promise.resolve(result()),
      then: (resolve: (value: unknown) => unknown) => resolve(result()),
    };
    return chain;
  };
  return { client: { from } as never, updates };
}

const budget: RolloverBudget = {
  id: 'actual',
  user_id: 'u',
  period_start: '2026-12-01',
  currency: 'USD',
  rollover_unspent: true,
  collab_space_id: null,
};

describe('syncRollover', () => {
  const previous = [line('comida', 100, 70), line('ocio', 50, 90)];

  it('escribe solo las categorías que cambian', async () => {
    const db = fakeDb({
      previous,
      current: [line('comida', 100, 0), line('ocio', 50, 0), line('salud', 20, 0)],
    });
    await syncRollover(db.client, budget);
    expect(db.updates).toEqual({ comida: 30 });
  });

  it('lo deja en cero si la opción se apagó', async () => {
    const db = fakeDb({ previous, current: [line('comida', 100, 0, 30)] });
    await syncRollover(db.client, { ...budget, rollover_unspent: false });
    expect(db.updates).toEqual({ comida: 0 });
  });

  it('lo deja en cero si el mes anterior no tuvo presupuesto', async () => {
    const db = fakeDb({ current: [line('comida', 100, 0, 30)] });
    await syncRollover(db.client, budget);
    expect(db.updates).toEqual({ comida: 0 });
  });

  it('no toca nada si no pudo leer', async () => {
    const db = fakeDb({ previous, current: [line('comida', 100, 0, 30)], fail: true });
    await syncRollover(db.client, budget);
    expect(db.updates).toEqual({});
  });
});
