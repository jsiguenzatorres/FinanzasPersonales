import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${decodeURIComponent(url)}`);
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const writes = vi.fn();
function table(name: string) {
  const query = {
    select: () => query,
    eq: () => query,
    single: async () => ({ data: null, error: null }),
    maybeSingle: async () => ({ data: name === 'users' ? { plan: 'free' } : null, error: null }),
    insert: async () => ({ error: null }),
    update: (values: object) => {
      writes(name, values);
      return { eq: async () => ({ error: null }) };
    },
    delete: () => ({ eq: async () => ({ error: null }) }),
  };
  return query;
}
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) },
    from: table,
  }),
}));

const { createLoanPortfolioAction, stopLoanRemindersAction, deleteLoanPortfolioAction } = await import(
  '@/lib/loan-portfolio/actions'
);
const { setActivityExpenseAction } = await import('@/lib/tax/actions');
const { PLUS_ONLY } = await import('./access');

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

afterEach(() => {
  vi.unstubAllEnvs();
  writes.mockClear();
});

describe('con los candados puestos, en Gratis', () => {
  it('no se crea un préstamo con interés ni se marca un gasto de la actividad', async () => {
    vi.stubEnv('PLUS_LOCKS', 'on');
    await expect(createLoanPortfolioAction(form({}))).rejects.toThrow(PLUS_ONLY);
    expect(await setActivityExpenseAction('a11ce000-0000-4000-8000-000000000001', true)).toBe(false);
    expect(writes).not.toHaveBeenCalled();
  });

  it('se pueden apagar los recordatorios y borrar lo propio', async () => {
    vi.stubEnv('PLUS_LOCKS', 'on');
    await expect(stopLoanRemindersAction(form({ loan_id: 'l' }))).rejects.toThrow('Recordatorios apagados');
    expect(writes).toHaveBeenCalledWith('loan_portfolio', { reminders_enabled: false });
    await expect(deleteLoanPortfolioAction(form({ loan_id: 'l' }))).rejects.toThrow('REDIRECT:/app/mi-cartera');
  });
});
