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

const updateMock = vi.fn();
const eqCalls: Array<[string, unknown]> = [];
const inCalls: Array<[string, unknown]> = [];
/** Hoy para las pruebas: el primer corte de `activePlan` es 2027-01-15, así que a esta fecha ya se facturó la primera. */
const TODAY = '2027-01-20';
let purchaseDate: string | null = '2026-12-10';
let updateResult: { data: unknown; error: { message: string } | null } = {
  data: [{ id: 'x' }],
  error: null,
};

// Lo que devuelve el update: sin `.select()` solo el error; con `.select('id')` también las filas tocadas.
function updateChain() {
  let selected = false;
  const chain: {
    eq: (column: string, value: unknown) => typeof chain;
    in: (column: string, values: unknown) => typeof chain;
    select: (columns: string) => typeof chain;
    then: (resolve: (v: unknown) => unknown) => Promise<unknown>;
  } = {
    eq: (column, value) => {
      eqCalls.push([column, value]);
      return chain;
    },
    in: (column, values) => {
      inCalls.push([column, values]);
      return chain;
    },
    select: () => {
      selected = true;
      return chain;
    },
    then: (resolve) => Promise.resolve(selected ? updateResult : { error: null }).then(resolve),
  };
  return chain;
}

const mockSupabase = {
  from: vi.fn((table: string) => ({
    update: (payload: unknown) => {
      updateMock(table, payload);
      return updateChain();
    },
    select: () => ({
      eq: () => ({
        maybeSingle: () =>
          Promise.resolve({
            data: purchaseDate ? { transaction_date: purchaseDate } : null,
          }),
      }),
    }),
  })),
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const fetchPlanMock = vi.fn();
vi.mock('./queries', () => ({
  fetchPlanById: (...args: unknown[]) => fetchPlanMock(...args),
  todayIso: () => TODAY,
}));

const { cancelInstallmentPlanAction, updateInstallmentPlanAction } = await import('./actions');

const PLAN_ID = '11111111-1111-4111-8111-111111111111';

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

async function redirectOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (err) {
    if (err instanceof RedirectSignal) return err.url;
    throw err;
  }
  return '';
}

const activePlan = {
  id: PLAN_ID,
  transaction_id: '44444444-4444-4444-8444-444444444444',
  total_amount: 90,
  installments_count: 3,
  installment_amount: 30,
  first_billing_date: '2027-01-15',
  status: 'active',
};

beforeEach(() => {
  vi.clearAllMocks();
  eqCalls.length = 0;
  inCalls.length = 0;
  purchaseDate = '2026-12-10';
  updateResult = { data: [{ id: PLAN_ID }], error: null };
  fetchPlanMock.mockResolvedValue(activePlan);
});

describe('cancelInstallmentPlanAction', () => {
  it('marca el plan como cancelado, solo si estaba activo, y vuelve a Tarjetas', async () => {
    const url = await redirectOf(() => cancelInstallmentPlanAction(formData({ plan_id: PLAN_ID })));
    expect(url).toBe('/app/tarjetas');
    expect(updateMock).toHaveBeenCalledWith('cc_installment_plans', { status: 'cancelled' });
    expect(eqCalls).toContainEqual(['id', PLAN_ID]);
    expect(eqCalls).toContainEqual(['status', 'active']);
  });

  it('sin un id de plan no toca la base', async () => {
    await cancelInstallmentPlanAction(formData({}));
    expect(updateMock).not.toHaveBeenCalled();
  });
});

