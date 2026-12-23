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

const resolveItem = vi.fn();
vi.mock('@/lib/catalogs/queries', () => ({
  resolveCatalogItem: (...args: unknown[]) => resolveItem(...args),
}));

const insertSingle = vi.fn();
const insertMock = vi.fn(() => ({ select: () => ({ single: insertSingle }) }));
const existingSingle = vi.fn();
const updateEq = vi.fn();
const updateMock = vi.fn(() => ({ eq: updateEq }));
const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn(() => ({
    insert: insertMock,
    update: updateMock,
    select: () => ({ eq: () => ({ single: existingSingle }) }),
  })),
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { createIncomeAction, editIncomeAction } = await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';
const INCOME_ID = '44444444-4444-4444-8444-444444444444';
const TYPE_LABORAL = '55555555-5555-4555-8555-555555555555';
const TYPE_COMISIONES = '66666666-6666-4666-8666-666666666666';

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

// Pendiente de cobro (sin is_collected) para no tocar las transacciones: lo que se prueba es el tipo.
const ingreso = (extra: Record<string, string> = {}) =>
  formData({
    income_type_id: TYPE_LABORAL,
    source_name: 'Empresa Ejemplo',
    gross_amount: '1000',
    net_amount: '1000',
    currency: 'USD',
    income_date: '2026-12-01',
    account_id: ACCOUNT_ID,
    expected_date: '2026-12-15',
    ...extra,
  });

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
  resolveItem.mockResolvedValue({ id: TYPE_LABORAL, label: 'Ingreso laboral', behavior: 'salary' });
  insertSingle.mockResolvedValue({ data: { id: INCOME_ID }, error: null });
  existingSingle.mockResolvedValue({
    data: { transaction_id: null, income_type_id: TYPE_LABORAL },
  });
  updateEq.mockResolvedValue({ error: null });
});

describe('tipo de ingreso al crear', () => {
  it('guarda el tipo elegido del catálogo y deduce de él el valor interno', async () => {
    const url = await redirectOf(() => createIncomeAction(ingreso()));
    expect(url).toBe('/app/ingresos');
    expect(resolveItem).toHaveBeenCalledWith(mockSupabase, 'income_type', TYPE_LABORAL);
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ income_type_id: TYPE_LABORAL, type: 'salary' }),
    );
  });

  it('un tipo propio se apoya en el valor interno que el usuario eligió al crearlo', async () => {
    resolveItem.mockResolvedValue({
      id: TYPE_COMISIONES,
      label: 'Comisiones',
      behavior: 'business',
    });
    await redirectOf(() => createIncomeAction(ingreso({ income_type_id: TYPE_COMISIONES })));
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ income_type_id: TYPE_COMISIONES, type: 'business' }),
    );
  });

  it('un tipo que no existe, no es tuyo o está oculto se rechaza sin guardar', async () => {
    resolveItem.mockResolvedValue(null);
    const url = await redirectOf(() =>
      createIncomeAction(ingreso({ income_type_id: TYPE_COMISIONES })),
    );
    expect(url).toContain('/app/ingresos/nueva?error=');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('sin elegir tipo se rechaza', async () => {
    const url = await redirectOf(() => createIncomeAction(ingreso({ income_type_id: '' })));
    expect(url).toContain('/app/ingresos/nueva?error=');
    expect(resolveItem).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });
});

describe('tipo de ingreso al editar', () => {
  const edicion = (extra: Record<string, string> = {}) =>
    ingreso({ income_id: INCOME_ID, ...extra });

  it('acepta el tipo que el ingreso ya tenía aunque se haya ocultado', async () => {
    await redirectOf(() => editIncomeAction(edicion()));
    expect(resolveItem).toHaveBeenCalledWith(
      mockSupabase,
      'income_type',
      TYPE_LABORAL,
      TYPE_LABORAL,
    );
  });

  it('cambia el tipo y su valor interno', async () => {
    resolveItem.mockResolvedValue({
      id: TYPE_COMISIONES,
      label: 'Comisiones',
      behavior: 'business',
    });
    const url = await redirectOf(() =>
      editIncomeAction(edicion({ income_type_id: TYPE_COMISIONES })),
    );
    expect(url).toBe(`/app/ingresos/${INCOME_ID}`);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ income_type_id: TYPE_COMISIONES, type: 'business' }),
    );
  });

  it('un tipo no permitido vuelve al formulario sin guardar', async () => {
    resolveItem.mockResolvedValue(null);
    const url = await redirectOf(() =>
      editIncomeAction(edicion({ income_type_id: TYPE_COMISIONES })),
    );
    expect(url).toContain(`/app/ingresos/${INCOME_ID}/editar?error=`);
    expect(updateMock).not.toHaveBeenCalled();
  });
});
