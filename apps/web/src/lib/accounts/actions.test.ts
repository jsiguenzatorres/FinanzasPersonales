import { describe, it, expect, vi, beforeEach } from 'vitest';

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

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

const insertMock = vi.fn();
const eqMock = vi.fn();
const updateMock = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return { eq: eqMock };
});

// Lecturas: el banco elegido (catalog_items) y la cuenta que se edita (su banco actual).
const bankLookup = vi.fn();
const accountLookup = vi.fn();
const reading = (lookup: typeof bankLookup) => {
  const chain = { eq: vi.fn(() => chain), maybeSingle: vi.fn(() => lookup()) };
  return chain;
};

const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn((table: string) => ({
    insert: insertMock,
    update: updateMock,
    select: vi.fn(() => reading(table === 'catalog_items' ? bankLookup : accountLookup)),
  })),
};

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { createAccountAction, editAccountAction } = await import('./actions');

const ACCOUNT_ID = '11111111-1111-1111-1111-111111111111';
const USER_ID = '22222222-2222-2222-2222-222222222222';
const BANK_ID = '33333333-3333-3333-3333-333333333333';
const OTHER_BANK_ID = '44444444-4444-4444-4444-444444444444';

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const nueva = (extra: Record<string, string> = {}) =>
  formData({ name: 'Ahorro personal', type: 'savings', bank_id: BANK_ID, currency: 'USD', initial_balance: '0', ...extra });

const edicion = (extra: Record<string, string> = {}) =>
  formData({ account_id: ACCOUNT_ID, name: 'Ahorro personal', type: 'savings', bank_id: BANK_ID, ...extra });

async function captureRedirect(fn: () => Promise<void>): Promise<string> {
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
  insertMock.mockResolvedValue({ error: null });
  eqMock.mockResolvedValue({ error: null });
  bankLookup.mockResolvedValue({ data: { id: BANK_ID, label: 'Banco Ejemplo', behavior: null, archived_at: null } });
  accountLookup.mockResolvedValue({ data: { bank_id: BANK_ID } });
});

describe('código de la cuenta al crear', () => {
  it('lo guarda en la columna de la cuenta, sin los espacios de los bordes', async () => {
    const url = await captureRedirect(() => createAccountAction(nueva({ account_code: ' 000-000-000000-0 ' })));
    expect(url).toBe('/app/cuentas');
    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ account_number_mask: '000-000-000000-0', user_id: USER_ID }));
  });

  it('sin código guarda null (el campo es opcional)', async () => {
    await captureRedirect(() => createAccountAction(nueva()));
    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ account_number_mask: null }));
  });

  it('un código con caracteres no permitidos se rechaza sin tocar la base de datos', async () => {
    const url = await captureRedirect(() => createAccountAction(nueva({ account_code: '<script>' })));
    expect(url).toContain('/app/cuentas/nueva?error=');
    expect(decodeURIComponent(url)).toContain('El código de la cuenta solo admite');
    expect(insertMock).not.toHaveBeenCalled();
  });
});

describe('código de la cuenta al editar', () => {
  it('actualiza el código de esa cuenta', async () => {
    const url = await captureRedirect(() => editAccountAction(edicion({ account_code: 'ES91 2100 0418 4502 0005 1332' })));
    expect(url).toBe('/app/cuentas');
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ account_number_mask: 'ES91 2100 0418 4502 0005 1332' }));
    expect(eqMock).toHaveBeenCalledWith('id', ACCOUNT_ID);
  });

  it('borrar el campo quita el código (guarda null)', async () => {
    await captureRedirect(() => editAccountAction(edicion({ account_code: '' })));
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ account_number_mask: null }));
  });

  it('un código demasiado largo vuelve al formulario de edición con el error', async () => {
    const url = await captureRedirect(() => editAccountAction(edicion({ account_code: '1'.repeat(35) })));
    expect(url).toContain(`/app/cuentas/${ACCOUNT_ID}/editar?error=`);
    expect(updateMock).not.toHaveBeenCalled();
  });
});

describe('banco de la cuenta (catálogo del usuario)', () => {
  it('al crear guarda el banco elegido y su nombre', async () => {
    await captureRedirect(() => createAccountAction(nueva()));
    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ bank_id: BANK_ID, bank_name: 'Banco Ejemplo' }));
  });

  it('el banco es opcional: sin banco guarda null en las dos columnas', async () => {
    await captureRedirect(() => createAccountAction(nueva({ bank_id: '' })));
    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ bank_id: null, bank_name: null }));
  });

  it('un banco que no existe, no es tuyo o está oculto se rechaza sin guardar', async () => {
    bankLookup.mockResolvedValue({ data: null });
    const url = await captureRedirect(() => createAccountAction(nueva({ bank_id: OTHER_BANK_ID })));
    expect(url).toContain('/app/cuentas/nueva?error=');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('al editar cambia el banco y su nombre', async () => {
    bankLookup.mockResolvedValue({ data: { id: OTHER_BANK_ID, label: 'Cooperativa Ejemplo', behavior: null, archived_at: null } });
    await captureRedirect(() => editAccountAction(edicion({ bank_id: OTHER_BANK_ID })));
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ bank_id: OTHER_BANK_ID, bank_name: 'Cooperativa Ejemplo' }));
  });

  it('al editar acepta el banco que la cuenta ya tenía aunque se haya ocultado', async () => {
    bankLookup.mockResolvedValue({ data: { id: BANK_ID, label: 'Banco Ejemplo', behavior: null, archived_at: '2026-12-01T00:00:00Z' } });
    const url = await captureRedirect(() => editAccountAction(edicion()));
    expect(url).toBe('/app/cuentas');
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ bank_id: BANK_ID }));
  });

  it('al editar rechaza elegir un banco oculto distinto del que ya tenía', async () => {
    bankLookup.mockResolvedValue({ data: { id: OTHER_BANK_ID, label: 'Cooperativa Ejemplo', behavior: null, archived_at: '2026-12-01T00:00:00Z' } });
    const url = await captureRedirect(() => editAccountAction(edicion({ bank_id: OTHER_BANK_ID })));
    expect(url).toContain(`/app/cuentas/${ACCOUNT_ID}/editar?error=`);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('quitar el banco guarda null cuando la cuenta tenía uno', async () => {
    await captureRedirect(() => editAccountAction(edicion({ bank_id: '' })));
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ bank_id: null, bank_name: null }));
  });

  it('una cuenta con texto de banco anterior a los catálogos lo conserva si no se elige uno', async () => {
    accountLookup.mockResolvedValue({ data: { bank_id: null } });
    await captureRedirect(() => editAccountAction(edicion({ bank_id: '' })));
    const payload = updateMock.mock.calls[0]?.[0] ?? {};
    expect(payload).not.toHaveProperty('bank_name');
    expect(payload).not.toHaveProperty('bank_id');
  });
});
