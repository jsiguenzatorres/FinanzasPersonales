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

// `insert` se puede esperar directamente (alta normal) o encadenar con `.select().single()` (alta rápida).
const singleMock = vi.fn();
const insertMock = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return {
    select: () => ({ single: singleMock }),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve),
  };
});
// Edición: lectura del contacto actual (select...eq...maybeSingle) y cambio (update...eq).
const currentDebt = vi.fn();
const updateEq = vi.fn();
const updateMock = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return { eq: updateEq };
});
const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn(() => ({
    insert: insertMock,
    update: updateMock,
    select: () => ({ eq: () => ({ maybeSingle: currentDebt }) }),
  })),
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { createDebtAction, createDebtQuickAction, editDebtAction } = await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const CONTACT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const DEBT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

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
  currentDebt.mockResolvedValue({ data: { contact_id: null } });
  updateEq.mockResolvedValue({ error: null });
  singleMock.mockResolvedValue({
    data: {
      id: DEBT_ID,
      name: 'Crédito para préstamo familiar',
      creditor: 'Cooperativa Ejemplo',
      credit_reference: 'REF-123',
      currency: 'USD',
      current_balance: 500,
    },
    error: null,
  });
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

describe('deuda nueva: referencia del crédito', () => {
  it('guarda la referencia que se escribió', async () => {
    await redirectOf(() => createDebtAction(deuda({ credit_reference: ' REF-123 ' })));
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ credit_reference: 'REF-123' }),
    );
  });

  it('sin referencia guarda null', async () => {
    await redirectOf(() => createDebtAction(deuda()));
    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ credit_reference: null }));
  });

  it('una referencia de más de 60 caracteres se rechaza sin guardar', async () => {
    const url = await redirectOf(() =>
      createDebtAction(deuda({ credit_reference: 'x'.repeat(61) })),
    );
    expect(url).toContain('/app/deudas/nueva?error=');
    expect(insertMock).not.toHaveBeenCalled();
  });
});

describe('alta rápida de un crédito desde un préstamo', () => {
  const quick = {
    name: 'Crédito para préstamo familiar',
    creditor: 'Cooperativa Ejemplo',
    credit_reference: 'REF-123',
    original_amount: 500,
    currency: 'USD',
    interest_rate_annual: 12,
    start_date: '2026-12-01',
  };

  it('crea una deuda activa con el saldo igual al monto y devuelve la opción para dejarla elegida', async () => {
    const result = await createDebtQuickAction(quick);
    expect(result).toEqual({
      ok: true,
      debt: {
        id: DEBT_ID,
        name: 'Crédito para préstamo familiar',
        creditor: 'Cooperativa Ejemplo',
        reference: 'REF-123',
        currency: 'USD',
        balance: 500,
      },
    });
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: USER_ID,
        type: 'personal_loan',
        original_amount: 500,
        current_balance: 500,
        credit_reference: 'REF-123',
      }),
    );
  });

  it('sin referencia la guarda como null', async () => {
    await createDebtQuickAction({ ...quick, credit_reference: undefined });
    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ credit_reference: null }));
  });

  it('datos inválidos se rechazan sin tocar la base', async () => {
    const sinAcreedor = await createDebtQuickAction({ ...quick, creditor: '' });
    expect(sinAcreedor.ok).toBe(false);
    const sinMonto = await createDebtQuickAction({ ...quick, original_amount: 0 });
    expect(sinMonto.ok).toBe(false);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('si la base falla, devuelve un aviso sin detalles internos', async () => {
    singleMock.mockResolvedValue({ data: null, error: { message: 'detalle interno' } });
    const result = await createDebtQuickAction(quick);
    expect(result).toEqual({ ok: false, error: 'No se pudo guardar. Inténtalo de nuevo.' });
  });
});

describe('deuda existente: acreedor del directorio de contactos', () => {
  const OLD_CONTACT = 'abababab-abab-4bab-8bab-abababababab';
  const cooperativa = {
    id: CONTACT_ID,
    name: 'Cooperativa Ejemplo',
    email: null,
    phone: null,
    relationship: null,
  };
  const edicion = (extra: Record<string, string> = {}) => {
    const fd = deuda({ debt_id: DEBT_ID, ...extra });
    return fd;
  };

  it('al elegir otro contacto, el acreedor sale del contacto y la deuda se vincula a él', async () => {
    resolveContactMock.mockResolvedValue(cooperativa);
    const url = await redirectOf(() => editDebtAction(edicion({ contact_id: CONTACT_ID })));
    expect(url).toBe(`/app/deudas/${DEBT_ID}`);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ creditor: 'Cooperativa Ejemplo', contact_id: CONTACT_ID }),
    );
  });

  it('acepta el contacto que la deuda ya tenía aunque se haya archivado', async () => {
    currentDebt.mockResolvedValue({ data: { contact_id: CONTACT_ID } });
    resolveContactMock.mockResolvedValue(cooperativa);
    await redirectOf(() => editDebtAction(edicion({ contact_id: CONTACT_ID })));
    expect(resolveContactMock).toHaveBeenCalledWith(
      mockSupabase,
      CONTACT_ID,
      'creditor',
      CONTACT_ID,
    );
  });

  it('un contacto distinto del que tenía se valida como nuevo', async () => {
    currentDebt.mockResolvedValue({ data: { contact_id: OLD_CONTACT } });
    resolveContactMock.mockResolvedValue(cooperativa);
    await redirectOf(() => editDebtAction(edicion({ contact_id: CONTACT_ID })));
    expect(resolveContactMock).toHaveBeenCalledWith(
      mockSupabase,
      CONTACT_ID,
      'creditor',
      OLD_CONTACT,
    );
  });

  it('un contacto que no existe, está oculto o no es acreedor vuelve al formulario sin guardar', async () => {
    const url = await redirectOf(() => editDebtAction(edicion({ contact_id: CONTACT_ID })));
    expect(url).toContain(`/app/deudas/${DEBT_ID}/editar?error=`);
    expect(decodeURIComponent(url)).toContain('contacto elegido');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('al pasar a «a mano» desvincula la deuda y guarda el acreedor escrito', async () => {
    currentDebt.mockResolvedValue({ data: { contact_id: CONTACT_ID } });
    await redirectOf(() => editDebtAction(edicion()));
    expect(resolveContactMock).not.toHaveBeenCalled();
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ creditor: 'Escrito a mano', contact_id: null }),
    );
  });

  it('el resto de la deuda se guarda igual (nombre, saldo, referencia)', async () => {
    resolveContactMock.mockResolvedValue(cooperativa);
    await redirectOf(() =>
      editDebtAction(edicion({ contact_id: CONTACT_ID, credit_reference: 'REF-9' })),
    );
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Préstamo de ejemplo',
        current_balance: 800,
        credit_reference: 'REF-9',
      }),
    );
  });
});
