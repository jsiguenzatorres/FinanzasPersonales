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
const updateMock = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return { eq: () => Promise.resolve({ error: null }) };
});
const currentMock = vi.fn();
const fromMock = vi.fn((table: string) => {
  void table;
  const query = { eq: () => query, maybeSingle: currentMock };
  return { insert: insertMock, update: updateMock, select: () => query };
});
const mockSupabase = { auth: { getUser: vi.fn() }, from: fromMock };
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const resolveContactMock = vi.fn();
vi.mock('@/lib/contacts/queries', () => ({
  resolveContact: (...args: unknown[]) => resolveContactMock(...args),
}));

const { createManualAssetAction, createManualLiabilityAction, updateManualLiabilityAction } =
  await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const TYPE_ID = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';

function form(fields: Record<string, string>): FormData {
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
});

describe('activo manual: tipo del catálogo', () => {
  const activo = (extra: Record<string, string> = {}) =>
    form({ name: 'Equipo', asset_type_id: TYPE_ID, value: '900', currency: 'USD', ...extra });

  it('el valor interno sale del comportamiento del tipo elegido y se guarda su id', async () => {
    resolveCatalogItemMock.mockResolvedValue({
      id: TYPE_ID,
      label: 'Equipo de trabajo',
      behavior: 'other',
    });
    const url = await redirectOf(() => createManualAssetAction(activo({ type: 'vehicle' })));
    expect(url).toBe('/app/patrimonio/activos');
    expect(resolveCatalogItemMock).toHaveBeenCalledWith(mockSupabase, 'asset_type', TYPE_ID);
    expect(fromMock).toHaveBeenCalledWith('manual_assets');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: USER_ID, type: 'other', asset_type_id: TYPE_ID }),
    );
  });

  it('un tipo que no se puede usar vuelve al formulario sin guardar', async () => {
    resolveCatalogItemMock.mockResolvedValue(null);
    const url = await redirectOf(() => createManualAssetAction(activo()));
    expect(url).toContain('/app/patrimonio/activos?error=');
    expect(decodeURIComponent(url)).toContain('tipo de activo');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('sin elegir tipo no se guarda ni se consulta el catálogo', async () => {
    const fd = activo();
    fd.delete('asset_type_id');
    await redirectOf(() => createManualAssetAction(fd));
    expect(resolveCatalogItemMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });
});

describe('pasivo manual: tipo del catálogo', () => {
  const pasivo = (extra: Record<string, string> = {}) =>
    form({
      name: 'Préstamo',
      liability_type_id: TYPE_ID,
      amount: '3000',
      currency: 'USD',
      ...extra,
    });

  it('el valor interno sale del comportamiento del tipo elegido y se guarda su id', async () => {
    resolveCatalogItemMock.mockResolvedValue({
      id: TYPE_ID,
      label: 'Mi hipoteca',
      behavior: 'mortgage',
    });
    const url = await redirectOf(() => createManualLiabilityAction(pasivo({ type: 'other' })));
    expect(url).toBe('/app/patrimonio/pasivos');
    expect(resolveCatalogItemMock).toHaveBeenCalledWith(
      mockSupabase,
      'liability_type',
      TYPE_ID,
      undefined,
    );
    expect(fromMock).toHaveBeenCalledWith('manual_liabilities');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: USER_ID, type: 'mortgage', liability_type_id: TYPE_ID }),
    );
  });

  it('un tipo que no se puede usar vuelve al formulario sin guardar', async () => {
    resolveCatalogItemMock.mockResolvedValue(null);
    const url = await redirectOf(() => createManualLiabilityAction(pasivo()));
    expect(url).toContain('/app/patrimonio/pasivos?error=');
    expect(decodeURIComponent(url)).toContain('tipo de pasivo');
    expect(insertMock).not.toHaveBeenCalled();
  });
});

