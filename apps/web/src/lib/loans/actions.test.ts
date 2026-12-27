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

// El catálogo del usuario: cada prueba dice qué elementos existen.
type Item = { id: string; label: string; behavior: string | null } | null;
const resolveItem = vi.fn<(...args: unknown[]) => Promise<Item>>();
vi.mock('@/lib/catalogs/queries', () => ({
  resolveCatalogItem: (...args: unknown[]) => resolveItem(...args),
}));

// El directorio de contactos: cada prueba dice cuál existe.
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

// La casilla «Guardar en mis contactos» tiene sus propias pruebas (save-new.test.ts).
const saveNewContactMock = vi.fn<(...args: unknown[]) => Promise<string | null>>();
vi.mock('@/lib/contacts/save-new', () => ({
  saveNewContact: (...args: unknown[]) => saveNewContactMock(...args),
}));

// Los créditos propios (deudas): cada prueba dice cuál existe.
type Debt = {
  id: string;
  name: string;
  creditor: string;
  reference: string | null;
  currency: string;
  balance: number;
} | null;
const resolveDebtMock = vi.fn<(...args: unknown[]) => Promise<Debt>>();
vi.mock('@/lib/debts/queries', () => ({
  resolveDebt: (...args: unknown[]) => resolveDebtMock(...args),
}));

const txInsert = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return { select: () => ({ single: txSingle }) };
});
const txSingle = vi.fn();
const existingTx = vi.fn();
const loanInsert = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return Promise.resolve({ error: null as { message: string } | null });
});
const currentLoan = vi.fn();
const updateEq = vi.fn();
const updateMock = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return { eq: updateEq };
});

// Cambios en la compra (deshacerla) y en los planes de cuotas (alta y cancelación): el filtro se puede esperar.
const txUpdate = vi.fn();
const planInsert = vi.fn();
const planUpdate = vi.fn();
const updateChain: {
  eq: () => typeof updateChain;
  in: () => typeof updateChain;
  then: (resolve: (v: unknown) => unknown) => Promise<unknown>;
} = {
  eq: () => updateChain,
  in: () => updateChain,
  then: (resolve) => Promise.resolve({ error: null }).then(resolve),
};

const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn((table: string) => {
    if (table === 'transactions') {
      return {
        insert: txInsert,
        update: (payload: unknown) => {
          txUpdate(payload);
          return updateChain;
        },
        select: () => ({ eq: () => ({ eq: () => ({ single: existingTx }) }) }),
      };
    }
    if (table === 'cc_installment_plans') {
      return {
        insert: planInsert,
        update: (payload: unknown) => {
          planUpdate(payload);
          return updateChain;
        },
      };
    }
    return {
      insert: loanInsert,
      update: updateMock,
      select: () => ({ eq: () => ({ maybeSingle: currentLoan }) }),
    };
  }),
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { createFamilyLoanAction, editFamilyLoanAction } = await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';
const CARD_ID = '44444444-4444-4444-8444-444444444444';
const LOAN_ID = '55555555-5555-4555-8555-555555555555';
const TX_ID = '66666666-6666-4666-8666-666666666666';
const MODE_EFECTIVO = '77777777-7777-4777-8777-777777777777';
const MODE_TARJETA = '88888888-8888-4888-8888-888888888888';
const MODE_RETIRO = '99999999-9999-4999-8999-999999999999';
const CAT_ALIMENTOS = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CAT_OTRA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CONTACT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const DEBT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const OLD_DEBT_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const credito = {
  id: DEBT_ID,
  name: 'Crédito para préstamo familiar',
  creditor: 'Cooperativa Ejemplo',
  reference: null,
  currency: 'USD',
  balance: 500,
};

