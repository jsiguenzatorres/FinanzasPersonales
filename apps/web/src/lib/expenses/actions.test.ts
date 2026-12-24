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

// Alta de la compra: insert(...).select('id').single(); el resultado se fija con singleMock.
const singleMock = vi.fn();
const insertMock = vi.fn((payload: unknown) => {
  void payload;
  return { select: () => ({ single: singleMock }) };
});
// Altas en cc_installment_plans (se espera directamente).
const planInsertMock = vi.fn();
// Cambios (update): se anota la tabla y lo que se escribió; el filtro (.eq) devuelve la misma cadena y se puede esperar.
const updateMock = vi.fn();
const updateChain: {
  eq: () => typeof updateChain;
  in: () => typeof updateChain;
  then: (resolve: (v: unknown) => unknown) => Promise<unknown>;
} = {
  eq: () => updateChain,
  in: () => updateChain,
  then: (resolve) => Promise.resolve({ error: null }).then(resolve),
};
// Tabla cuyo update falla (para probar qué pasa si la base no responde).
let failingUpdateTable: string | null = null;
const failingChain: typeof updateChain = {
  eq: () => failingChain,
  in: () => failingChain,
  then: (resolve) => Promise.resolve({ error: { message: 'falló' } }).then(resolve),
};
// Lecturas: tarjeta (tipo y cuenta de débito), plan de la compra y compra actual al editar.
const cardLookupMock = vi.fn();
const planLookupMock = vi.fn();
const currentTxMock = vi.fn();
const lookups: Record<string, ReturnType<typeof vi.fn>> = {
  credit_cards: cardLookupMock,
  cc_installment_plans: planLookupMock,
  transactions: currentTxMock,
};
const mockSupabase = {
  auth: {
    getUser: vi.fn(),
  },
  from: vi.fn((table: string) => ({
    insert: table === 'cc_installment_plans' ? planInsertMock : insertMock,
    update: (payload: unknown) => {
      updateMock(table, payload);
      return table === failingUpdateTable ? failingChain : updateChain;
    },
    select: () => ({ eq: () => ({ maybeSingle: lookups[table] }) }),
  })),
};

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const removeInterestMock = vi.fn(async (..._args: unknown[]) => true);
vi.mock('@/lib/installments/interest', () => ({
  removeInterestOfPurchase: (...args: unknown[]) => removeInterestMock(...args),
}));

const { createExpenseAction, editExpenseAction, deleteExpenseAction } = await import('./actions');

const VALID_ACCOUNT_ID = '11111111-1111-1111-1111-111111111111';
const USER_ID = '22222222-2222-2222-2222-222222222222';
const TX_ID = '44444444-4444-4444-4444-444444444444';
const CARD_ID = '33333333-3333-3333-3333-333333333333';

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

function validExpenseFields(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    amount: '45.50',
    currency: 'USD',
    transaction_date: '2026-07-20',
    payment_method: 'account',
    account_id: VALID_ACCOUNT_ID,
    merchant_name: 'Super Selectos',
    ...overrides,
  };
}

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
  failingUpdateTable = null;
  removeInterestMock.mockResolvedValue(true);
  mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
  singleMock.mockResolvedValue({ data: { id: TX_ID }, error: null });
  planInsertMock.mockResolvedValue({ error: null });
  planLookupMock.mockResolvedValue({ data: null });
  currentTxMock.mockResolvedValue({ data: null });
  cardLookupMock.mockResolvedValue({ data: { card_type: 'credit', debit_account_id: null } });
});

