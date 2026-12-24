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

// El candado de los planes con intereses se prueba aparte (interest.test.ts); aquí solo importa qué hace la acción con él.
const lockMock = vi.fn();
const postMock = vi.fn();
vi.mock('./interest', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  interestEditLock: (...args: unknown[]) => lockMock(...args),
  postInterestForPlans: (...args: unknown[]) => postMock(...args),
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
  lockMock.mockResolvedValue({ locked: false, posted: 0 });
  postMock.mockResolvedValue(new Set<string>());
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

  describe('un plan con intereses', () => {
    const conInteres = { ...activePlan, interest_rate_annual: 24 };

    it('registra primero el interés de las cuotas ya facturadas y después cancela', async () => {
      fetchPlanMock.mockResolvedValue(conInteres);
      const url = await redirectOf(() =>
        cancelInstallmentPlanAction(formData({ plan_id: PLAN_ID })),
      );
      expect(url).toBe('/app/tarjetas');
      expect(postMock).toHaveBeenCalledWith(mockSupabase, [conInteres], TODAY);
      expect(updateMock).toHaveBeenCalledWith('cc_installment_plans', { status: 'cancelled' });
      expect(postMock.mock.invocationCallOrder[0]!).toBeLessThan(
        updateMock.mock.invocationCallOrder[0]!,
      );
    });

    it('si no se pudo registrar el interés, no cancela (se perdería ese dinero)', async () => {
      fetchPlanMock.mockResolvedValue(conInteres);
      postMock.mockResolvedValue(new Set([PLAN_ID]));
      const url = await redirectOf(() =>
        cancelInstallmentPlanAction(formData({ plan_id: PLAN_ID })),
      );
      expect(url).toContain('/app/tarjetas?error=');
      expect(decodeURIComponent(url)).toContain('las cuotas no se cancelaron');
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('un plan sin intereses se cancela como siempre, sin registrar nada', async () => {
      await redirectOf(() => cancelInstallmentPlanAction(formData({ plan_id: PLAN_ID })));
      expect(postMock).not.toHaveBeenCalled();
      expect(updateMock).toHaveBeenCalledWith('cc_installment_plans', { status: 'cancelled' });
    });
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

  describe('un plan con intereses', () => {
    const conInteres = { ...activePlan, interest_rate_annual: 24 };

    it('con intereses ya registrados no se edita: avisa y no toca la base', async () => {
      fetchPlanMock.mockResolvedValue(conInteres);
      lockMock.mockResolvedValue({ locked: true, posted: 2 });
      const url = await redirectOf(() =>
        updateInstallmentPlanAction(formData(fields({ interest_rate_annual: '24' }))),
      );
      expect(url).toContain('/app/tarjetas?error=');
      expect(decodeURIComponent(url)).toContain('Ya se registraron intereses');
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('el candado se consulta con el plan y la fecha de hoy (así pone al día los cortes ya pasados)', async () => {
      fetchPlanMock.mockResolvedValue(conInteres);
      await redirectOf(() =>
        updateInstallmentPlanAction(formData(fields({ interest_rate_annual: '24' }))),
      );
      expect(lockMock).toHaveBeenCalledWith(mockSupabase, conInteres, TODAY);
    });

    it('sin intereses registrados se edita: recalcula la cuota con la tasa y la guarda', async () => {
      fetchPlanMock.mockResolvedValue(conInteres);
      const url = await redirectOf(() =>
        updateInstallmentPlanAction(
          formData(fields({ installments_count: '3', interest_rate_annual: '24' })),
        ),
      );
      expect(url).toBe('/app/tarjetas');
      // $90 al 24 % anual (2 % al mes) en 3 cuotas niveladas: $31.21 cada una.
      expect(updateMock).toHaveBeenCalledWith('cc_installment_plans', {
        installments_count: 3,
        installment_amount: 31.21,
        first_billing_date: '2027-02-15',
        interest_rate_annual: 24,
        status: 'active',
      });
    });

    it('no lo deja bloqueado si no se pudo comprobar: lo dice distinto a «ya hay intereses»', async () => {
      fetchPlanMock.mockResolvedValue(conInteres);
      lockMock.mockResolvedValue({ locked: true, posted: 0 });
      const url = await redirectOf(() =>
        updateInstallmentPlanAction(formData(fields({ interest_rate_annual: '24' }))),
      );
      expect(decodeURIComponent(url)).toContain('No pudimos comprobar');
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('nunca se guarda como completado al editar: queda activo y se completa al leer, con su interés registrado', async () => {
      // La compra fue en 2026-01 y con el primer corte en 2026-02 las 3 cuotas ya están facturadas a hoy (2027-01-20).
      purchaseDate = '2026-01-01';
      fetchPlanMock.mockResolvedValue(conInteres);
      await redirectOf(() =>
        updateInstallmentPlanAction(
          formData(
            fields({
              installments_count: '3',
              first_billing_date: '2026-02-15',
              interest_rate_annual: '24',
            }),
          ),
        ),
      );
      expect(updateMock).toHaveBeenCalledWith(
        'cc_installment_plans',
        expect.objectContaining({ first_billing_date: '2026-02-15', status: 'active' }),
      );
    });

    it('permite corregir la tasa', async () => {
      fetchPlanMock.mockResolvedValue(conInteres);
      await redirectOf(() =>
        updateInstallmentPlanAction(
          formData(fields({ installments_count: '3', interest_rate_annual: '36' })),
        ),
      );
      const payload = updateMock.mock.calls[0]![1] as Record<string, unknown>;
      expect(payload.interest_rate_annual).toBe(36);
      expect(payload.installment_amount).toBeGreaterThan(31.21);
    });

    it('exige la tasa, mayor a 0: un plan con intereses no se vuelve «sin intereses» al editarlo', async () => {
      fetchPlanMock.mockResolvedValue(conInteres);
      for (const rate of ['', '0', '-5', 'abc', '150']) {
        updateMock.mockClear();
        const url = await redirectOf(() =>
          updateInstallmentPlanAction(formData(fields({ interest_rate_annual: rate }))),
        );
        expect(url).toContain(`/app/tarjetas/planes/${PLAN_ID}/editar?error=`);
        expect(updateMock).not.toHaveBeenCalled();
      }
    });
  });

  it('un plan sin intereses ignora una tasa que llegue en el formulario', async () => {
    await redirectOf(() =>
      updateInstallmentPlanAction(formData(fields({ interest_rate_annual: '24' }))),
    );
    const payload = updateMock.mock.calls[0]![1] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('interest_rate_annual');
    expect(lockMock).not.toHaveBeenCalled();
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
