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
const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn(() => ({ insert: insertMock })),
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { createGoalAction } = await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const TYPE_ID = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';

function meta(extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields: Record<string, string> = {
    name: 'Mi meta',
    goal_type_id: TYPE_ID,
    target_amount: '1000',
    currency: 'USD',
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
    id: TYPE_ID,
    label: 'Comprar una moto',
    behavior: 'purchase',
  });
});

describe('meta nueva: tipo del catálogo', () => {
  it('el valor interno sale del comportamiento del tipo elegido y se guarda su id', async () => {
    const url = await redirectOf(() => createGoalAction(meta()));
    expect(url).toBe('/app/metas');
    expect(resolveCatalogItemMock).toHaveBeenCalledWith(mockSupabase, 'goal_type', TYPE_ID);
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: USER_ID, type: 'purchase', goal_type_id: TYPE_ID }),
    );
  });

  it('un valor interno escrito a mano en el formulario no cuenta: manda el tipo del catálogo', async () => {
    await redirectOf(() => createGoalAction(meta({ type: 'retirement' })));
    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ type: 'purchase' }));
  });

  it('un tipo que no existe, es de otro o es de otra lista vuelve al formulario sin guardar', async () => {
    resolveCatalogItemMock.mockResolvedValue(null);
    const url = await redirectOf(() => createGoalAction(meta()));
    expect(url).toContain('/app/metas/nueva?error=');
    expect(decodeURIComponent(url)).toContain('tipo de meta');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('sin elegir tipo no se guarda ni se consulta el catálogo', async () => {
    const fd = meta();
    fd.delete('goal_type_id');
    const url = await redirectOf(() => createGoalAction(fd));
    expect(url).toContain('/app/metas/nueva?error=');
    expect(resolveCatalogItemMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('un dato inválido (monto) se rechaza con su aviso y sin guardar', async () => {
    const url = await redirectOf(() => createGoalAction(meta({ target_amount: '0' })));
    expect(url).toContain('/app/metas/nueva?error=');
    expect(insertMock).not.toHaveBeenCalled();
  });
});
