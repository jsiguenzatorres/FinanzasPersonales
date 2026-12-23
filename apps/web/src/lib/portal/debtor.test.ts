import { beforeEach, describe, expect, it, vi } from 'vitest';

type Result = { data: Array<{ id: string }> | null; error: { message: string } | null };

let familyResult: Result;
let portfolioResult: Result;
const calls: Array<{ table: string; filters: Array<[string, ...unknown[]]> }> = [];

function query(table: string, result: () => Result) {
  const entry = { table, filters: [] as Array<[string, ...unknown[]]> };
  calls.push(entry);
  const chain = {
    select: () => chain,
    eq: (col: string, val: unknown) => {
      entry.filters.push(['eq', col, val]);
      return chain;
    },
    is: (col: string, val: unknown) => {
      entry.filters.push(['is', col, val]);
      return chain;
    },
    limit: () => Promise.resolve(result()),
  };
  return chain;
}

vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) =>
      table === 'family_loans' ? query(table, () => familyResult) : query(table, () => portfolioResult),
  }),
}));

const { isRegisteredDebtorEmail } = await import('./debtor');

beforeEach(() => {
  calls.length = 0;
  familyResult = { data: [], error: null };
  portfolioResult = { data: [], error: null };
});

describe('isRegisteredDebtorEmail', () => {
  it('true si figura en un préstamo familiar', async () => {
    familyResult = { data: [{ id: 'fl-1' }], error: null };
    expect(await isRegisteredDebtorEmail('deudor@test.com')).toBe(true);
  });

  it('true si figura en la cartera con interés', async () => {
    portfolioResult = { data: [{ id: 'lp-1' }], error: null };
    expect(await isRegisteredDebtorEmail('deudor@test.com')).toBe(true);
  });

  it('false si no figura en ninguno', async () => {
    expect(await isRegisteredDebtorEmail('nadie@test.com')).toBe(false);
  });

  it('null (no se pudo comprobar) si cualquiera de las dos consultas falla', async () => {
    familyResult = { data: null, error: { message: 'boom' } };
    expect(await isRegisteredDebtorEmail('deudor@test.com')).toBeNull();

    familyResult = { data: [], error: null };
    portfolioResult = { data: null, error: { message: 'boom' } };
    expect(await isRegisteredDebtorEmail('deudor@test.com')).toBeNull();
  });

  it('busca por el correo exacto y no cuenta préstamos de cartera borrados', async () => {
    await isRegisteredDebtorEmail('deudor@test.com');

    const family = calls.find((c) => c.table === 'family_loans')!;
    const portfolio = calls.find((c) => c.table === 'loan_portfolio')!;
    expect(family.filters).toContainEqual(['eq', 'person_email', 'deudor@test.com']);
    expect(portfolio.filters).toContainEqual(['eq', 'borrower_email', 'deudor@test.com']);
    expect(portfolio.filters).toContainEqual(['is', 'deleted_at', null]);
  });
});
