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

// Lo que la base devuelve al listar el catálogo (la consulta tiene su propio módulo).
const listRows = vi.fn();
vi.mock('./queries', () => ({ listCatalogRows: (...args: unknown[]) => listRows(...args) }));

const singleMock = vi.fn();
const insertMock = vi.fn(() => ({ select: () => ({ single: singleMock }) }));
const finalEq = vi.fn();
const updateMock = vi.fn(() => ({ eq: () => ({ eq: finalEq }) }));
const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn(() => ({ insert: insertMock, update: updateMock })),
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const {
  createCatalogItemQuickAction,
  createCatalogItemAction,
  renameCatalogItemAction,
  setCatalogItemArchivedAction,
} = await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ID_A = '33333333-3333-4333-8333-333333333333';
const ID_B = '44444444-4444-4444-8444-444444444444';

const fila = (id: string, label: string, archived_at: string | null = null) => ({
  id,
  label,
  code: null,
  behavior: null,
  archived_at,
});

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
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
  listRows.mockResolvedValue([fila(ID_A, 'Banco Ejemplo')]);
  singleMock.mockResolvedValue({
    data: { id: ID_B, label: 'Cooperativa Ejemplo', behavior: null },
    error: null,
  });
  finalEq.mockResolvedValue({ error: null });
});

describe('alta rápida desde un formulario', () => {
  it('crea un banco y devuelve el elemento para dejarlo elegido', async () => {
    const result = await createCatalogItemQuickAction({
      kind: 'bank',
      label: ' Cooperativa Ejemplo ',
    });
    expect(result).toEqual({
      ok: true,
      item: { id: ID_B, label: 'Cooperativa Ejemplo', behavior: null, archived: false },
    });
    expect(insertMock).toHaveBeenCalledWith({
      user_id: USER_ID,
      kind: 'bank',
      label: 'Cooperativa Ejemplo',
      behavior: null,
    });
  });

  it('un tipo de ingreso se guarda con el valor interno elegido', async () => {
    singleMock.mockResolvedValue({
      data: { id: ID_B, label: 'Comisiones', behavior: 'business' },
      error: null,
    });
    const result = await createCatalogItemQuickAction({
      kind: 'income_type',
      label: 'Comisiones',
      behavior: 'business',
    });
    expect(result.ok).toBe(true);
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'income_type', behavior: 'business' }),
    );
  });

  it('un tipo de ingreso sin valor interno se rechaza sin tocar la base', async () => {
    const result = await createCatalogItemQuickAction({ kind: 'income_type', label: 'Comisiones' });
    expect(result.ok).toBe(false);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('un nombre que ya existe (aunque cambien mayúsculas o acentos) no se duplica', async () => {
    const result = await createCatalogItemQuickAction({ kind: 'bank', label: 'BANCO ejémplo' });
    expect(result).toEqual({ ok: false, error: 'Ya tienes un elemento con ese nombre.' });
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('si la base detecta el duplicado (dos pestañas a la vez), da el mismo aviso', async () => {
    singleMock.mockResolvedValue({
      data: null,
      error: { code: '23505', message: 'duplicate key' },
    });
    const result = await createCatalogItemQuickAction({ kind: 'bank', label: 'Otro banco' });
    expect(result).toEqual({ ok: false, error: 'Ya tienes un elemento con ese nombre.' });
  });

  it('sin sesión no guarda nada', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null } });
    const result = await createCatalogItemQuickAction({ kind: 'bank', label: 'Otro banco' });
    expect(result.ok).toBe(false);
    expect(insertMock).not.toHaveBeenCalled();
  });
});

