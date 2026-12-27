import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import {
  amountIsFixed,
  occurrenceId,
  occurrenceRows,
  scheduleColumns,
  scheduleOf,
  templateFromExpense,
  templateFromIncome,
  withAmount,
  type RepeatRow,
} from './build';
import { postDueRepeats } from './post';

type Row = Record<string, unknown>;

const REPEAT = '11111111-1111-4111-8111-111111111111';
const base = {
  id: REPEAT,
  user_id: 'u1',
  start_date: '2026-10-05',
  next_run_date: '2026-11-05',
  end_date: null,
  is_active: true,
  auto_create: true,
};
const rent = {
  ...base,
  ...templateFromExpense({
    kind: 'expense',
    amount: 250,
    currency: 'USD',
    account_id: 'a1',
    card_id: null,
    category_id: 'c1',
    merchant_name: 'Alquiler',
    description: null,
    notes: null,
  }),
  frequency: 'monthly',
  day_of_month: 5,
} as unknown as RepeatRow;
const salary = {
  ...base,
  ...templateFromIncome({
    source_name: 'Empresa Ejemplo',
    type: 'salary',
    income_type_id: 't1',
    gross_amount: 500,
    net_amount: 440,
    deductions: [{ name: 'ISSS', type: 'isss', amount: 60 }],
    currency: 'USD',
    account_id: 'a1',
    notes: null,
  }),
  frequency: 'monthly',
  day_of_month: 5,
} as unknown as RepeatRow;

/** Base mínima en memoria: ids únicos, filtros de igualdad y los fallos que se le pidan. */
function fakeDb(repeats: RepeatRow[], accounts = ['a1']) {
  const tables: Record<string, Row[]> = {
    recurrings: repeats.map((r) => ({ ...r })),
    transactions: [],
    income_entries: [],
    accounts: accounts.map((id) => ({ id, is_archived: false })),
    credit_cards: [],
  };
  const failures: { table: string; code: string; when?: (row: Row) => boolean }[] = [];
  const from = (table: string) => {
    const tests: ((row: Row) => boolean)[] = [];
    let action: ((rows: Row[]) => void) | null = null;
    const chain = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), chain),
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), chain),
      lte: (k: string, v: string) => (tests.push((r) => String(r[k]) <= v), chain),
      update: (patch: Row) => (
        (action = (rows) => rows.forEach((r) => Object.assign(r, patch))),
        chain
      ),
      delete: () => (
        (action = (rows) => (tables[table] = tables[table]!.filter((r) => !rows.includes(r)))),
        chain
      ),
      insert: async (row: Row) => {
        const failure = failures.find((f) => f.table === table && (f.when?.(row) ?? true));
        if (failure) return { error: { code: failure.code, message: 'falló' } };
        if (tables[table]!.some((r) => r.id === row.id))
          return { error: { code: '23505', message: 'duplicada' } };
        tables[table]!.push(row);
        return { error: null };
      },
      then: (resolve: (value: unknown) => void) => {
        const rows = tables[table]!.filter((r) => tests.every((t) => t(r)));
        const data = rows.map((r) => ({ ...r }));
        action?.(rows);
        resolve({ data, error: null });
      },
    };
    return chain;
  };
  return { client: { from } as unknown as SupabaseClient<Database>, tables, failures };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('plantilla', () => {
  it('guarda la quincena como marca y la vuelve a leer', () => {
    const columns = scheduleColumns({ frequency: 'semimonthly', day: 15 }, rent.source_metadata);
    expect(columns.frequency).toBe('biweekly');
    expect(scheduleOf({ ...rent, ...columns })).toEqual({ frequency: 'semimonthly', day: 15 });
    const back = scheduleColumns({ frequency: 'biweekly', day: 15 }, columns.source_metadata);
    expect(scheduleOf({ ...rent, ...back }).frequency).toBe('biweekly');
    expect(back.source_metadata).toMatchObject({ merchant_name: 'Alquiler' });
  });
  it('el id depende del movimiento, la fecha y la parte, y es un uuid', () => {
    const id = occurrenceId(REPEAT, '2026-11-05', 'tx');
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(occurrenceId(REPEAT, '2026-11-05', 'tx')).toBe(id);
    expect(
      new Set([
        id,
        occurrenceId(REPEAT, '2026-12-05', 'tx'),
        occurrenceId(REPEAT, '2026-11-05', 'income'),
        occurrenceId('otro', '2026-11-05', 'tx'),
      ]).size,
    ).toBe(4);
  });
  it('un salario conserva bruto y descuentos, y su monto no se cambia suelto', () => {
    const { transaction, income } = occurrenceRows(salary, '2026-11-05');
    expect(transaction).toMatchObject({
      kind: 'income',
      amount: 440,
      description: 'Empresa Ejemplo',
    });
    expect(income).toMatchObject({
      transaction_id: transaction.id,
      type: 'salary',
      gross_amount: 500,
      net_amount: 440,
      is_collected: true,
    });
    expect(income!.deductions).toHaveLength(1);
    expect(amountIsFixed(salary)).toBe(true);
    expect(withAmount(salary, 10).amount).toBe(440);
  });
  it('al cambiar el monto de un ingreso sin descuentos, el bruto lo sigue', () => {
    const plain = { ...salary, amount: 500 };
    expect(occurrenceRows(withAmount(plain, 300), '2026-11-05').income).toMatchObject({
      gross_amount: 300,
      net_amount: 300,
    });
  });
});

