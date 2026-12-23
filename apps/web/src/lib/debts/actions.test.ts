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

type Contact = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  relationship: string | null;
} | null;
const resolveContactMock = vi.fn<(...args: unknown[]) => Promise<Contact>>();
vi.mock('@/lib/contacts/queries', () => ({
  resolveContact: (...args: unknown[]) => resolveContactMock(...args),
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

const { createDebtAction } = await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const CONTACT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function deuda(extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields: Record<string, string> = {
    name: 'Préstamo de ejemplo',
    creditor: 'Escrito a mano',
    type: 'personal_loan',
    original_amount: '1000',
    current_balance: '800',
    currency: 'USD',
    interest_rate_annual: '12',
    start_date: '2026-01-15',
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
  resolveContactMock.mockResolvedValue(null);
});

describe('deuda nueva: acreedor del directorio de contactos', () => {
  it('toma el nombre del acreedor del contacto, no de lo que llegue escrito, y lo vincula', async () => {
    resolveContactMock.mockResolvedValue({
      id: CONTACT_ID,
      name: 'Cooperativa Ejemplo',
      email: null,
      phone: null,
      relationship: null,
    });
    const url = await redirectOf(() => createDebtAction(deuda({ contact_id: CONTACT_ID })));
    expect(url).toBe('/app/deudas');
    expect(resolveContactMock).toHaveBeenCalledWith(mockSupabase, CONTACT_ID, 'creditor');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ creditor: 'Cooperativa Ejemplo', contact_id: CONTACT_ID }),
    );
  });

  it('un contacto que no existe, está oculto o no es acreedor se rechaza sin guardar la deuda', async () => {
    const url = await redirectOf(() => createDebtAction(deuda({ contact_id: CONTACT_ID })));
    expect(url).toContain('/app/deudas/nueva?error=');
    expect(decodeURIComponent(url)).toContain('contacto elegido');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('sin contacto escribe el acreedor a mano y no vincula', async () => {
    await redirectOf(() => createDebtAction(deuda()));
    expect(resolveContactMock).not.toHaveBeenCalled();
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ creditor: 'Escrito a mano', contact_id: null }),
    );
  });
});