const ITEMS: Record<string, NonNullable<Item>> = {
  [MODE_EFECTIVO]: { id: MODE_EFECTIVO, label: 'Efectivo en mano', behavior: 'cash' },
  [MODE_TARJETA]: { id: MODE_TARJETA, label: 'Compra con mi tarjeta', behavior: 'credit_purchase' },
  [MODE_RETIRO]: { id: MODE_RETIRO, label: 'Adelanto', behavior: 'credit_cash_advance' },
  [CAT_ALIMENTOS]: { id: CAT_ALIMENTOS, label: 'Alimentos', behavior: null },
  [CAT_OTRA]: { id: CAT_OTRA, label: 'Mascotas', behavior: null },
};

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const prestamo = (extra: Record<string, string> = {}) =>
  formData({
    person_name: 'Persona Ejemplo',
    original_amount: '100',
    currency: 'USD',
    delivery_date: '2026-12-20',
    delivery_mode_id: MODE_EFECTIVO,
    origin_account_id: ACCOUNT_ID,
    category_id: CAT_ALIMENTOS,
    reminders_enabled: 'on',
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
  // Solo existen los elementos de ITEMS, y los ocultos no se aceptan (la consulta real hace lo mismo).
  resolveItem.mockImplementation(async (_supabase, _kind, id) => ITEMS[id as string] ?? null);
  resolveContactMock.mockResolvedValue(null);
  saveNewContactMock.mockResolvedValue(null);
  resolveDebtMock.mockResolvedValue(null);
  txSingle.mockResolvedValue({ data: { id: TX_ID }, error: null });
  existingTx.mockResolvedValue({ data: { id: TX_ID, amount: 100, user_id: USER_ID } });
  currentLoan.mockResolvedValue({ data: { category_id: CAT_ALIMENTOS, funded_by_debt_id: null } });
  updateEq.mockResolvedValue({ error: null });
  planInsert.mockResolvedValue({ error: null });
});