describe('updateInstallmentPlanAction', () => {
  const fields = (over: Record<string, string> = {}) => ({
    plan_id: PLAN_ID,
    installments_count: '6',
    first_billing_date: '2027-02-15',
    ...over,
  });

  it('guarda el nuevo número de cuotas y primer corte, recalcula la cuota y vuelve a Tarjetas', async () => {
    const url = await redirectOf(() => updateInstallmentPlanAction(formData(fields())));
    expect(url).toBe('/app/tarjetas');
    expect(updateMock).toHaveBeenCalledWith('cc_installment_plans', {
      installments_count: 6,
      installment_amount: 15,
      first_billing_date: '2027-02-15',
      status: 'active',
    });
    expect(eqCalls).toContainEqual(['id', PLAN_ID]);
    // Se edita un plan activo o completado, pero nunca uno cancelado.
    expect(inCalls).toContainEqual(['status', ['active', 'completed']]);
  });

  it('no cambia el total ni la tarjeta: solo el reparto, el primer corte y el estado', async () => {
    await redirectOf(() => updateInstallmentPlanAction(formData(fields())));
    const [, payload] = updateMock.mock.calls[0]!;
    expect(Object.keys(payload as object).sort()).toEqual([
      'first_billing_date',
      'installment_amount',
      'installments_count',
      'status',
    ]);
  });

  describe('un plan ya completado', () => {
    const completedPlan = {
      ...activePlan,
      first_billing_date: '2026-10-15', // 3 cuotas: 15 oct, 15 nov y 15 dic de 2026 → todas facturadas a TODAY
      status: 'completed',
    };

    beforeEach(() => {
      purchaseDate = '2026-09-01'; // la compra es anterior a los cortes que se prueban
    });

    it('se puede corregir: con fechas que dejan cuotas por facturar vuelve a quedar activo', async () => {
      fetchPlanMock.mockResolvedValue(completedPlan);
      const url = await redirectOf(() =>
        updateInstallmentPlanAction(
          formData(fields({ installments_count: '3', first_billing_date: '2027-02-15' })),
        ),
      );
      expect(url).toBe('/app/tarjetas');
      expect(updateMock).toHaveBeenCalledWith('cc_installment_plans', {
        installments_count: 3,
        installment_amount: 30,
        first_billing_date: '2027-02-15',
        status: 'active',
      });
    });

    it('si con las fechas nuevas ya se facturaron todas, sigue completado', async () => {
      fetchPlanMock.mockResolvedValue(completedPlan);
      await redirectOf(() =>
        updateInstallmentPlanAction(
          formData(fields({ installments_count: '2', first_billing_date: '2026-11-15' })),
        ),
      );
      expect(updateMock).toHaveBeenCalledWith('cc_installment_plans', {
        installments_count: 2,
        installment_amount: 45,
        first_billing_date: '2026-11-15',
        status: 'completed',
      });
    });

    it('al editar un plan activo cuyas cuotas quedan todas facturadas, pasa a completado', async () => {
      await redirectOf(() =>
        updateInstallmentPlanAction(
          formData(fields({ installments_count: '2', first_billing_date: '2026-10-15' })),
        ),
      );
      expect(updateMock).toHaveBeenCalledWith('cc_installment_plans', {
        installments_count: 2,
        installment_amount: 45,
        first_billing_date: '2026-10-15',
        status: 'completed',
      });
    });
  });

  it('repartiendo un total que no se divide exacto, la cuota va redondeada (la última absorbe)', async () => {
    fetchPlanMock.mockResolvedValue({ ...activePlan, total_amount: 100 });
    await redirectOf(() =>
      updateInstallmentPlanAction(formData(fields({ installments_count: '3' }))),
    );
    expect(updateMock).toHaveBeenCalledWith('cc_installment_plans', {
      installments_count: 3,
      installment_amount: 33.33,
      first_billing_date: '2027-02-15',
      status: 'active',
    });
  });

  it('un plan con intereses todavía no se edita: avisa y no toca la base', async () => {
    fetchPlanMock.mockResolvedValue({ ...activePlan, interest_rate_annual: 24 });
    const url = await redirectOf(() => updateInstallmentPlanAction(formData(fields())));
    expect(url).toContain('/app/tarjetas?error=');
    expect(decodeURIComponent(url)).toContain('con intereses todavía no se pueden editar');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('un plan que no existe, no es tuyo o ya no está activo no se edita', async () => {
    fetchPlanMock.mockResolvedValue(null);
    const sinPlan = await redirectOf(() => updateInstallmentPlanAction(formData(fields())));
    expect(sinPlan).toContain('/app/tarjetas?error=');

    fetchPlanMock.mockResolvedValue({ ...activePlan, status: 'cancelled' });
    const cancelado = await redirectOf(() => updateInstallmentPlanAction(formData(fields())));
    expect(cancelado).toContain('/app/tarjetas?error=');
    expect(decodeURIComponent(cancelado)).toContain('ya no está activo');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('rechaza un número de cuotas fuera de rango y vuelve a la pantalla de edición', async () => {
    const url = await redirectOf(() =>
      updateInstallmentPlanAction(formData(fields({ installments_count: '1' }))),
    );
    expect(url).toContain(`/app/tarjetas/planes/${PLAN_ID}/editar?error=`);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('rechaza un primer corte anterior a la compra', async () => {
    const url = await redirectOf(() =>
      updateInstallmentPlanAction(formData(fields({ first_billing_date: '2026-12-01' }))),
    );
    expect(decodeURIComponent(url)).toContain('no puede ser anterior a la compra');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('rechaza un monto que no alcanza para tantas cuotas', async () => {
    fetchPlanMock.mockResolvedValue({ ...activePlan, total_amount: 0.1 });
    const url = await redirectOf(() => updateInstallmentPlanAction(formData(fields())));
    expect(decodeURIComponent(url)).toContain('muy pequeño');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('si ya no se conoce la fecha de la compra, no inventa un límite', async () => {
    purchaseDate = null;
    const url = await redirectOf(() =>
      updateInstallmentPlanAction(formData(fields({ first_billing_date: '2026-11-01' }))),
    );
    expect(url).toBe('/app/tarjetas');
    expect(updateMock).toHaveBeenCalled();
  });

  it('muestra el error de la base y vuelve a la pantalla de edición', async () => {
    updateResult = { data: null, error: { message: 'falló el guardado' } };
    const url = await redirectOf(() => updateInstallmentPlanAction(formData(fields())));
    expect(url).toBe(
      `/app/tarjetas/planes/${PLAN_ID}/editar?error=${encodeURIComponent('falló el guardado')}`,
    );
  });

  it('si entre tanto el plan se canceló (ninguna fila cambió), avisa y no dice que se guardó', async () => {
    updateResult = { data: [], error: null };
    const url = await redirectOf(() => updateInstallmentPlanAction(formData(fields())));
    expect(url).toContain('/app/tarjetas?error=');
    expect(decodeURIComponent(url)).toContain('ya no está activo');
  });

  it('sin un id de plan no toca la base', async () => {
    await updateInstallmentPlanAction(formData({ installments_count: '6' }));
    expect(fetchPlanMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });
});
