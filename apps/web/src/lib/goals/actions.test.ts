import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as debtsModule from './debts';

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

const loadGoalDebts = vi.fn();
vi.mock('./debts', async (original) => ({
  ...(await original<typeof debtsModule>()),
  loadGoalDebts: (...args: unknown[]) => loadGoalDebts(...args),
}));

const insertMock = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return Promise.resolve({ error: null });
});
// Editar: lee el tipo actual de la meta (select → eq → maybeSingle) y actualiza (update → eq).
const currentTypeMock = vi.fn<() => Promise<{ data: Record<string, unknown> | null }>>();
const updateEq = vi.fn(() => Promise.resolve({ error: null }));
const updateMock = vi.fn((payload: Record<string, unknown>) => {
  void payload;
  return { eq: updateEq };
});
const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn(() => ({
    insert: insertMock,
    update: updateMock,
    select: () => ({ eq: () => ({ maybeSingle: currentTypeMock, single: currentTypeMock }) }),
  })),
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { createGoalAction, createGoalContributionAction, editGoalAction } = await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const TYPE_ID = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const GOAL_ID = '55555555-5555-4555-8555-555555555555';
const CURRENT_TYPE_ID = 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2';

function meta(extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields: Record<string, string> = {
    name: 'Mi meta',
    goal_type_id: TYPE_ID,
    target_amount: '1000',
    currency: 'USD',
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
  resolveCatalogItemMock.mockResolvedValue({
    id: TYPE_ID,
    label: 'Comprar una moto',
    behavior: 'purchase',
  });
  currentTypeMock.mockResolvedValue({ data: { goal_type_id: CURRENT_TYPE_ID } });
});