describe('préstamo nuevo: modalidad de entrega y categoría del catálogo', () => {
  it('deduce el valor interno de la modalidad elegida y guarda el id y el nombre de la categoría', async () => {
    const url = await redirectOf(() => createFamilyLoanAction(prestamo()));
    expect(url).toBe('/app/prestamos');
    expect(resolveItem).toHaveBeenCalledWith(mockSupabase, 'loan_delivery_mode', MODE_EFECTIVO);
    expect(resolveItem).toHaveBeenCalledWith(mockSupabase, 'loan_category', CAT_ALIMENTOS);
    expect(loanInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        delivery_method: 'cash',
        delivery_mode_id: MODE_EFECTIVO,
        category_id: CAT_ALIMENTOS,
        category: 'Alimentos',
      }),
    );
    expect(txInsert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'transfer_out', account_id: ACCOUNT_ID }),
    );
  });

  it('una modalidad renombrada con comportamiento de compra con tarjeta carga a la tarjeta', async () => {
    await redirectOf(() =>
      createFamilyLoanAction(
        prestamo({
          delivery_mode_id: MODE_TARJETA,
          origin_account_id: '',
          origin_card_id: CARD_ID,
        }),
      ),
    );
    expect(txInsert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'cc_charge', card_id: CARD_ID, account_id: null }),
    );
    expect(loanInsert).toHaveBeenCalledWith(
      expect.objectContaining({ delivery_method: 'credit_purchase' }),
    );
  });

  it('una modalidad que se apoya en el retiro con tarjeta registra un retiro de efectivo', async () => {
    await redirectOf(() =>
      createFamilyLoanAction(
        prestamo({ delivery_mode_id: MODE_RETIRO, origin_account_id: '', origin_card_id: CARD_ID }),
      ),
    );
    expect(txInsert).toHaveBeenCalledWith(expect.objectContaining({ kind: 'cc_cash_advance' }));
  });

  it('una modalidad con tarjeta sin elegir tarjeta se rechaza sin registrar nada', async () => {
    const url = await redirectOf(() =>
      createFamilyLoanAction(prestamo({ delivery_mode_id: MODE_TARJETA, origin_account_id: '' })),
    );
    expect(url).toContain('/app/prestamos/nuevo?error=');
    expect(decodeURIComponent(url)).toContain('Selecciona la tarjeta usada');
    expect(txInsert).not.toHaveBeenCalled();
    expect(loanInsert).not.toHaveBeenCalled();
  });

  it('una modalidad que no existe, no es tuya o está oculta se rechaza sin registrar nada', async () => {
    const url = await redirectOf(() =>
      createFamilyLoanAction(prestamo({ delivery_mode_id: CAT_OTRA.replace('b', 'c') })),
    );
    expect(url).toContain('/app/prestamos/nuevo?error=');
    expect(txInsert).not.toHaveBeenCalled();
    expect(loanInsert).not.toHaveBeenCalled();
  });

  it('una categoría que no existe o está oculta se rechaza sin registrar nada', async () => {
    const url = await redirectOf(() =>
      createFamilyLoanAction(prestamo({ category_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' })),
    );
    expect(url).toContain('/app/prestamos/nuevo?error=');
    expect(txInsert).not.toHaveBeenCalled();
    expect(loanInsert).not.toHaveBeenCalled();
  });

  it('sin categoría guarda null en las dos columnas (es opcional)', async () => {
    await redirectOf(() => createFamilyLoanAction(prestamo({ category_id: '' })));
    expect(loanInsert).toHaveBeenCalledWith(
      expect.objectContaining({ category_id: null, category: null }),
    );
  });

  it('vincular un gasto ya registrado no pide modalidad: usa «transfer» y deja que la base enlace la predefinida', async () => {
    await redirectOf(() =>
      createFamilyLoanAction(
        prestamo({
          existing_transaction_id: TX_ID,
          linked_amount: '40',
          delivery_mode_id: '',
          delivery_method: 'transfer',
          origin_account_id: '',
        }),
      ),
    );
    expect(txInsert).not.toHaveBeenCalled();
    const payload = loanInsert.mock.calls[0]?.[0] ?? {};
    expect(payload).toMatchObject({
      delivery_method: 'transfer',
      transaction_id: TX_ID,
      linked_amount: 40,
    });
    expect(payload).not.toHaveProperty('delivery_mode_id');
  });
});

describe('préstamo nuevo: deudor del directorio de contactos', () => {
  const contacto = {
    id: CONTACT_ID,
    name: 'Persona Ejemplo',
    email: 'persona@ejemplo.com',
    phone: null,
    relationship: 'Hermano/a',
  };

  it('toma nombre, relación y correo del contacto, no de lo que llegue escrito, y lo vincula', async () => {
    resolveContactMock.mockResolvedValue(contacto);
    await redirectOf(() =>
      createFamilyLoanAction(
        prestamo({
          contact_id: CONTACT_ID,
          person_name: 'Escrito a mano',
          relationship: 'Otro',
          person_email: 'otro@ejemplo.com',
        }),
      ),
    );
    expect(resolveContactMock).toHaveBeenCalledWith(mockSupabase, CONTACT_ID, 'debtor');
    expect(loanInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        contact_id: CONTACT_ID,
        person_name: 'Persona Ejemplo',
        relationship: 'Hermano/a',
        person_email: 'persona@ejemplo.com',
      }),
    );
    expect(txInsert).toHaveBeenCalledWith(
      expect.objectContaining({ merchant_name: 'Persona Ejemplo' }),
    );
  });

  it('escrito a mano y con la casilla, queda vinculado al contacto recién guardado', async () => {
    saveNewContactMock.mockResolvedValue(CONTACT_ID);
    await redirectOf(() =>
      createFamilyLoanAction(
        prestamo({ person_email: 'Nueva@Ejemplo.com', contact_relationship_id: CAT_OTRA }),
      ),
    );
    expect(saveNewContactMock).toHaveBeenCalledWith(mockSupabase, USER_ID, expect.any(FormData), {
      role: 'debtor',
      name: 'Persona Ejemplo',
      email: 'nueva@ejemplo.com',
      relationship: 'Mascotas',
    });
    expect(loanInsert).toHaveBeenCalledWith(
      expect.objectContaining({ contact_id: CONTACT_ID, relationship: 'Mascotas' }),
    );
  });

  it('si no se pudo guardar el contacto, el préstamo se registra igual', async () => {
    expect(await redirectOf(() => createFamilyLoanAction(prestamo()))).toBe('/app/prestamos');
    expect(loanInsert).toHaveBeenCalledWith(expect.objectContaining({ contact_id: null }));
  });

  it('un parentesco que ya no existe se rechaza sin registrar nada', async () => {
    const url = await redirectOf(() =>
      createFamilyLoanAction(prestamo({ contact_relationship_id: OLD_DEBT_ID })),
    );
    expect(decodeURIComponent(url)).toContain('parentesco');
    expect(loanInsert).not.toHaveBeenCalled();
    expect(txInsert).not.toHaveBeenCalled();
  });

  it('un contacto sin correo deja el préstamo sin correo', async () => {
    resolveContactMock.mockResolvedValue({ ...contacto, email: null });
    await redirectOf(() =>
      createFamilyLoanAction(
        prestamo({ contact_id: CONTACT_ID, person_email: 'otro@ejemplo.com' }),
      ),
    );
    expect(loanInsert).toHaveBeenCalledWith(
      expect.objectContaining({ contact_id: CONTACT_ID, person_email: null }),
    );
  });

  it('un contacto que no existe, está oculto o no es deudor se rechaza sin registrar nada', async () => {
    const url = await redirectOf(() =>
      createFamilyLoanAction(prestamo({ contact_id: CONTACT_ID })),
    );
    expect(url).toContain('/app/prestamos/nuevo?error=');
    expect(decodeURIComponent(url)).toContain('contacto elegido');
    expect(txInsert).not.toHaveBeenCalled();
    expect(loanInsert).not.toHaveBeenCalled();
  });

  it('sin contacto escribe los datos a mano y no vincula', async () => {
    await redirectOf(() =>
      createFamilyLoanAction(
        prestamo({ relationship: 'Prima', person_email: 'prima@ejemplo.com' }),
      ),
    );
    expect(resolveContactMock).not.toHaveBeenCalled();
    expect(loanInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        contact_id: null,
        person_name: 'Persona Ejemplo',
        relationship: 'Prima',
        person_email: 'prima@ejemplo.com',
      }),
    );
  });
});

