import { beforeEach, describe, expect, it, vi } from 'vitest';
import { directionOf } from '@/lib/import/balance';
import { EXPENSE_KINDS } from '@/lib/dashboard/panel/facts';
import { balanceDifference, correctionKind, parseBalance } from './reconcile';

class RedirectSignal extends Error {
  constructor(public url: string) {
    super(url);
  }
}
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const TX = '33333333-3333-4333-8333-333333333333';
const CATEGORY = '44444444-4444-4444-8444-444444444444';

let account: Record<string, unknown> | null;
let insertError: { code: string; message: string } | null;
let undone: { id: string }[];
const insert = vi.fn();
const update = vi.fn();
const filters: unknown[][] = [];
const supabase = {
  auth: { getUser: async () => ({ data: { user: { id: USER } } }) },
  from: () => {
    const chain = {
      eq: (...args: unknown[]) => (filters.push(args), chain),
      is: () => chain,
      maybeSingle: async () => ({ data: account }),
      select: () => ({ ...chain, data: undone, error: null }),
      insert: async (row: unknown) => (insert(row), { error: insertError }),
      update: (row: unknown) => (update(row), chain),
    };
    return chain;
  },
};
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => supabase }));
const { reconcileAccountAction, undoAdjustmentAction } = await import('./reconcile-actions');

async function go(action: (fd: FormData) => Promise<unknown>, fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  try {
    await action(fd);
  } catch (err) {
    if (err instanceof RedirectSignal) return decodeURIComponent(err.url);
    throw err;
  }
  throw new Error('Se esperaba un redirect');
}
const reconcile = (real: string, extra: Record<string, string> = {}) =>
  go(reconcileAccountAction, {
    account_id: ACCOUNT,
    adjustment_id: TX,
    seen_balance: '100.10',
    real_balance: real,
    ...extra,
  });

beforeEach(() => {
  vi.clearAllMocks();
  filters.length = 0;
  account = { id: ACCOUNT, name: 'Ahorro', currency: 'USD', balance: 100.1 };
  insertError = null;
  undone = [{ id: TX }];
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('cálculo', () => {
  it('la diferencia es exacta en centavos', () => {
    expect(balanceDifference(0.3, 0.1)).toBe(0.2);
    expect(balanceDifference(87.8, 100.1)).toBe(-12.3);
    expect(balanceDifference(-20, 5.05)).toBe(-25.05);
    expect(balanceDifference(100.1, 100.1)).toBe(0);
  });
  it('acepta sobregiros y coma decimal, y rechaza lo que no es un saldo', () => {
    expect(parseBalance('430.5')).toBe(430.5);
    expect(parseBalance('430,50')).toBe(430.5);
    expect(parseBalance('-12')).toBe(-12);
    expect(parseBalance('0')).toBe(0);
    for (const bad of ['', ' ', 'abc', '1.234', '1e5', '99999999999', null]) {
      expect(parseBalance(bad)).toBeNull();
    }
  });
  it('el tipo lleva el signo correcto y un ajuste no cuenta como gasto', () => {
    expect(directionOf(correctionKind(5, false), 'account')).toBe('in');
    expect(directionOf(correctionKind(5, true), 'account')).toBe('in');
    expect(directionOf(correctionKind(-5, false), 'account')).toBe('out');
    expect(directionOf(correctionKind(-5, true), 'account')).toBe('out');
    expect(EXPENSE_KINDS).not.toContain(correctionKind(5, false));
    expect(EXPENSE_KINDS).not.toContain(correctionKind(-5, false));
    expect(EXPENSE_KINDS).toContain(correctionKind(-5, true));
  });
});

describe('reconcileAccountAction', () => {
  it('con menos dinero registra una salida que no es gasto', async () => {
    expect(await reconcile('87.80', { note: ' Comisión ' })).toContain('message=');
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: TX,
        account_id: ACCOUNT,
        user_id: USER,
        kind: 'transfer_out',
        amount: 12.3,
        currency: 'USD',
        reference: 'balance_adjustment',
        notes: 'Comisión',
      }),
    );
    expect(filters).toContainEqual(['user_id', USER]);
  });
  it('con más dinero registra un ajuste a favor, aunque llegue «gasto»', async () => {
    await reconcile('150', { reason: 'expense' });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'adjustment', amount: 49.9 }),
    );
  });
  it('un gasto olvidado va a Gastos con su categoría, sin la marca de ajuste', async () => {
    await reconcile('90', { reason: 'expense', category_id: CATEGORY });
    const row = insert.mock.calls[0]![0];
    expect(row).toMatchObject({ kind: 'expense', amount: 10.1, category_id: CATEGORY });
    expect(row).not.toHaveProperty('reference');
  });
  it('no registra nada si ya cuadra, si el saldo cambió, si no es un número o si la cuenta no es suya', async () => {
    expect(await reconcile('100.10')).toContain('ya cuadra');
    expect(await reconcile('90', { seen_balance: '80' })).toContain('cambió');
    expect(await reconcile('90', { seen_balance: '' })).toContain('cambió');
    expect(await reconcile('mucho')).toContain('error=');
    account = null;
    expect(await reconcile('90')).toContain('No se encontró');
    expect(insert).not.toHaveBeenCalled();
  });
  it('enviar dos veces el mismo formulario no es un error; otro fallo sí', async () => {
    insertError = { code: '23505', message: 'duplicada' };
    expect(await reconcile('90')).toContain('message=');
    insertError = { code: '500', message: 'sin conexión' };
    expect(await reconcile('90')).toContain('error=');
  });
});

describe('undoAdjustmentAction', () => {
  const undo = () => go(undoAdjustmentAction, { account_id: ACCOUNT, adjustment_id: TX });
  it('borra solo un ajuste propio de esa cuenta', async () => {
    expect(await undo()).toContain('Ajuste deshecho');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ deleted_by: USER }));
    expect(filters).toEqual(
      expect.arrayContaining([
        ['id', TX],
        ['user_id', USER],
        ['account_id', ACCOUNT],
        ['reference', 'balance_adjustment'],
      ]),
    );
  });
  it('avisa si no había nada que deshacer', async () => {
    undone = [];
    expect(await undo()).toContain('error=');
  });
});