describe('meta nueva: tipo del catálogo', () => {
  it('el valor interno sale del comportamiento del tipo elegido y se guarda su id', async () => {
    const url = await redirectOf(() => createGoalAction(meta()));
    expect(url).toBe('/app/metas');
    expect(resolveCatalogItemMock).toHaveBeenCalledWith(mockSupabase, 'goal_type', TYPE_ID);
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: USER_ID, type: 'purchase', goal_type_id: TYPE_ID }),
    );
  });

  it('un valor interno escrito a mano en el formulario no cuenta: manda el tipo del catálogo', async () => {
    await redirectOf(() => createGoalAction(meta({ type: 'retirement' })));
    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ type: 'purchase' }));
  });

  it('un tipo que no existe, es de otro o es de otra lista vuelve al formulario sin guardar', async () => {
    resolveCatalogItemMock.mockResolvedValue(null);
    const url = await redirectOf(() => createGoalAction(meta()));
    expect(url).toContain('/app/metas/nueva?error=');
    expect(decodeURIComponent(url)).toContain('tipo de meta');
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('sin elegir tipo no se guarda ni se consulta el catálogo', async () => {
    const fd = meta();
    fd.delete('goal_type_id');
    const url = await redirectOf(() => createGoalAction(fd));
    expect(url).toContain('/app/metas/nueva?error=');
    expect(resolveCatalogItemMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('un dato inválido (monto) se rechaza con su aviso y sin guardar', async () => {
    const url = await redirectOf(() => createGoalAction(meta({ target_amount: '0' })));
    expect(url).toContain('/app/metas/nueva?error=');
    expect(insertMock).not.toHaveBeenCalled();
  });
});

function edicion(extra: Record<string, string> = {}, sinTipo = false): FormData {
  const fd = new FormData();
  const fields: Record<string, string> = {
    goal_id: GOAL_ID,
    name: 'Mi meta',
    target_amount: '1500',
    goal_type_id: TYPE_ID,
    ...extra,
  };
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  if (sinTipo) fd.delete('goal_type_id');
  return fd;
}

describe('meta editada: tipo del catálogo', () => {
  it('cambiar el tipo guarda su id y el valor interno que sale de su comportamiento', async () => {
    const url = await redirectOf(() => editGoalAction(edicion()));
    expect(url).toBe(`/app/metas/${GOAL_ID}`);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Mi meta', type: 'purchase', goal_type_id: TYPE_ID }),
    );
    expect(updateEq).toHaveBeenCalledWith('id', GOAL_ID);
  });

  it('el tipo que la meta ya tiene se acepta aunque esté oculto: se le pasa como el actual', async () => {
    await redirectOf(() => editGoalAction(edicion()));
    expect(resolveCatalogItemMock).toHaveBeenCalledWith(
      mockSupabase,
      'goal_type',
      TYPE_ID,
      CURRENT_TYPE_ID,
    );
  });

  it('un valor interno escrito a mano en el formulario no cuenta: manda el tipo del catálogo', async () => {
    await redirectOf(() => editGoalAction(edicion({ type: 'retirement' })));
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ type: 'purchase' }));
  });

  it('un tipo que no existe, es de otra persona, de otra lista u oculto y no era el de la meta vuelve al formulario sin guardar', async () => {
    resolveCatalogItemMock.mockResolvedValue(null);
    const url = await redirectOf(() => editGoalAction(edicion()));
    expect(url).toContain(`/app/metas/${GOAL_ID}/editar?error=`);
    expect(decodeURIComponent(url)).toContain('tipo de meta');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('un formulario sin tipo (abierto antes del cambio) guarda lo demás y no toca el tipo', async () => {
    const url = await redirectOf(() => editGoalAction(edicion({}, true)));
    expect(url).toBe(`/app/metas/${GOAL_ID}`);
    expect(resolveCatalogItemMock).not.toHaveBeenCalled();
    const payload = updateMock.mock.calls[0]![0];
    expect(payload).not.toHaveProperty('type');
    expect(payload).not.toHaveProperty('goal_type_id');
  });

  it('un tipo vacío (la opción «dejar como está») tampoco toca el tipo', async () => {
    await redirectOf(() => editGoalAction(edicion({ goal_type_id: '' })));
    expect(resolveCatalogItemMock).not.toHaveBeenCalled();
    expect(updateMock.mock.calls[0]![0]).not.toHaveProperty('goal_type_id');
  });

  it('un dato inválido (monto) se rechaza con su aviso, sin consultar el catálogo ni guardar', async () => {
    const url = await redirectOf(() => editGoalAction(edicion({ target_amount: '0' })));
    expect(url).toContain(`/app/metas/${GOAL_ID}/editar?error=`);
    expect(resolveCatalogItemMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('si la base rechaza el cambio, avisa y no da por guardada la meta', async () => {
    updateEq.mockResolvedValueOnce({ error: { message: 'no se pudo' } } as never);
    const url = await redirectOf(() => editGoalAction(edicion()));
    expect(url).toContain(`/app/metas/${GOAL_ID}/editar?error=`);
  });
});

describe('meta ligada a una deuda', () => {
  const DEBT = '66666666-6666-4666-8666-666666666666';
  const CARD = '77777777-7777-4777-8777-777777777777';
  const debts = [
    { ref: `debt:${DEBT}`, kind: 'debt', name: 'Crédito', balance: 800, currency: 'EUR', href: '', open: true },
    { ref: `card:${CARD}`, kind: 'card', name: 'Tarjeta', balance: 300, currency: 'USD', href: '', open: true },
  ];
  const linkedGoal = {
    goal_type_id: TYPE_ID,
    user_id: USER_ID,
    currency: 'EUR',
    debt_id: DEBT,
    credit_card_id: null,
    liability_id: null,
    debt_start_balance: 1000,
  };

  beforeEach(() => {
    loadGoalDebts.mockResolvedValue(debts);
    resolveCatalogItemMock.mockResolvedValue({ id: TYPE_ID, label: 'Pago de deuda', behavior: 'debt_payoff' });
  });

  it('al crearla guarda la deuda y usa su moneda', async () => {
    const url = await redirectOf(() => createGoalAction(meta({ debt_ref: `debt:${DEBT}`, target_amount: '800' })));
    expect(url).toBe('/app/metas');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ debt_id: DEBT, credit_card_id: null, liability_id: null, currency: 'EUR' }),
    );
  });

  it.each([
    ['una deuda que no está en la lista', { debt_ref: 'debt:88888888-8888-4888-8888-888888888888' }, 'Elige la deuda'],
    ['un objetivo mayor que la deuda', { debt_ref: `card:${CARD}`, target_amount: '301' }, 'no puede pasar de'],
  ])('no guarda con %s', async (_name, extra, message) => {
    const url = await redirectOf(() => createGoalAction(meta(extra)));
    expect(decodeURIComponent(url)).toContain(message);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('una meta de otro tipo ignora la deuda', async () => {
    resolveCatalogItemMock.mockResolvedValue({ id: TYPE_ID, label: 'Viaje', behavior: 'travel' });
    await redirectOf(() => createGoalAction(meta({ debt_ref: `debt:${DEBT}` })));
    expect(insertMock.mock.calls[0]![0]).not.toHaveProperty('debt_id');
  });

  it('al editarla el tope es lo que se debía al empezar, no lo de hoy', async () => {
    currentTypeMock.mockResolvedValue({ data: linkedGoal });
    const edit = (target: string) =>
      redirectOf(() => editGoalAction(edicion({ debt_ref: `debt:${DEBT}`, target_amount: target })));
    expect(await edit('1000')).toBe(`/app/metas/${GOAL_ID}`);
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ debt_id: DEBT }));
    expect(decodeURIComponent(await edit('1001'))).toContain('no puede pasar de');
  });

  it('se puede quitar la deuda, y un formulario que no la trae no la toca', async () => {
    currentTypeMock.mockResolvedValue({ data: linkedGoal });
    await redirectOf(() => editGoalAction(edicion({ debt_ref: '' })));
    expect(updateMock).toHaveBeenLastCalledWith(expect.objectContaining({ debt_id: null }));
    await redirectOf(() => editGoalAction(edicion()));
    expect(updateMock.mock.lastCall![0]).not.toHaveProperty('debt_id');
  });

  it('no acepta abonos a mano', async () => {
    currentTypeMock.mockResolvedValue({ data: { status: 'active', debt_start_balance: 1000 } });
    const fd = new FormData();
    for (const [k, v] of Object.entries({ goal_id: GOAL_ID, amount: '10', currency: 'USD', contribution_date: '2026-12-25' }))
      fd.set(k, v);
    expect(decodeURIComponent(await redirectOf(() => createGoalContributionAction(fd)))).toContain('registra el pago en la deuda');
    expect(insertMock).not.toHaveBeenCalled();
  });
});
