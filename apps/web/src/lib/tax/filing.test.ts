import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type Row } from '@/lib/monthly/fake-db';
import { filingAlert, filingMailNote, filingWindow, loadFilingReminder } from './filing';

const ANA = 'a0a00000-0000-4000-8000-000000000001';
const BETO = 'b0b00000-0000-4000-8000-000000000002';
const TX = 'c0c00000-0000-4000-8000-000000000003';

let db: ReturnType<typeof fakeDb>;
let session: { id: string } | null;
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => {
    db.client.auth.getUser = (async () => ({ data: { user: session }, error: null })) as never;
    return db.client;
  },
}));
const { setActivityExpenseAction, setTaxFiledAction } = await import('./actions');

const income = (extra: Row = {}): Row => ({
  id: 'i1', user_id: ANA, income_date: '2026-06-30', is_collected: true, deleted_at: null, ...extra,
});
const remind = (incomes: Row[], today = '2027-03-15', country: string | null = 'SV', records: Row[] = []) =>
  loadFilingReminder(fakeDb({ income_entries: incomes, tax_records: records }).client, ANA, country, today);

describe('recordatorio de la declaración', () => {
  it.each([
    ['2026-04-01', null],
    ['2027-02-28', null],
    ['2027-03-01', { year: 2026, daysLeft: 60 }],
    ['2027-04-30', { year: 2026, daysLeft: 0 }],
    ['2027-05-01', null],
  ])('el %s', (today, expected) => {
    expect(filingWindow(today)).toEqual(expected);
  });

  it('solo a quien vive en El Salvador y cobró algo ese año', async () => {
    expect(await remind([income()])).toMatchObject({ year: 2026 });
    expect(await remind([income()], '2027-03-15', null)).toMatchObject({ year: 2026 });
    expect(await remind([income()], '2027-03-15', 'GT')).toBeNull();
    expect(await remind([income({ user_id: BETO })])).toBeNull();
    expect(await remind([income({ income_date: '2027-01-05' })])).toBeNull();
    expect(await remind([income({ is_collected: false })])).toBeNull();
  });

  it('se calla cuando el usuario dice que ya declaró ese año, no otro', async () => {
    const filed = (fiscal_year: number) => [{ id: 'r', user_id: ANA, fiscal_year, fiscal_period: 'declarada' }];
    expect(await remind([income()], '2027-03-15', 'SV', filed(2026))).toBeNull();
    expect(await remind([income()], '2027-03-15', 'SV', filed(2025))).not.toBeNull();
  });

  it('el aviso se vuelve urgente la última semana', () => {
    expect(filingAlert({ year: 2026, daysLeft: 30 })).toEqual({
      severity: 'warning',
      title: 'Declaración de renta 2026: vence el 30 de abril, en 30 días',
    });
    expect(filingAlert({ year: 2026, daysLeft: 1 })).toMatchObject({ severity: 'critical', title: expect.stringContaining('mañana') });
    expect(filingAlert({ year: 2026, daysLeft: 0 }).title).toContain('hoy');
    expect(filingMailNote({ year: 2026, daysLeft: 30 })).toContain('30 de abril');
  });
});

describe('marcas de la renta', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2027-03-15T18:00:00Z'), toFake: ['Date'] });
    session = { id: ANA };
    db = fakeDb({
      transactions: [{ id: TX, user_id: ANA, kind: 'expense', is_tax_deductible: false }],
      tax_records: [{ id: 'aj', user_id: ANA, fiscal_year: 2026, fiscal_period: 'ajuste' }],
    });
    return () => vi.useRealTimers();
  });

  it('marca y desmarca un gasto propio', async () => {
    expect(await setActivityExpenseAction(TX, true)).toBe(true);
    expect(db.tables.transactions![0]!.is_tax_deductible).toBe(true);
    expect(await setActivityExpenseAction(TX, false)).toBe(true);
    expect(db.tables.transactions![0]!.is_tax_deductible).toBe(false);
  });

  it('no marca el gasto de otra persona, ni sin sesión, ni un id inválido', async () => {
    session = { id: BETO };
    expect(await setActivityExpenseAction(TX, true)).toBe(false);
    session = null;
    expect(await setActivityExpenseAction(TX, true)).toBe(false);
    expect(await setActivityExpenseAction('x', true)).toBe(false);
    expect(db.tables.transactions![0]!.is_tax_deductible).toBe(false);
  });

  it('guarda y quita «ya declaré» sin tocar las correcciones del año', async () => {
    expect(await setTaxFiledAction(2026, true)).toBe(true);
    expect(db.tables.tax_records!.map((r) => r.fiscal_period)).toEqual(['ajuste', 'declarada']);
    expect(await setTaxFiledAction(2026, false)).toBe(true);
    expect(db.tables.tax_records!.map((r) => r.fiscal_period)).toEqual(['ajuste']);
  });

  it('no acepta un año que no ha terminado', async () => {
    expect(await setTaxFiledAction(2027, true)).toBe(false);
    expect(await setTaxFiledAction(2025, true)).toBe(false);
  });
});