describe('préstamo existente: categoría de destino', () => {
  const edicion = (extra: Record<string, string> = {}) =>
    formData({
      loan_id: LOAN_ID,
      person_name: 'Persona Ejemplo',
      reminders_enabled: 'on',
      category_id: CAT_ALIMENTOS,
      ...extra,
    });

  it('acepta la categoría que el préstamo ya tenía aunque se haya ocultado', async () => {
    const url = await redirectOf(() => editFamilyLoanAction(edicion()));
    expect(url).toBe(`/app/prestamos/${LOAN_ID}`);
    expect(resolveItem).toHaveBeenCalledWith(
      mockSupabase,
      'loan_category',
      CAT_ALIMENTOS,
      CAT_ALIMENTOS,
    );
  });

  it('cambia la categoría y su nombre', async () => {
    await redirectOf(() => editFamilyLoanAction(edicion({ category_id: CAT_OTRA })));
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ category_id: CAT_OTRA, category: 'Mascotas' }),
    );
  });

  it('una categoría oculta distinta de la que ya tenía vuelve al formulario sin guardar', async () => {
    const url = await redirectOf(() =>
      editFamilyLoanAction(edicion({ category_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' })),
    );
    expect(url).toContain(`/app/prestamos/${LOAN_ID}/editar?error=`);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('quitar la categoría guarda null cuando el préstamo tenía una', async () => {
    await redirectOf(() => editFamilyLoanAction(edicion({ category_id: '' })));
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ category_id: null, category: null }),
    );
  });

  it('un préstamo con texto de categoría anterior a los catálogos lo conserva si no se elige una', async () => {
    currentLoan.mockResolvedValue({ data: { category_id: null } });
    await redirectOf(() => editFamilyLoanAction(edicion({ category_id: '' })));
    const payload = updateMock.mock.calls[0]?.[0] ?? {};
    expect(payload).not.toHaveProperty('category');
    expect(payload).not.toHaveProperty('category_id');
  });
});

