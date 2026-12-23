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
const chain: {
  eq: (column: string, value: unknown) => typeof chain;
  then: (resolve: (v: unknown) => unknown) => Promise<unknown>;
} = {
  eq: (column, value) => {
    eqCalls.push([column, value]);
    return chain;
  },
  then: (resolve) => Promise.resolve({ error: null }).then(resolve),
};
const mockSupabase = {
  from: vi.fn((table: string) => ({
    update: (payload: unknown) => {
      updateMock(table, payload);
      return chain;
    },
  })),
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { cancelInstallmentPlanAction } = await import('./actions');

const PLAN_ID = '11111111-1111-4111-8111-111111111111';

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  eqCalls.length = 0;
});

describe('cancelInstallmentPlanAction', () => {
  it('marca el plan como cancelado, solo si estaba activo, y vuelve a Tarjetas', async () => {
    let url = '';
    try {
      await cancelInstallmentPlanAction(formData({ plan_id: PLAN_ID }));
    } catch (err) {
      if (err instanceof RedirectSignal) url = err.url;
      else throw err;
    }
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