describe('pasivo manual: propio o para un familiar o amigo', () => {
  const CONTACT_ID = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
  const LIABILITY_ID = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1';
  const EDIT = `/app/patrimonio/pasivos/${LIABILITY_ID}/editar`;
  const pasivo = (extra: Record<string, string> = {}) =>
    form({ name: 'Saldo', liability_type_id: TYPE_ID, amount: '300', currency: 'USD', ...extra });

  beforeEach(() => {
    resolveCatalogItemMock.mockResolvedValue({ id: TYPE_ID, label: 'Otro', behavior: 'other' });
    currentMock.mockResolvedValue({
      data: { liability_type_id: TYPE_ID, contact_id: CONTACT_ID },
    });
  });

  it('para mí: no guarda persona aunque lleguen sus campos', async () => {
    await redirectOf(() =>
      createManualLiabilityAction(
        pasivo({ owner: 'own', person_name: 'Persona A', contact_id: CONTACT_ID, family_amount: '50' }),
      ),
    );
    expect(resolveContactMock).not.toHaveBeenCalled();
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ person_name: null, contact_id: null, family_amount: null }),
    );
  });

  it('con nombre a mano y sin parte, todo es de esa persona', async () => {
    await redirectOf(() =>
      createManualLiabilityAction(
        pasivo({ owner: 'family', person_name: ' Persona A ', contact_id: '', family_amount: '' }),
      ),
    );
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ person_name: 'Persona A', contact_id: null, family_amount: null }),
    );
  });

  it('con un contacto, el nombre sale del contacto', async () => {
    resolveContactMock.mockResolvedValue({ id: CONTACT_ID, name: 'Persona B' });
    await redirectOf(() =>
      createManualLiabilityAction(
        pasivo({ owner: 'family', person_name: 'Otro', contact_id: CONTACT_ID, family_amount: '120' }),
      ),
    );
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ person_name: 'Persona B', contact_id: CONTACT_ID, family_amount: 120 }),
    );
  });

  it.each([
    ['sin nombre', { person_name: ' ' }, 'para quién'],
    ['con una parte mayor que el monto', { person_name: 'A', family_amount: '300.01' }, 'mayor que'],
    ['con una parte de cero', { person_name: 'A', family_amount: '0' }, 'mayor a 0'],
  ])('%s vuelve al formulario sin guardar', async (_, extra, message) => {
    const url = await redirectOf(() =>
      createManualLiabilityAction(pasivo({ owner: 'family', ...extra })),
    );
    expect(decodeURIComponent(url)).toContain(message);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('un contacto que no se puede usar vuelve al formulario sin guardar', async () => {
    resolveContactMock.mockResolvedValue(null);
    const url = await redirectOf(() =>
      createManualLiabilityAction(pasivo({ owner: 'family', contact_id: CONTACT_ID })),
    );
    expect(decodeURIComponent(url)).toContain('contacto elegido');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('al editar acepta el tipo y el contacto que ya tenía, y no toca las notas', async () => {
    resolveContactMock.mockResolvedValue({ id: CONTACT_ID, name: 'Persona B' });
    const url = await redirectOf(() =>
      updateManualLiabilityAction(
        pasivo({ liability_id: LIABILITY_ID, owner: 'family', contact_id: CONTACT_ID }),
      ),
    );
    expect(url).toBe('/app/patrimonio/pasivos');
    expect(resolveCatalogItemMock).toHaveBeenCalledWith(
      mockSupabase,
      'liability_type',
      TYPE_ID,
      TYPE_ID,
    );
    expect(resolveContactMock).toHaveBeenCalledWith(mockSupabase, CONTACT_ID, 'debtor', CONTACT_ID);
    const saved = updateMock.mock.calls[0]![0];
    expect(saved).toMatchObject({ person_name: 'Persona B', amount: 300 });
    expect(saved).not.toHaveProperty('notes');
    expect(saved).not.toHaveProperty('user_id');
  });

  it('al editar con un error vuelve a la edición; volver a «para mí» quita a la persona', async () => {
    const failed = await redirectOf(() =>
      updateManualLiabilityAction(pasivo({ liability_id: LIABILITY_ID, owner: 'family' })),
    );
    expect(failed).toContain(`${EDIT}?error=`);
    expect(updateMock).not.toHaveBeenCalled();

    await redirectOf(() =>
      updateManualLiabilityAction(pasivo({ liability_id: LIABILITY_ID, owner: 'own' })),
    );
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ person_name: null, contact_id: null, family_amount: null }),
    );
  });

  it('un pasivo que no existe o es de otro usuario no se edita', async () => {
    currentMock.mockResolvedValue({ data: null });
    const url = await redirectOf(() =>
      updateManualLiabilityAction(pasivo({ liability_id: LIABILITY_ID, owner: 'own' })),
    );
    expect(decodeURIComponent(url)).toContain('No se encontró');
    expect(updateMock).not.toHaveBeenCalled();
  });
});