describe('préstamo nuevo: crédito con el que se financió', () => {
  it('guarda el vínculo con el crédito elegido', async () => {
    resolveDebtMock.mockResolvedValue(credito);
    await redirectOf(() => createFamilyLoanAction(prestamo({ funded_by_debt_id: DEBT_ID })));
    expect(resolveDebtMock).toHaveBeenCalledWith(mockSupabase, DEBT_ID);
    expect(loanInsert).toHaveBeenCalledWith(
      expect.objectContaining({ funded_by_debt_id: DEBT_ID }),
    );
  });

  it('sin crédito (con dinero propio) guarda null', async () => {
    await redirectOf(() => createFamilyLoanAction(prestamo()));
    expect(resolveDebtMock).not.toHaveBeenCalled();
    expect(loanInsert).toHaveBeenCalledWith(expect.objectContaining({ funded_by_debt_id: null }));
  });

  it('un crédito que no existe, no es tuyo o ya no está activo se rechaza sin registrar nada', async () => {
    const url = await redirectOf(() =>
      createFamilyLoanAction(prestamo({ funded_by_debt_id: DEBT_ID })),
    );
    expect(url).toContain('/app/prestamos/nuevo?error=');
    expect(decodeURIComponent(url)).toContain('crédito elegido');
    expect(txInsert).not.toHaveBeenCalled();
    expect(loanInsert).not.toHaveBeenCalled();
  });

  it('al vincular un gasto ya registrado también se puede indicar el crédito', async () => {
    resolveDebtMock.mockResolvedValue(credito);
    await redirectOf(() =>
      createFamilyLoanAction(
        prestamo({
          existing_transaction_id: TX_ID,
          linked_amount: '40',
          delivery_mode_id: '',
          delivery_method: 'transfer',
          origin_account_id: '',
          funded_by_debt_id: DEBT_ID,
        }),
      ),
    );
    expect(loanInsert).toHaveBeenCalledWith(
      expect.objectContaining({ funded_by_debt_id: DEBT_ID }),
    );
  });
});

describe('préstamo existente: crédito con el que se financió', () => {
  const edicion = (extra: Record<string, string> = {}) =>
    formData({
      loan_id: LOAN_ID,
      person_name: 'Persona Ejemplo',
      reminders_enabled: 'on',
      category_id: CAT_ALIMENTOS,
      ...extra,
    });

  it('acepta el crédito que el préstamo ya tenía aunque se haya pagado después', async () => {
    currentLoan.mockResolvedValue({
      data: { category_id: CAT_ALIMENTOS, funded_by_debt_id: OLD_DEBT_ID },
    });
    resolveDebtMock.mockResolvedValue({ ...credito, id: OLD_DEBT_ID });
    await redirectOf(() => editFamilyLoanAction(edicion({ funded_by_debt_id: OLD_DEBT_ID })));
    expect(resolveDebtMock).toHaveBeenCalledWith(mockSupabase, OLD_DEBT_ID, OLD_DEBT_ID);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ funded_by_debt_id: OLD_DEBT_ID }),
    );
  });

  it('cambia el crédito', async () => {
    resolveDebtMock.mockResolvedValue(credito);
    await redirectOf(() => editFamilyLoanAction(edicion({ funded_by_debt_id: DEBT_ID })));
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ funded_by_debt_id: DEBT_ID }),
    );
  });

  it('quitar el crédito deja null', async () => {
    currentLoan.mockResolvedValue({
      data: { category_id: CAT_ALIMENTOS, funded_by_debt_id: OLD_DEBT_ID },
    });
    await redirectOf(() => editFamilyLoanAction(edicion({ funded_by_debt_id: '' })));
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ funded_by_debt_id: null }));
  });

  it('un crédito que no sirve vuelve al formulario sin guardar', async () => {
    const url = await redirectOf(() =>
      editFamilyLoanAction(edicion({ funded_by_debt_id: DEBT_ID })),
    );
    expect(url).toContain(`/app/prestamos/${LOAN_ID}/editar?error=`);
    expect(updateMock).not.toHaveBeenCalled();
  });
});