describe('postDueRepeats', () => {
  it('pone al día lo atrasado, cada uno con su fecha, y una segunda vez no agrega nada', async () => {
    const db = fakeDb([rent]);
    await postDueRepeats(db.client, '2027-01-10');
    expect(db.tables.transactions!.map((t) => [t.transaction_date, t.amount])).toEqual([
      ['2026-11-05', 250],
      ['2026-12-05', 250],
      ['2027-01-05', 250],
    ]);
    expect(db.tables.recurrings![0]!.next_run_date).toBe('2027-02-05');
    await postDueRepeats(db.client, '2027-01-10');
    expect(db.tables.transactions).toHaveLength(3);
  });
  it('dos pantallas a la vez no lo anotan dos veces', async () => {
    const db = fakeDb([rent, { ...salary, id: 'r2' }]);
    await Promise.all([
      postDueRepeats(db.client, '2026-11-20'),
      postDueRepeats(db.client, '2026-11-20'),
    ]);
    expect(db.tables.transactions).toHaveLength(2);
    expect(db.tables.income_entries).toHaveLength(1);
    expect(db.tables.recurrings!.map((r) => r.next_run_date)).toEqual(['2026-12-05', '2026-12-05']);
  });
  it('no toca lo pausado, lo que pregunta antes, lo futuro ni lo de una cuenta archivada', async () => {
    const db = fakeDb([
      { ...rent, id: 'pausa', is_active: false },
      { ...rent, id: 'pregunta', auto_create: false },
      { ...rent, id: 'futuro', next_run_date: '2027-05-05' },
      { ...rent, id: 'archivada', account_id: 'a9' },
    ]);
    await postDueRepeats(db.client, '2027-01-10');
    expect(db.tables.transactions).toHaveLength(0);
    expect(db.tables.recurrings![3]!.next_run_date).toBe('2026-11-05');
  });
  it('después de la última fecha queda en pausa', async () => {
    const db = fakeDb([{ ...rent, end_date: '2026-12-31' }]);
    await postDueRepeats(db.client, '2027-06-01');
    expect(db.tables.transactions).toHaveLength(2);
    expect(db.tables.recurrings![0]!.is_active).toBe(false);
  });
  it('si el ingreso no se pudo guardar, quita su movimiento y lo reintenta después', async () => {
    const db = fakeDb([salary]);
    db.failures.push({ table: 'income_entries', code: '500' });
    await postDueRepeats(db.client, '2026-11-20');
    expect(db.tables.transactions).toHaveLength(0);
    expect(db.tables.recurrings![0]!.next_run_date).toBe('2026-11-05');
    db.failures.length = 0;
    await postDueRepeats(db.client, '2026-11-20');
    expect(db.tables.transactions).toHaveLength(1);
    expect(db.tables.income_entries).toHaveLength(1);
  });
  it('si el tipo de ingreso ya no existe, lo guarda sin él', async () => {
    const db = fakeDb([salary]);
    db.failures.push({ table: 'income_entries', code: '23503', when: (r) => !!r.income_type_id });
    await postDueRepeats(db.client, '2026-11-20');
    expect(db.tables.income_entries).toMatchObject([{ income_type_id: null, type: 'salary' }]);
  });
});
