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
// Edición: lectura del contacto actual (select...eq...maybeSingle) y cambio (update...eq).
const currentLoan = vi.fn();
const updateEq = vi.fn();
const updateMock = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return { eq: updateEq };
});
const mockSupabase = {
  auth: { getUser: vi.fn() },
  // Candados de Plus apagados.
  rpc: async () => ({ data: false, error: null }),
  from: vi.fn(() => ({
    insert: insertMock,
    update: updateMock,
    select: () => ({ eq: () => ({ maybeSingle: currentLoan }) }),
  })),
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { createLoanPortfolioAction, editLoanPortfolioAction } = await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const CONTACT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function prestamo(extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields: Record<string, string> = {
    borrower_name: 'Escrito a mano',
    borrower_phone: '7111-1111',
    borrower_email: 'mano@ejemplo.com',
    principal: '1000',
    currency: 'USD',
    interest_rate_monthly: '2',
    interest_type: 'simple',
    term_months: '12',
    start_date: '2026-01-15',
    payment_day: '15',
    reminders_enabled: 'on',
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
  currentLoan.mockResolvedValue({ data: { contact_id: null } });
  updateEq.mockResolvedValue({ error: null });
});

describe('préstamo con interés nuevo: deudor del directorio de contactos', () => {
  it('toma nombre, teléfono y correo del contacto, no de lo que llegue escrito, y lo vincula', async () => {
    resolveContactMock.mockResolvedValue({
      id: CONTACT_ID,
      name: 'Persona Ejemplo',
      email: 'persona@ejemplo.com',
      phone: '7000-0000',
      relationship: 'Amigo/a',
    });
    const url = await redirectOf(() =>
      createLoanPortfolioAction(prestamo({ contact_id: CONTACT_ID })),
    );
    expect(url).toBe('/app/mi-cartera');
    expect(resolveContactMock).toHaveBeenCalledWith(mockSupabase, CONTACT_ID, 'debtor');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        contact_id: CONTACT_ID,
        borrower_name: 'Persona Ejemplo',
        borrower_phone: '7000-0000',
        borrower_email: 'persona@ejemplo.com',
      }),
    );
  });

  it('un contacto que no existe, está oculto o no es deudor se rechaza sin guardar el préstamo', async () => {
    const url = await redirectOf(() =>
      createLoanPortfolioAction(prestamo({ contact_id: CONTACT_ID })),
    );
    expect(url).toContain('/app/mi-cartera/nuevo?error=');
    expect(decodeURIComponent(url)).toContain('contacto elegido');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('sin contacto escribe los datos a mano y no vincula', async () => {
    await redirectOf(() => createLoanPortfolioAction(prestamo()));
    expect(resolveContactMock).not.toHaveBeenCalled();
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        contact_id: null,
        borrower_name: 'Escrito a mano',
        borrower_email: 'mano@ejemplo.com',
      }),
    );
  });
});

describe('préstamo con interés existente: deudor del directorio de contactos', () => {
  const LOAN_ID = '55555555-5555-4555-8555-555555555555';
  const OLD_CONTACT = 'abababab-abab-4bab-8bab-abababababab';
  const contacto = {
    id: CONTACT_ID,
    name: 'Contacto Ejemplo',
    email: 'contacto@ejemplo.com',
    phone: '7222-2222',
    relationship: null,
  };
  const edicion = (extra: Record<string, string> = {}) => {
    const fd = new FormData();
    const fields: Record<string, string> = {
      loan_id: LOAN_ID,
      borrower_name: 'Escrito a mano',
      borrower_phone: '7111-1111',
      borrower_email: 'mano@ejemplo.com',
      status: 'active',
      reminders_enabled: 'on',
      ...extra,
    };
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    return fd;
  };

  it('al elegir otro contacto, nombre, teléfono y correo salen del contacto y el préstamo se vincula a él', async () => {
    resolveContactMock.mockResolvedValue(contacto);
    const url = await redirectOf(() =>
      editLoanPortfolioAction(edicion({ contact_id: CONTACT_ID })),
    );
    expect(url).toBe(`/app/mi-cartera/${LOAN_ID}`);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        borrower_name: 'Contacto Ejemplo',
        borrower_phone: '7222-2222',
        borrower_email: 'contacto@ejemplo.com',
        contact_id: CONTACT_ID,
      }),
    );
  });

  it('acepta el contacto que el préstamo ya tenía aunque se haya archivado', async () => {
    currentLoan.mockResolvedValue({ data: { contact_id: CONTACT_ID } });
    resolveContactMock.mockResolvedValue(contacto);
    await redirectOf(() => editLoanPortfolioAction(edicion({ contact_id: CONTACT_ID })));
    expect(resolveContactMock).toHaveBeenCalledWith(mockSupabase, CONTACT_ID, 'debtor', CONTACT_ID);
  });

  it('un contacto distinto del que tenía se valida como nuevo', async () => {
    currentLoan.mockResolvedValue({ data: { contact_id: OLD_CONTACT } });
    resolveContactMock.mockResolvedValue(contacto);
    await redirectOf(() => editLoanPortfolioAction(edicion({ contact_id: CONTACT_ID })));
    expect(resolveContactMock).toHaveBeenCalledWith(
      mockSupabase,
      CONTACT_ID,
      'debtor',
      OLD_CONTACT,
    );
  });

  it('un contacto que no existe, está oculto o no es deudor vuelve al formulario sin guardar', async () => {
    const url = await redirectOf(() =>
      editLoanPortfolioAction(edicion({ contact_id: CONTACT_ID })),
    );
    expect(url).toContain(`/app/mi-cartera/${LOAN_ID}/editar?error=`);
    expect(decodeURIComponent(url)).toContain('contacto elegido');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('al pasar a «a mano» desvincula el préstamo y guarda lo escrito', async () => {
    currentLoan.mockResolvedValue({ data: { contact_id: CONTACT_ID } });
    await redirectOf(() => editLoanPortfolioAction(edicion()));
    expect(resolveContactMock).not.toHaveBeenCalled();
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        borrower_name: 'Escrito a mano',
        borrower_phone: '7111-1111',
        borrower_email: 'mano@ejemplo.com',
        contact_id: null,
      }),
    );
  });

  it('un contacto sin teléfono ni correo deja esos datos vacíos en vez de conservar los escritos', async () => {
    resolveContactMock.mockResolvedValue({ ...contacto, email: null, phone: null });
    await redirectOf(() => editLoanPortfolioAction(edicion({ contact_id: CONTACT_ID })));
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        borrower_phone: null,
        borrower_email: null,
        contact_id: CONTACT_ID,
      }),
    );
  });
});
