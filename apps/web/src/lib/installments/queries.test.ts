import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchActivePlans, settleFinishedPlans, type InstallmentPlan } from './queries';

// El registro del interés tiene sus propias pruebas (interest.test.ts): aquí solo importa cuándo se llama y qué se hace con el resultado.
const postInterestMock = vi.fn(async (..._args: unknown[]) => new Set<string>());
vi.mock('./interest', () => ({
  postInterestForPlans: (...args: unknown[]) => postInterestMock(...args),
}));

const updateMock = vi.fn();
const inCalls: Array<[string, unknown]> = [];
const eqCalls: Array<[string, unknown]> = [];
let selectResult: { data: unknown[] | null } = { data: [] };
let updateError: { message: string } | null = null;

/** Un cliente de mentira: el select devuelve `selectResult`; el update anota lo que se le pidió. */
function updateChain() {
  const chain: {
    in: (column: string, values: unknown) => typeof chain;
    eq: (column: string, value: unknown) => typeof chain;
    then: (resolve: (v: unknown) => unknown) => Promise<unknown>;
  } = {
    in: (column, values) => {
      inCalls.push([column, values]);
      return chain;
    },
    eq: (column, value) => {
      eqCalls.push([column, value]);
      return chain;
    },
    then: (resolve) => Promise.resolve({ error: updateError }).then(resolve),
  };
  return chain;
}

function selectChain() {
  const chain: {
    eq: () => typeof chain;
    in: () => typeof chain;
    order: () => Promise<unknown>;
  } = {
    eq: () => chain,
    in: () => chain,
    order: () => Promise.resolve(selectResult),
  };
  return chain;
}

const supabase = {
  from: vi.fn(() => ({
    select: () => selectChain(),
    update: (payload: unknown) => {
      updateMock(payload);
      return updateChain();
    },
  })),
} as unknown as Parameters<typeof fetchActivePlans>[0];

const plan = (id: string, over: Partial<InstallmentPlan> = {}): InstallmentPlan =>
  ({
    id,
    user_id: 'u1',
    card_id: 'c1',
    transaction_id: null,
    description: 'Compra Ejemplo',
    total_amount: 90,
    installments_count: 3,
    installment_amount: 30,
    interest_rate_annual: 0,
    first_billing_date: '2027-01-15', // cuotas: 15 ene, 15 feb y 15 mar de 2027
    status: 'active',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...over,
  }) as InstallmentPlan;

beforeEach(() => {
  vi.clearAllMocks();
  inCalls.length = 0;
  eqCalls.length = 0;
  selectResult = { data: [] };
  updateError = null;
});