describe('Configuración: agregar, renombrar y ocultar', () => {
  it('agregar vuelve a la pantalla del catálogo con el aviso', async () => {
    const url = await redirectOf(() =>
      createCatalogItemAction(formData({ kind: 'bank', label: 'Cooperativa Ejemplo' })),
    );
    expect(url).toBe(
      '/app/configuracion/bancos?message=' + encodeURIComponent('Se agregó «Cooperativa Ejemplo».'),
    );
  });

  it('agregar un duplicado vuelve con el error y no guarda', async () => {
    const url = await redirectOf(() =>
      createCatalogItemAction(formData({ kind: 'bank', label: 'banco ejemplo' })),
    );
    expect(url).toContain('/app/configuracion/bancos?error=');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('un catálogo que no existe se rechaza', async () => {
    const url = await redirectOf(() =>
      createCatalogItemAction(formData({ kind: 'otro', label: 'Tío' })),
    );
    expect(url).toContain('/app/configuracion?error=');
  });

  it('un parentesco se agrega desde su propia pantalla de Configuración', async () => {
    const url = await redirectOf(() =>
      createCatalogItemAction(formData({ kind: 'relationship', label: 'Cuñado' })),
    );
    expect(url).toContain('/app/configuracion/parentescos?message=');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'relationship', label: 'Cuñado', behavior: null }),
    );
  });

  it('renombrar actualiza solo el nombre, aunque el elemento esté en uso', async () => {
    const url = await redirectOf(() =>
      renameCatalogItemAction(formData({ kind: 'bank', id: ID_A, label: 'Banco Ejemplo S.A.' })),
    );
    expect(url).toContain('/app/configuracion/bancos?message=');
    expect(updateMock).toHaveBeenCalledWith({ label: 'Banco Ejemplo S.A.' });
  });

  it('renombrar con otra mayúscula no choca consigo mismo', async () => {
    const url = await redirectOf(() =>
      renameCatalogItemAction(formData({ kind: 'bank', id: ID_A, label: 'BANCO EJEMPLO' })),
    );
    expect(url).toContain('?message=');
    expect(updateMock).toHaveBeenCalled();
  });

  it('renombrar al nombre de otro elemento se rechaza', async () => {
    listRows.mockResolvedValue([fila(ID_A, 'Banco Ejemplo'), fila(ID_B, 'Cooperativa Ejemplo')]);
    const url = await redirectOf(() =>
      renameCatalogItemAction(formData({ kind: 'bank', id: ID_A, label: 'cooperativa ejemplo' })),
    );
    expect(url).toContain('?error=');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('renombrar un elemento que no es del catálogo del usuario se rechaza', async () => {
    const url = await redirectOf(() =>
      renameCatalogItemAction(formData({ kind: 'bank', id: ID_B, label: 'Nuevo' })),
    );
    expect(url).toContain('?error=');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('ocultar guarda la fecha en archived_at (no borra nada)', async () => {
    const url = await redirectOf(() =>
      setCatalogItemArchivedAction(formData({ kind: 'bank', id: ID_A, archived: 'true' })),
    );
    expect(url).toContain('?message=');
    expect(updateMock).toHaveBeenCalledWith({ archived_at: expect.any(String) });
  });

  it('mostrar de nuevo quita la marca', async () => {
    listRows.mockResolvedValue([fila(ID_A, 'Banco Ejemplo', '2026-12-01T00:00:00Z')]);
    await redirectOf(() =>
      setCatalogItemArchivedAction(formData({ kind: 'bank', id: ID_A, archived: 'false' })),
    );
    expect(updateMock).toHaveBeenCalledWith({ archived_at: null });
  });

  it('no deja mostrar un elemento cuyo nombre ya usa otro activo', async () => {
    listRows.mockResolvedValue([
      fila(ID_A, 'Banco Ejemplo', '2026-12-01T00:00:00Z'),
      fila(ID_B, 'banco ejemplo'),
    ]);
    const url = await redirectOf(() =>
      setCatalogItemArchivedAction(formData({ kind: 'bank', id: ID_A, archived: 'false' })),
    );
    expect(url).toContain('?error=');
    expect(updateMock).not.toHaveBeenCalled();
  });
});

describe('catálogos de préstamos', () => {
  it('la categoría de destino se crea solo con nombre', async () => {
    singleMock.mockResolvedValue({
      data: { id: ID_B, label: 'Mascotas', behavior: null },
      error: null,
    });
    const result = await createCatalogItemQuickAction({ kind: 'loan_category', label: 'Mascotas' });
    expect(result.ok).toBe(true);
    expect(insertMock).toHaveBeenCalledWith({
      user_id: USER_ID,
      kind: 'loan_category',
      label: 'Mascotas',
      behavior: null,
    });
  });

  it('la modalidad de entrega se guarda con la forma interna elegida', async () => {
    singleMock.mockResolvedValue({
      data: { id: ID_B, label: 'Remesadora', behavior: 'transfer' },
      error: null,
    });
    const result = await createCatalogItemQuickAction({
      kind: 'loan_delivery_mode',
      label: 'Remesadora',
      behavior: 'transfer',
    });
    expect(result).toEqual({
      ok: true,
      item: { id: ID_B, label: 'Remesadora', behavior: 'transfer', archived: false },
    });
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'loan_delivery_mode', behavior: 'transfer' }),
    );
  });

  it('una modalidad sin forma interna, o con una inventada, se rechaza sin tocar la base', async () => {
    expect(
      (await createCatalogItemQuickAction({ kind: 'loan_delivery_mode', label: 'Remesadora' })).ok,
    ).toBe(false);
    expect(
      (
        await createCatalogItemQuickAction({
          kind: 'loan_delivery_mode',
          label: 'Remesadora',
          behavior: 'inventado',
        })
      ).ok,
    ).toBe(false);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('desde Configuración, agregar una modalidad vuelve a su pantalla', async () => {
    const url = await redirectOf(() =>
      createCatalogItemAction(
        formData({ kind: 'loan_delivery_mode', label: 'Remesadora', behavior: 'transfer' }),
      ),
    );
    expect(url).toBe(
      '/app/configuracion/modalidades-de-entrega?message=' +
        encodeURIComponent('Se agregó «Cooperativa Ejemplo».'),
    );
  });

  it('desde Configuración, renombrar una categoría vuelve a su pantalla', async () => {
    const url = await redirectOf(() =>
      renameCatalogItemAction(
        formData({ kind: 'loan_category', id: ID_A, label: 'Alimentos y despensa' }),
      ),
    );
    expect(url).toContain('/app/configuracion/categorias-de-prestamo?message=');
    expect(updateMock).toHaveBeenCalledWith({ label: 'Alimentos y despensa' });
  });
});

describe('catálogos de meta, activo y deuda', () => {
  it.each([
    ['goal_type', 'Comprar una moto', 'purchase'],
    ['asset_type', 'Equipo de trabajo', 'other'],
    ['liability_type', 'Préstamo a una cooperativa', 'personal_loan'],
    ['trip_expense_category', 'Propinas', 'other'],
    ['space_kind', 'Grupo de viaje', 'other'],
  ])(
    'un tipo propio de %s se guarda con el valor interno elegido',
    async (kind, label, behavior) => {
      singleMock.mockResolvedValue({ data: { id: ID_B, label, behavior }, error: null });
      const result = await createCatalogItemQuickAction({ kind, label, behavior });
      expect(result).toEqual({ ok: true, item: { id: ID_B, label, behavior, archived: false } });
      expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ kind, label, behavior }));
    },
  );

  it.each(['goal_type', 'asset_type', 'liability_type', 'trip_expense_category', 'space_kind'])(
    'un tipo de %s sin valor interno, o con uno que no le corresponde, se rechaza sin tocar la base',
    async (kind) => {
      expect((await createCatalogItemQuickAction({ kind, label: 'Propio' })).ok).toBe(false);
      expect(
        (await createCatalogItemQuickAction({ kind, label: 'Propio', behavior: 'salary' })).ok,
      ).toBe(false);
      expect(insertMock).not.toHaveBeenCalled();
    },
  );

  it('desde Configuración, agregar un tipo de meta vuelve a su pantalla', async () => {
    const url = await redirectOf(() =>
      createCatalogItemAction(
        formData({ kind: 'goal_type', label: 'Comprar una moto', behavior: 'purchase' }),
      ),
    );
    expect(url).toMatch(/^\/app\/configuracion\/tipos-de-meta\?message=/);
  });

  it('desde Configuración, agregar una categoría de viaje vuelve a su pantalla', async () => {
    const url = await redirectOf(() =>
      createCatalogItemAction(
        formData({ kind: 'trip_expense_category', label: 'Propinas', behavior: 'other' }),
      ),
    );
    expect(url).toMatch(/^\/app\/configuracion\/categorias-de-viaje\?message=/);
  });

  it('desde Configuración, agregar un tipo de espacio vuelve a su pantalla', async () => {
    const url = await redirectOf(() =>
      createCatalogItemAction(
        formData({ kind: 'space_kind', label: 'Grupo de viaje', behavior: 'other' }),
      ),
    );
    expect(url).toMatch(/^\/app\/configuracion\/tipos-de-espacio\?message=/);
  });
});

describe('preferencias de viaje', () => {
  it('una preferencia propia se guarda sin valor interno', async () => {
    singleMock.mockResolvedValue({
      data: { id: ID_B, label: 'Senderismo en volcanes', behavior: null },
      error: null,
    });
    const result = await createCatalogItemQuickAction({
      kind: 'trip_preference',
      label: 'Senderismo en volcanes',
    });
    expect(result).toEqual({
      ok: true,
      item: { id: ID_B, label: 'Senderismo en volcanes', behavior: null, archived: false },
    });
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'trip_preference', label: 'Senderismo en volcanes' }),
    );
  });

  it('desde Configuración, agregar una preferencia vuelve a su pantalla', async () => {
    singleMock.mockResolvedValue({
      data: { id: ID_B, label: 'Senderismo', behavior: null },
      error: null,
    });
    const url = await redirectOf(() =>
      createCatalogItemAction(formData({ kind: 'trip_preference', label: 'Senderismo' })),
    );
    expect(url).toMatch(/^\/app\/configuracion\/preferencias-de-viaje\?message=/);
  });
});