describe('createExpenseAction', () => {
  it('rechaza un monto negativo antes de tocar la base de datos', async () => {
    const url = await captureRedirect(() =>
      createExpenseAction(formData(validExpenseFields({ amount: '-10' }))),
    );
    expect(url).toContain('/app/gastos/nuevo?error=');
    expect(mockSupabase.auth.getUser).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('rechaza cuando no se selecciona ni cuenta ni tarjeta', async () => {
    const url = await captureRedirect(() =>
      createExpenseAction(formData(validExpenseFields({ account_id: '' }))),
    );
    expect(url).toContain('/app/gastos/nuevo?error=');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('redirige a /login si no hay sesión activa', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null } });

    const url = await captureRedirect(() => createExpenseAction(formData(validExpenseFields())));

    expect(url).toBe('/login');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('inserta la transacción con kind "expense" cuando se paga con cuenta', async () => {
    const url = await captureRedirect(() => createExpenseAction(formData(validExpenseFields())));

    expect(url).toBe('/app/gastos');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: USER_ID,
        account_id: VALID_ACCOUNT_ID,
        card_id: null,
        kind: 'expense',
        amount: 45.5,
        currency: 'USD',
        capture_source: 'manual',
      }),
    );
  });

  it('inserta la transacción con kind "cc_charge" cuando se paga con tarjeta', async () => {
    const cardId = '33333333-3333-3333-3333-333333333333';
    const url = await captureRedirect(() =>
      createExpenseAction(
        formData(validExpenseFields({ payment_method: 'card', account_id: '', card_id: cardId })),
      ),
    );

    expect(url).toBe('/app/gastos');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'cc_charge', card_id: cardId, account_id: null }),
    );
  });

  it('con tarjeta de débito guarda un gasto normal que sale de la cuenta asociada a la tarjeta', async () => {
    const cardId = '33333333-3333-3333-3333-333333333333';
    cardLookupMock.mockResolvedValue({
      data: { card_type: 'debit', debit_account_id: VALID_ACCOUNT_ID },
    });

    const url = await captureRedirect(() =>
      createExpenseAction(
        formData(validExpenseFields({ payment_method: 'card', account_id: '', card_id: cardId })),
      ),
    );

    expect(url).toBe('/app/gastos');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'expense', card_id: cardId, account_id: VALID_ACCOUNT_ID }),
    );
  });

  it('con una tarjeta que no existe o no es tuya no inserta nada y avisa', async () => {
    cardLookupMock.mockResolvedValue({ data: null });

    const url = await captureRedirect(() =>
      createExpenseAction(
        formData(
          validExpenseFields({
            payment_method: 'card',
            account_id: '',
            card_id: '33333333-3333-3333-3333-333333333333',
          }),
        ),
      ),
    );

    expect(url).toContain('/app/gastos/nuevo?error=');
    expect(decodeURIComponent(url)).toContain('La tarjeta no existe');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('marca capture_source como ocr_receipt cuando viene de un recibo escaneado', async () => {
    await captureRedirect(() =>
      createExpenseAction(formData(validExpenseFields({ receipt_url: 'attachments/foo.jpg' }))),
    );

    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        capture_source: 'ocr_receipt',
        receipt_url: 'attachments/foo.jpg',
      }),
    );
  });

  it('redirige con el error de Supabase si la inserción falla', async () => {
    singleMock.mockResolvedValue({ data: null, error: { message: 'constraint violation' } });

    const url = await captureRedirect(() => createExpenseAction(formData(validExpenseFields())));

    expect(url).toContain('/app/gastos/nuevo?error=');
    expect(decodeURIComponent(url)).toContain('constraint violation');
  });
});