describe('préstamo con compra con tarjeta a cuotas sin intereses', () => {
  const aCuotas = (extra: Record<string, string> = {}) =>
    prestamo({
      original_amount: '90',
      delivery_mode_id: MODE_TARJETA,
      origin_account_id: '',
      origin_card_id: CARD_ID,
      installments_enabled: 'on',
      installments_count: '3',
      first_billing_date: '2026-12-25',
      ...extra,
    });

  it('el préstamo sigue por el total y el plan queda enlazado a la misma compra', async () => {
    const url = await redirectOf(() => createFamilyLoanAction(aCuotas()));

    expect(url).toBe('/app/prestamos');
    expect(txInsert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'cc_charge', amount: 90, card_id: CARD_ID }),
    );
    expect(planInsert).toHaveBeenCalledWith({
      user_id: USER_ID,
      card_id: CARD_ID,
      transaction_id: TX_ID,
      description: 'Préstamo familiar — Persona Ejemplo',
      total_amount: 90,
      installments_count: 3,
      installment_amount: 30,
      interest_rate_annual: 0,
      first_billing_date: '2026-12-25',
      status: 'active',
    });
    expect(loanInsert).toHaveBeenCalledWith(
      expect.objectContaining({ original_amount: 90, balance: 90, transaction_id: TX_ID }),
    );
  });

  it('sin marcar la casilla no se guarda ningún plan', async () => {
    await redirectOf(() => createFamilyLoanAction(aCuotas({ installments_enabled: '' })));
    expect(planInsert).not.toHaveBeenCalled();
    expect(loanInsert).toHaveBeenCalled();
  });

  it('un préstamo en efectivo no admite cuotas', async () => {
    const url = await redirectOf(() =>
      createFamilyLoanAction(
        prestamo({
          installments_enabled: 'on',
          installments_count: '3',
          first_billing_date: '2026-12-25',
        }),
      ),
    );
    expect(url).toContain('/app/prestamos/nuevo?error=');
    expect(txInsert).not.toHaveBeenCalled();
    expect(planInsert).not.toHaveBeenCalled();
    expect(loanInsert).not.toHaveBeenCalled();
  });

  it('el retiro de efectivo con tarjeta no se paga en cuotas sin intereses', async () => {
    const url = await redirectOf(() =>
      createFamilyLoanAction(aCuotas({ delivery_mode_id: MODE_RETIRO })),
    );
    expect(url).toContain('/app/prestamos/nuevo?error=');
    expect(txInsert).not.toHaveBeenCalled();
    expect(planInsert).not.toHaveBeenCalled();
  });

  it('vincular un gasto que ya existe no crea cuotas', async () => {
    const url = await redirectOf(() =>
      createFamilyLoanAction(
        prestamo({
          existing_transaction_id: TX_ID,
          linked_amount: '40',
          delivery_mode_id: '',
          delivery_method: 'transfer',
          origin_account_id: '',
          installments_enabled: 'on',
          installments_count: '3',
          first_billing_date: '2026-12-25',
        }),
      ),
    );
    expect(url).toContain('/app/prestamos/nuevo?error=');
    expect(planInsert).not.toHaveBeenCalled();
  });

  it('el primer corte no puede ser anterior a la entrega', async () => {
    const url = await redirectOf(() =>
      createFamilyLoanAction(aCuotas({ first_billing_date: '2026-12-19' })),
    );
    expect(url).toContain('/app/prestamos/nuevo?error=');
    expect(txInsert).not.toHaveBeenCalled();
  });

  it('si no se puede guardar el plan, se deshace la compra y no se registra el préstamo', async () => {
    planInsert.mockResolvedValue({ error: { message: 'detalle interno' } });
    const url = await redirectOf(() => createFamilyLoanAction(aCuotas()));
    expect(url).toContain('/app/prestamos/nuevo?error=');
    expect(decodeURIComponent(url)).toContain('No se pudo guardar el plan de cuotas');
    expect(decodeURIComponent(url)).not.toContain('detalle interno');
    expect(txUpdate).toHaveBeenCalledWith({ deleted_at: expect.any(String) });
    expect(loanInsert).not.toHaveBeenCalled();
  });

  it('si falla el registro del préstamo, se cancela el plan y se deshace la compra', async () => {
    loanInsert.mockResolvedValueOnce({ error: { message: 'falla del préstamo' } });
    const url = await redirectOf(() => createFamilyLoanAction(aCuotas()));
    expect(decodeURIComponent(url)).toContain('falla del préstamo');
    expect(planUpdate).toHaveBeenCalledWith({ status: 'cancelled' });
    expect(txUpdate).toHaveBeenCalledWith({ deleted_at: expect.any(String) });
  });

  it('también sin cuotas, un préstamo que no se pudo registrar no deja el cargo suelto', async () => {
    loanInsert.mockResolvedValueOnce({ error: { message: 'falla del préstamo' } });
    await redirectOf(() => createFamilyLoanAction(prestamo()));
    expect(txUpdate).toHaveBeenCalledWith({ deleted_at: expect.any(String) });
    expect(planUpdate).not.toHaveBeenCalled();
  });
});