describe('settleFinishedPlans', () => {
  it('pasa a completado los planes cuyas cuotas ya se facturaron todas y no los devuelve', async () => {
    const vigente = plan('vigente');
    const terminado = plan('terminado', { first_billing_date: '2026-10-15' }); // 15 oct, 15 nov y 15 dic
    const result = await settleFinishedPlans(supabase, [vigente, terminado], '2027-01-20');

    expect(updateMock).toHaveBeenCalledWith({ status: 'completed' });
    expect(inCalls).toContainEqual(['id', ['terminado']]);
    // Solo toca los que siguen activos: si otro dispositivo lo cambió entretanto, no lo pisa.
    expect(eqCalls).toContainEqual(['status', 'active']);
    expect(result).toEqual([vigente]);
  });

  it('el día del último corte el plan ya cuenta como terminado', async () => {
    const result = await settleFinishedPlans(supabase, [plan('p')], '2027-03-15');
    expect(result).toEqual([]);
    expect(updateMock).toHaveBeenCalledWith({ status: 'completed' });
  });

  it('un día antes del último corte sigue activo y no escribe nada', async () => {
    const planes = [plan('p')];
    const result = await settleFinishedPlans(supabase, planes, '2027-03-14');
    expect(result).toBe(planes);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('agrupa todos los terminados en una sola escritura', async () => {
    const a = plan('a', { first_billing_date: '2026-01-15' });
    const b = plan('b', { first_billing_date: '2026-02-15' });
    await settleFinishedPlans(supabase, [a, b, plan('c')], '2027-01-20');
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(inCalls).toContainEqual(['id', ['a', 'b']]);
  });

  it('si la escritura falla igual deja de devolver el plan terminado (no aparta nada) y no rompe', async () => {
    updateError = { message: 'sin conexión' };
    const result = await settleFinishedPlans(
      supabase,
      [plan('terminado', { first_billing_date: '2026-10-15' })],
      '2027-01-20',
    );
    expect(result).toEqual([]);
  });

  it('no toca los planes que no están activos', async () => {
    const cancelado = plan('x', { status: 'cancelled', first_billing_date: '2026-01-15' });
    const result = await settleFinishedPlans(supabase, [cancelado], '2027-01-20');
    expect(updateMock).not.toHaveBeenCalled();
    expect(result).toEqual([cancelado]);
  });
});

describe('settleFinishedPlans con intereses', () => {
  // 15 oct, 15 nov y 15 dic de 2026: a 2027-01-20 ya se facturaron todas.
  const terminadoConInteres = () =>
    plan('con-interes', {
      total_amount: 900,
      installment_amount: 306,
      interest_rate_annual: 12,
      first_billing_date: '2026-10-15',
    });

  it('antes de completar un plan con intereses registra el interés de todas sus cuotas', async () => {
    const terminado = terminadoConInteres();
    const result = await settleFinishedPlans(supabase, [terminado, plan('vigente')], '2027-01-20');
    expect(postInterestMock).toHaveBeenCalledTimes(1);
    expect(postInterestMock).toHaveBeenCalledWith(supabase, [terminado], '2027-01-20');
    // El registro ocurre antes de marcar el plan como completado.
    expect(postInterestMock.mock.invocationCallOrder[0]!).toBeLessThan(
      updateMock.mock.invocationCallOrder[0]!,
    );
    expect(updateMock).toHaveBeenCalledWith({ status: 'completed' });
    expect(inCalls).toContainEqual(['id', ['con-interes']]);
    expect(result.map((p) => p.id)).toEqual(['vigente']);
  });

  it('si no se pudo registrar el interés, el plan sigue activo y se reintenta en la próxima lectura', async () => {
    postInterestMock.mockResolvedValueOnce(new Set(['con-interes']));
    const terminado = terminadoConInteres();
    const result = await settleFinishedPlans(supabase, [terminado], '2027-01-20');
    expect(updateMock).not.toHaveBeenCalled();
    expect(result).toEqual([terminado]);
  });

  it('un fallo en un plan no frena a los demás terminados', async () => {
    postInterestMock.mockResolvedValueOnce(new Set(['con-interes']));
    const sinInteres = plan('sin-interes', { first_billing_date: '2026-10-15' });
    const result = await settleFinishedPlans(
      supabase,
      [terminadoConInteres(), sinInteres],
      '2027-01-20',
    );
    expect(inCalls).toContainEqual(['id', ['sin-interes']]);
    expect(result.map((p) => p.id)).toEqual(['con-interes']);
  });

  it('no registra nada si ningún plan terminó', async () => {
    await settleFinishedPlans(supabase, [plan('vigente')], '2027-01-20');
    expect(postInterestMock).not.toHaveBeenCalled();
  });
});

describe('fetchActivePlans', () => {
  it('lee los planes activos y deja al día los terminados', async () => {
    selectResult = {
      data: [plan('vigente'), plan('terminado', { first_billing_date: '2026-10-15' })],
    };
    const result = await fetchActivePlans(supabase, undefined, '2027-01-20');
    expect(result.map((p) => p.id)).toEqual(['vigente']);
    expect(updateMock).toHaveBeenCalledWith({ status: 'completed' });
  });

  it('sin tarjetas no consulta nada', async () => {
    expect(await fetchActivePlans(supabase, [])).toEqual([]);
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it('sin planes devuelve una lista vacía', async () => {
    selectResult = { data: null };
    expect(await fetchActivePlans(supabase, ['c1'], '2027-01-20')).toEqual([]);
    expect(updateMock).not.toHaveBeenCalled();
  });
});