describe('createExpenseAction: cuotas sin intereses', () => {
  const compra = (extra: Record<string, string> = {}) =>
    formData(
      validExpenseFields({
        amount: '90',
        payment_method: 'card',
        account_id: '',
        card_id: CARD_ID,
        transaction_date: '2026-12-10',
        merchant_name: 'Ventilador',
        installments_enabled: 'on',
        installments_count: '3',
        first_billing_date: '2026-12-15',
        ...extra,
      }),
    );

  it('registra el cargo por el total y guarda el plan de 3 cuotas de 30', async () => {
    const url = await captureRedirect(() => createExpenseAction(compra()));

    expect(url).toBe('/app/gastos');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'cc_charge', amount: 90, card_id: CARD_ID }),
    );
    expect(planInsertMock).toHaveBeenCalledWith({
      user_id: USER_ID,
      card_id: CARD_ID,
      transaction_id: TX_ID,
      description: 'Ventilador',
      total_amount: 90,
      installments_count: 3,
      installment_amount: 30,
      interest_rate_annual: 0,
      first_billing_date: '2026-12-15',
      status: 'active',
    });
  });

  it('usa la descripción de la compra como nombre del plan cuando la hay', async () => {
    await captureRedirect(() => createExpenseAction(compra({ description: 'Ventilador de pie' })));
    expect(planInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Ventilador de pie' }),
    );
  });

  it('con el total que no se divide exacto, la cuota se redondea y la última lo absorbe', async () => {
    await captureRedirect(() => createExpenseAction(compra({ amount: '100' })));
    expect(planInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        total_amount: 100,
        installment_amount: 33.33,
        installments_count: 3,
      }),
    );
  });

  it('sin marcar la casilla es un cargo normal: no se guarda ningún plan', async () => {
    const fields = validExpenseFields({ payment_method: 'card', account_id: '', card_id: CARD_ID });
    await captureRedirect(() => createExpenseAction(formData(fields)));
    expect(insertMock).toHaveBeenCalled();
    expect(planInsertMock).not.toHaveBeenCalled();
  });

  it('una tarjeta de débito no paga en cuotas: se rechaza sin registrar nada', async () => {
    cardLookupMock.mockResolvedValue({
      data: { card_type: 'debit', debit_account_id: VALID_ACCOUNT_ID },
    });
    const url = await captureRedirect(() => createExpenseAction(compra()));
    expect(url).toContain('/app/gastos/nuevo?error=');
    expect(decodeURIComponent(url)).toContain('tarjeta de crédito');
    expect(insertMock).not.toHaveBeenCalled();
    expect(planInsertMock).not.toHaveBeenCalled();
  });

  it('pagar con una cuenta tampoco admite cuotas', async () => {
    const url = await captureRedirect(() =>
      createExpenseAction(
        compra({ payment_method: 'account', account_id: VALID_ACCOUNT_ID, card_id: '' }),
      ),
    );
    expect(url).toContain('/app/gastos/nuevo?error=');
    expect(insertMock).not.toHaveBeenCalled();
    expect(planInsertMock).not.toHaveBeenCalled();
  });

  it('el primer corte no puede ser anterior a la compra', async () => {
    const url = await captureRedirect(() =>
      createExpenseAction(compra({ first_billing_date: '2026-12-09' })),
    );
    expect(url).toContain('/app/gastos/nuevo?error=');
    expect(decodeURIComponent(url)).toContain('anterior a la compra');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('exige entre 2 y 60 cuotas', async () => {
    for (const count of ['1', '61', '2.5', 'abc', '']) {
      const url = await captureRedirect(() =>
        createExpenseAction(compra({ installments_count: count })),
      );
      expect(url).toContain('/app/gastos/nuevo?error=');
    }
    expect(insertMock).not.toHaveBeenCalled();
    expect(planInsertMock).not.toHaveBeenCalled();
  });

  it('si no se puede guardar el plan, la compra se deshace para no dejar un cargo sin acuerdo', async () => {
    planInsertMock.mockResolvedValue({ error: { message: 'detalle interno' } });

    const url = await captureRedirect(() => createExpenseAction(compra()));

    expect(url).toContain('/app/gastos/nuevo?error=');
    expect(decodeURIComponent(url)).toContain('No se pudo guardar el plan de cuotas');
    expect(decodeURIComponent(url)).not.toContain('detalle interno');
    expect(updateMock).toHaveBeenCalledWith('transactions', { deleted_at: expect.any(String) });
  });

  it('un monto tan chico que la cuota sería de menos de un centavo se rechaza y se deshace', async () => {
    const url = await captureRedirect(() => createExpenseAction(compra({ amount: '0.01' })));
    expect(url).toContain('/app/gastos/nuevo?error=');
    expect(planInsertMock).not.toHaveBeenCalled();
    expect(updateMock).toHaveBeenCalledWith('transactions', { deleted_at: expect.any(String) });
  });
});