describe('préstamo existente: deudor del directorio de contactos', () => {
  const OLD_CONTACT = 'abababab-abab-4bab-8bab-abababababab';
  const contacto = {
    id: CONTACT_ID,
    name: 'Contacto Ejemplo',
    email: 'contacto@ejemplo.com',
    phone: null,
    relationship: 'Hermano/a',
  };
  const edicion = (extra: Record<string, string> = {}) =>
    formData({
      loan_id: LOAN_ID,
      person_name: 'Escrito a mano',
      relationship: 'Amigo',
      person_email: 'mano@ejemplo.com',
      reminders_enabled: 'on',
      category_id: CAT_ALIMENTOS,
      ...extra,
    });

  it('al elegir otro contacto, nombre, relación y correo salen del contacto y el préstamo se vincula a él', async () => {
    resolveContactMock.mockResolvedValue(contacto);
    const url = await redirectOf(() => editFamilyLoanAction(edicion({ contact_id: CONTACT_ID })));
    expect(url).toBe(`/app/prestamos/${LOAN_ID}`);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        person_name: 'Contacto Ejemplo',
        relationship: 'Hermano/a',
        person_email: 'contacto@ejemplo.com',
        contact_id: CONTACT_ID,
      }),
    );
  });

  it('acepta el contacto que el préstamo ya tenía aunque se haya archivado', async () => {
    currentLoan.mockResolvedValue({
      data: { category_id: CAT_ALIMENTOS, funded_by_debt_id: null, contact_id: CONTACT_ID },
    });
    resolveContactMock.mockResolvedValue(contacto);
    await redirectOf(() => editFamilyLoanAction(edicion({ contact_id: CONTACT_ID })));
    expect(resolveContactMock).toHaveBeenCalledWith(mockSupabase, CONTACT_ID, 'debtor', CONTACT_ID);
  });

  it('un contacto distinto del que tenía se valida como nuevo: debe estar activo y ser deudor', async () => {
    currentLoan.mockResolvedValue({
      data: { category_id: CAT_ALIMENTOS, funded_by_debt_id: null, contact_id: OLD_CONTACT },
    });
    resolveContactMock.mockResolvedValue(contacto);
    await redirectOf(() => editFamilyLoanAction(edicion({ contact_id: CONTACT_ID })));
    expect(resolveContactMock).toHaveBeenCalledWith(
      mockSupabase,
      CONTACT_ID,
      'debtor',
      OLD_CONTACT,
    );
  });

  it('un contacto que no existe, está oculto o no es deudor vuelve al formulario sin guardar', async () => {
    const url = await redirectOf(() => editFamilyLoanAction(edicion({ contact_id: CONTACT_ID })));
    expect(url).toContain(`/app/prestamos/${LOAN_ID}/editar?error=`);
    expect(decodeURIComponent(url)).toContain('contacto elegido');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('al pasar a «a mano» desvincula el préstamo y guarda lo escrito', async () => {
    currentLoan.mockResolvedValue({
      data: { category_id: CAT_ALIMENTOS, funded_by_debt_id: null, contact_id: CONTACT_ID },
    });
    await redirectOf(() => editFamilyLoanAction(edicion()));
    expect(resolveContactMock).not.toHaveBeenCalled();
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        person_name: 'Escrito a mano',
        relationship: 'Amigo',
        person_email: 'mano@ejemplo.com',
        contact_id: null,
      }),
    );
  });

  it('un contacto sin correo ni parentesco deja esos datos vacíos en vez de conservar los escritos', async () => {
    resolveContactMock.mockResolvedValue({ ...contacto, email: null, relationship: null });
    await redirectOf(() => editFamilyLoanAction(edicion({ contact_id: CONTACT_ID })));
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ person_email: null, relationship: null, contact_id: CONTACT_ID }),
    );
  });

  it('recorta un nombre de contacto más largo de lo que admite el préstamo', async () => {
    resolveContactMock.mockResolvedValue({ ...contacto, name: 'N'.repeat(130) });
    await redirectOf(() => editFamilyLoanAction(edicion({ contact_id: CONTACT_ID })));
    const payload = updateMock.mock.calls[0]?.[0] as { person_name: string };
    expect(payload.person_name).toHaveLength(100);
  });
});
