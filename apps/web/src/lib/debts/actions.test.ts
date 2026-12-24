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

// El tipo de deuda del catálogo del usuario: cada prueba dice cuál es (o que no existe).
type CatalogItem = { id: string; label: string; behavior: string | null } | null;
const resolveCatalogItemMock = vi.fn<(...args: unknown[]) => Promise<CatalogItem>>();
vi.mock('@/lib/catalogs/queries', () => ({
  resolveCatalogItem: (...args: unknown[]) => resolveCatalogItemMock(...args),
}));

// El crédito al que se vincula un préstamo: cada prueba dice si existe y está activo.
const resolveDebtMock = vi.fn<(...args: unknown[]) => Promise<{ id: string } | null>>();
vi.mock('@/lib/debts/queries', () => ({
  resolveDebt: (...args: unknown[]) => resolveDebtMock(...args),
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

const {
  createDebtAction,
  createDebtQuickAction,
  editDebtAction,
  linkLoanToDebtAction,
  unlinkLoanFromDebtAction,
} = await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const CONTACT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const DEBT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const TYPE_ID = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';

function deuda(extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields: Record<string, string> = {
    name: 'Préstamo de ejemplo',
    creditor: 'Escrito a mano',
    liability_type_id: TYPE_ID,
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
  currentDebt.mockResolvedValue({ data: { contact_id: null, liability_type_id: null } });
  resolveCatalogItemMock.mockResolvedValue({
    id: TYPE_ID,
    label: 'Préstamo personal',
    behavior: 'personal_loan',
  });
  updateEq.mockResolvedValue({ error: null });
  resolveDebtMock.mockResolvedValue(null);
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

describe('vincular préstamos a un crédito desde la deuda', () => {
  const LOAN_ID = '55555555-5555-4555-8555-555555555555';
  const back = `/app/deudas/${DEBT_ID}`;
  const eqCalls: Array<[string, unknown]> = [];
  const selectResult = vi.fn();
  // update(...).eq(...).eq(...) se puede esperar solo (quitar) o seguir con .select() (vincular).
  const chain: {
    eq: (column: string, value: unknown) => typeof chain;
    select: () => Promise<unknown>;
    then: (resolve: (v: unknown) => unknown) => Promise<unknown>;
  } = {
    eq: (column, value) => {
      eqCalls.push([column, value]);
      return chain;
    },
    select: () => Promise.resolve(selectResult()),
    then: (resolve) => Promise.resolve(selectResult()).then(resolve),
  };
  const form = (fields: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    return fd;
  };

  beforeEach(() => {
    eqCalls.length = 0;
    updateEq.mockImplementation((column: string, value: unknown) => chain.eq(column, value));
    resolveDebtMock.mockResolvedValue({ id: DEBT_ID });
    selectResult.mockReturnValue({ data: [{ id: LOAN_ID }], error: null });
  });

  it('vincula el préstamo al crédito (activo) y vuelve a la deuda', async () => {
    const url = await redirectOf(() =>
      linkLoanToDebtAction(form({ debt_id: DEBT_ID, loan_id: LOAN_ID })),
    );
    expect(url).toBe(back);
    expect(resolveDebtMock).toHaveBeenCalledWith(mockSupabase, DEBT_ID);
    expect(updateMock).toHaveBeenCalledWith({ funded_by_debt_id: DEBT_ID });
    expect(eqCalls).toContainEqual(['id', LOAN_ID]);
    expect(eqCalls).toContainEqual(['status', 'active']);
  });

  it('sin elegir un préstamo avisa y no toca nada', async () => {
    const url = await redirectOf(() => linkLoanToDebtAction(form({ debt_id: DEBT_ID })));
    expect(url).toContain(`${back}?error=`);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('a un crédito que no existe, no es tuyo o ya no está activo no se vincula nada', async () => {
    resolveDebtMock.mockResolvedValue(null);
    const url = await redirectOf(() =>
      linkLoanToDebtAction(form({ debt_id: DEBT_ID, loan_id: LOAN_ID })),
    );
    expect(url).toContain(`${back}?error=`);
    expect(decodeURIComponent(url)).toContain('crédito activo');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('un préstamo que no existe, es ajeno o ya no está activo no cambia y se avisa', async () => {
    selectResult.mockReturnValue({ data: [], error: null });
    const url = await redirectOf(() =>
      linkLoanToDebtAction(form({ debt_id: DEBT_ID, loan_id: LOAN_ID })),
    );
    expect(url).toContain(`${back}?error=`);
    expect(decodeURIComponent(url)).toContain('ya no está activo');
  });

  it('si la base falla, vuelve a la deuda con el aviso', async () => {
    selectResult.mockReturnValue({ data: null, error: { message: 'falla de la base' } });
    const url = await redirectOf(() =>
      linkLoanToDebtAction(form({ debt_id: DEBT_ID, loan_id: LOAN_ID })),
    );
    expect(decodeURIComponent(url)).toContain('falla de la base');
  });

  it('sin crédito no hace nada', async () => {
    await linkLoanToDebtAction(form({ loan_id: LOAN_ID }));
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('quita el vínculo solo si el préstamo sigue financiado con este crédito', async () => {
    selectResult.mockReturnValue({ error: null });
    const url = await redirectOf(() =>
      unlinkLoanFromDebtAction(form({ debt_id: DEBT_ID, loan_id: LOAN_ID })),
    );
    expect(url).toBe(back);
    expect(updateMock).toHaveBeenCalledWith({ funded_by_debt_id: null });
    expect(eqCalls).toContainEqual(['id', LOAN_ID]);
    expect(eqCalls).toContainEqual(['funded_by_debt_id', DEBT_ID]);
  });

  it('quitar sin los dos datos no hace nada', async () => {
    await unlinkLoanFromDebtAction(form({ debt_id: DEBT_ID }));
    await unlinkLoanFromDebtAction(form({ loan_id: LOAN_ID }));
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('si la base falla al quitar, vuelve a la deuda con el aviso', async () => {
    selectResult.mockReturnValue({ error: { message: 'falla de la base' } });
    const url = await redirectOf(() =>
      unlinkLoanFromDebtAction(form({ debt_id: DEBT_ID, loan_id: LOAN_ID })),
    );
    expect(decodeURIComponent(url)).toContain('falla de la base');
  });
});

describe('tipo de deuda del catálogo', () => {
  const hipoteca = { id: TYPE_ID, label: 'Mi hipoteca', behavior: 'mortgage' };

  it('al crear, el valor interno sale del comportamiento del tipo elegido y se guarda su id', async () => {
    resolveCatalogItemMock.mockResolvedValue(hipoteca);
    await redirectOf(() => createDebtAction(deuda({ liability_type_id: TYPE_ID })));
    expect(resolveCatalogItemMock).toHaveBeenCalledWith(
      mockSupabase,
      'liability_type',
      TYPE_ID,
      undefined,
    );
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'mortgage', liability_type_id: TYPE_ID }),
    );
  });

  it('un valor interno escrito a mano en el formulario no cuenta: manda el tipo del catálogo', async () => {
    resolveCatalogItemMock.mockResolvedValue(hipoteca);
    await redirectOf(() => createDebtAction(deuda({ type: 'student_loan' })));
    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ type: 'mortgage' }));
  });

  it('un tipo que no existe, es de otro o es de otra lista vuelve al formulario sin guardar', async () => {
    resolveCatalogItemMock.mockResolvedValue(null);
    const url = await redirectOf(() => createDebtAction(deuda()));
    expect(url).toContain('/app/deudas/nueva?error=');
    expect(decodeURIComponent(url)).toContain('tipo de deuda');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('sin elegir tipo no se guarda y ni siquiera consulta el catálogo', async () => {
    const fd = deuda();
    fd.delete('liability_type_id');
    const url = await redirectOf(() => createDebtAction(fd));
    expect(url).toContain('/app/deudas/nueva?error=');
    expect(resolveCatalogItemMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('al editar acepta el tipo que la deuda ya tenía aunque se haya ocultado, y guarda tipo e id', async () => {
    currentDebt.mockResolvedValue({ data: { contact_id: null, liability_type_id: TYPE_ID } });
    resolveCatalogItemMock.mockResolvedValue(hipoteca);
    const url = await redirectOf(() => editDebtAction(deuda({ debt_id: DEBT_ID })));
    expect(url).toBe(`/app/deudas/${DEBT_ID}`);
    expect(resolveCatalogItemMock).toHaveBeenCalledWith(
      mockSupabase,
      'liability_type',
      TYPE_ID,
      TYPE_ID,
    );
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'mortgage', liability_type_id: TYPE_ID }),
    );
  });

  it('al editar, un tipo que no se puede usar vuelve al formulario de edición sin guardar', async () => {
    resolveCatalogItemMock.mockResolvedValue(null);
    const url = await redirectOf(() => editDebtAction(deuda({ debt_id: DEBT_ID })));
    expect(url).toContain(`/app/deudas/${DEBT_ID}/editar?error=`);
    expect(updateMock).not.toHaveBeenCalled();
  });
});