describe('editExpenseAction: compra a cuotas', () => {
  const activePlan = { id: 'p1', status: 'active', transaction_id: TX_ID };
  const edicion = (extra: Record<string, string> = {}) =>
    formData({
      expense_id: TX_ID,
      amount: '90',
      currency: 'USD',
      transaction_date: '2026-12-10',
      payment_method: 'card',
      card_id: CARD_ID,
      merchant_name: 'Ventilador',
      ...extra,
    });

  beforeEach(() => {
    currentTxMock.mockResolvedValue({ data: { amount: 90, currency: 'USD', card_id: CARD_ID } });
  });

  it('no deja cambiar el monto: descuadraría el acuerdo con el banco', async () => {
    planLookupMock.mockResolvedValue({ data: activePlan });
    const url = await captureRedirect(() => editExpenseAction(edicion({ amount: '120' })));
    expect(url).toContain(`/app/gastos/${TX_ID}/editar?error=`);
    expect(decodeURIComponent(url)).toContain('Esta compra está en cuotas');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('no deja cambiar la moneda ni la tarjeta', async () => {
    planLookupMock.mockResolvedValue({ data: activePlan });
    const otraMoneda = await captureRedirect(() => editExpenseAction(edicion({ currency: 'EUR' })));
    expect(otraMoneda).toContain('?error=');
    const otraTarjeta = await captureRedirect(() =>
      editExpenseAction(edicion({ card_id: '55555555-5555-5555-5555-555555555555' })),
    );
    expect(otraTarjeta).toContain('?error=');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('sí deja cambiar lo demás (comercio, categoría, fecha, notas)', async () => {
    planLookupMock.mockResolvedValue({ data: activePlan });
    const url = await captureRedirect(() =>
      editExpenseAction(edicion({ merchant_name: 'Ferretería' })),
    );
    expect(url).toBe(`/app/gastos/${TX_ID}`);
    expect(updateMock).toHaveBeenCalledWith(
      'transactions',
      expect.objectContaining({ merchant_name: 'Ferretería', amount: 90 }),
    );
  });

  it('una compra sin plan se edita como siempre, también el monto', async () => {
    const url = await captureRedirect(() => editExpenseAction(edicion({ amount: '120' })));
    expect(url).toBe(`/app/gastos/${TX_ID}`);
    expect(updateMock).toHaveBeenCalledWith(
      'transactions',
      expect.objectContaining({ amount: 120 }),
    );
  });

  it('con el plan cancelado el monto vuelve a poder cambiarse', async () => {
    planLookupMock.mockResolvedValue({ data: { ...activePlan, status: 'cancelled' } });
    const url = await captureRedirect(() => editExpenseAction(edicion({ amount: '120' })));
    expect(url).toBe(`/app/gastos/${TX_ID}`);
  });
});

describe('deleteExpenseAction', () => {
  it('elimina la compra y cancela su plan de cuotas', async () => {
    await deleteExpenseAction(formData({ transaction_id: TX_ID }));
    expect(updateMock).toHaveBeenCalledWith('transactions', { deleted_at: expect.any(String) });
    expect(updateMock).toHaveBeenCalledWith('cc_installment_plans', { status: 'cancelled' });
  });

  it('quita también los intereses ya registrados de la compra, después de cancelar su plan y antes de eliminarla', async () => {
    await deleteExpenseAction(formData({ transaction_id: TX_ID }));
    expect(removeInterestMock).toHaveBeenCalledTimes(1);
    expect(removeInterestMock).toHaveBeenCalledWith(mockSupabase, TX_ID);
    const planCall = updateMock.mock.calls.findIndex((c) => c[0] === 'cc_installment_plans');
    const txCall = updateMock.mock.calls.findIndex((c) => c[0] === 'transactions');
    const order = updateMock.mock.invocationCallOrder;
    expect(removeInterestMock.mock.invocationCallOrder[0]!).toBeGreaterThan(order[planCall]!);
    expect(removeInterestMock.mock.invocationCallOrder[0]!).toBeLessThan(order[txCall]!);
  });

  it('si no se pudo cancelar el plan, no elimina la compra ni quita nada: se puede reintentar', async () => {
    failingUpdateTable = 'cc_installment_plans';
    const url = await captureRedirect(() =>
      deleteExpenseAction(formData({ transaction_id: TX_ID })),
    );
    expect(url).toContain('/app/gastos?error=');
    expect(removeInterestMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalledWith('transactions', expect.anything());
  });

  it('si no se pudieron quitar los intereses, no elimina la compra', async () => {
    removeInterestMock.mockResolvedValue(false);
    const url = await captureRedirect(() =>
      deleteExpenseAction(formData({ transaction_id: TX_ID })),
    );
    expect(url).toContain('/app/gastos?error=');
    expect(updateMock).not.toHaveBeenCalledWith('transactions', expect.anything());
  });

  it('si falla al eliminar la compra misma lo avisa', async () => {
    failingUpdateTable = 'transactions';
    const url = await captureRedirect(() =>
      deleteExpenseAction(formData({ transaction_id: TX_ID })),
    );
    expect(url).toContain('/app/gastos?error=');
  });
});
