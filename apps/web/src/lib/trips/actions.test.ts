import { beforeEach, describe, expect, it, vi } from 'vitest';

class RedirectSignal extends Error {
  constructor(public url: string) {
    super(`REDIRECT:${url}`);
  }
}

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new RedirectSignal(url);
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

type CatalogItem = { id: string; label: string; behavior: string | null } | null;
const resolveCatalogItemMock = vi.fn<(...args: unknown[]) => Promise<CatalogItem>>();
vi.mock('@/lib/catalogs/queries', () => ({
  resolveCatalogItem: (...args: unknown[]) => resolveCatalogItemMock(...args),
}));

const insertMock = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return Promise.resolve({ error: null });
});
const tripUpdateMock = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return { eq: () => Promise.resolve({ error: null }) };
});
const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn((table: string) => {
    if (table === 'trips') return { update: tripUpdateMock };
    return {
      insert: insertMock,
      select: () => ({
        eq: () => Promise.resolve({ data: [{ amount_local: 25 }, { amount_local: 10 }] }),
      }),
    };
  }),
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { createTripExpenseAction } = await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const TRIP_ID = '33333333-3333-4333-8333-333333333333';
const CATEGORY_ID = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';

function gasto(extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields: Record<string, string> = {
    trip_id: TRIP_ID,
    category_id: CATEGORY_ID,
    description: 'Cena en el centro',
    amount_local: '25',
    currency_local: 'USD',
    expense_date: '2026-12-20',
    ...extra,
  };
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

async function redirectOf(fn: () => Promise<void>): Promise<string> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof RedirectSignal) return err.url;
    throw err;
  }
  throw new Error('Se esperaba un redirect y no ocurrió');
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
  resolveCatalogItemMock.mockResolvedValue({
    id: CATEGORY_ID,
    label: 'Propinas',
    behavior: 'other',
  });
});

describe('gasto de viaje: categoría del catálogo', () => {
  it('el valor interno sale del comportamiento de la categoría elegida y se guarda su id', async () => {
    const url = await redirectOf(() => createTripExpenseAction(gasto()));
    expect(url).toBe(`/app/viajes/${TRIP_ID}`);
    expect(resolveCatalogItemMock).toHaveBeenCalledWith(
      mockSupabase,
      'trip_expense_category',
      CATEGORY_ID,
    );
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: USER_ID,
        trip_id: TRIP_ID,
        category: 'other',
        category_id: CATEGORY_ID,
      }),
    );
  });

  it('un valor interno escrito a mano en el formulario no cuenta: manda la categoría del catálogo', async () => {
    await redirectOf(() => createTripExpenseAction(gasto({ category: 'lodging' })));
    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ category: 'other' }));
  });

  it('el total gastado del viaje se recalcula con la suma de sus gastos', async () => {
    await redirectOf(() => createTripExpenseAction(gasto()));
    expect(tripUpdateMock).toHaveBeenCalledWith({ actual_spent: 35 });
  });

  it('una categoría que no existe, es de otro o es de otra lista vuelve al viaje sin guardar', async () => {
    resolveCatalogItemMock.mockResolvedValue(null);
    const url = await redirectOf(() => createTripExpenseAction(gasto()));
    expect(url).toContain(`/app/viajes/${TRIP_ID}?error=`);
    expect(decodeURIComponent(url)).toContain('categoría');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('sin elegir categoría no se guarda ni se consulta el catálogo', async () => {
    const fd = gasto();
    fd.delete('category_id');
    const url = await redirectOf(() => createTripExpenseAction(fd));
    expect(url).toContain(`/app/viajes/${TRIP_ID}?error=`);
    expect(resolveCatalogItemMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('un dato inválido (monto) se rechaza con su aviso y sin guardar', async () => {
    const url = await redirectOf(() => createTripExpenseAction(gasto({ amount_local: '0' })));
    expect(url).toContain(`/app/viajes/${TRIP_ID}?error=`);
    expect(insertMock).not.toHaveBeenCalled();
  });
});
