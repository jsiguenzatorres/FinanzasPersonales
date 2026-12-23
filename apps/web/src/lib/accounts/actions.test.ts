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
const updateMock = vi.fn(() => ({ eq: eqMock }));
const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn(() => ({ insert: insertMock, update: updateMock })),
};

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { createAccountAction, editAccountAction } = await import('./actions');

const ACCOUNT_ID = '11111111-1111-1111-1111-111111111111';
const USER_ID = '22222222-2222-2222-2222-222222222222';

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const nueva = (extra: Record<string, string> = {}) =>
  formData({ name: 'Ahorro personal', type: 'savings', bank_name: 'Banco Ejemplo', currency: 'USD', initial_balance: '0', ...extra });

const edicion = (extra: Record<string, string> = {}) =>
  formData({ account_id: ACCOUNT_ID, name: 'Ahorro personal', type: 'savings', bank_name: 'Banco Ejemplo', ...extra });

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
