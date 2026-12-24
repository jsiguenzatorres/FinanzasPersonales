import { describe, expect, it, vi } from 'vitest';
import {
  interestEditLock,
  interestToPost,
  planHasInterest,
  postDueInterest,
  postInterestForPlans,
  removeInterestOfPurchase,
} from './interest';
import type { InstallmentPlan } from './queries';

// $1,200 al 24 % en 12 cuotas de $113.47; cortes el 15 de cada mes desde enero de 2027.
const plan = (id = 'p1', over: Partial<InstallmentPlan> = {}): InstallmentPlan =>
  ({
    id,
    user_id: 'u1',
    card_id: 'c1',
    transaction_id: 't1',
    description: 'Refrigeradora Ejemplo',
    total_amount: 1200,
    installments_count: 12,
    installment_amount: 113.47,
    interest_rate_annual: 24,
    first_billing_date: '2027-01-15',
    status: 'active',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...over,
  }) as InstallmentPlan;

describe('planHasInterest', () => {
  it('es verdad solo con una tasa mayor a 0', () => {
    expect(planHasInterest({ interest_rate_annual: 24 })).toBe(true);
    expect(planHasInterest({ interest_rate_annual: 0.01 })).toBe(true);
    expect(planHasInterest({ interest_rate_annual: 0 })).toBe(false);
  });
});

describe('interestToPost', () => {
  it('antes del primer corte no hay nada que registrar', () => {
    expect(interestToPost(plan(), new Set(), '2027-01-14')).toEqual([]);
  });

  it('registra el interés de cada cuota ya facturada, con la fecha de su corte', () => {
    expect(interestToPost(plan(), new Set(), '2027-02-16')).toEqual([
      { number: 1, billing_date: '2027-01-15', amount: 24 },
      { number: 2, billing_date: '2027-02-15', amount: 22.21 },
    ]);
  });

  it('el mismo día del corte la cuota ya cuenta', () => {
    expect(interestToPost(plan(), new Set(), '2027-01-15')).toEqual([
      { number: 1, billing_date: '2027-01-15', amount: 24 },
    ]);
  });

  it('no repite las cuotas ya registradas', () => {
    expect(interestToPost(plan(), new Set([1]), '2027-02-16')).toEqual([
      { number: 2, billing_date: '2027-02-15', amount: 22.21 },
    ]);
    expect(interestToPost(plan(), new Set([1, 2]), '2027-02-16')).toEqual([]);
  });

  it('al terminar el plan, los intereses de todas las cuotas suman el total ($161.67)', () => {
    const items = interestToPost(plan(), new Set(), '2028-01-01');
    expect(items).toHaveLength(12);
    expect(Math.round(items.reduce((sum, i) => sum + i.amount, 0) * 100) / 100).toBe(161.67);
  });

  it('un plan cancelado, completado o sin intereses no registra nada', () => {
    expect(interestToPost(plan('p', { status: 'cancelled' }), new Set(), '2028-01-01')).toEqual([]);
    expect(interestToPost(plan('p', { status: 'completed' }), new Set(), '2028-01-01')).toEqual([]);
    expect(
      interestToPost(
        plan('p', { interest_rate_annual: 0, installment_amount: 100 }),
        new Set(),
        '2028-01-01',
      ),
    ).toEqual([]);
  });

  it('con el corte del 31 usa el último día de los meses cortos, igual que la base', () => {
    const items = interestToPost(
      plan('p', {
        total_amount: 300,
        installments_count: 3,
        installment_amount: 102.0,
        interest_rate_annual: 12,
        first_billing_date: '2027-01-31',
      }),
      new Set(),
      '2027-04-01',
    );
    expect(items.map((i) => i.billing_date)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });
});

/** Un cliente de mentira: lo ya registrado, la respuesta de la función y las llamadas que recibió. */
function fakeClient(
  opts: {
    postings?: Array<{ plan_id: string; installment_number: number }>;
    postingsError?: boolean;
    failRpcFor?: string[];
    plans?: InstallmentPlan[] | null;
    plansThrow?: boolean;
  } = {},
) {
  const rpc = vi.fn(async (_name: string, args: { p_plan_id: string }) => ({
    error: opts.failRpcFor?.includes(args.p_plan_id) ? { message: 'falló' } : null,
  }));
  const postingsIn = vi.fn(async () => ({
    data: opts.postingsError ? null : (opts.postings ?? []),
    error: opts.postingsError ? { message: 'falló' } : null,
  }));
  const from = vi.fn((table: string) => {
    if (table === 'cc_installment_interest_postings') {
      return { select: () => ({ in: postingsIn }) };
    }
    return {
      select: () => ({
        eq: () => ({
          gt: async () => {
            if (opts.plansThrow) throw new Error('sin conexión');
            return { data: opts.plans ?? [] };
          },
        }),
      }),
    };
  });
  return {
    client: { from, rpc } as unknown as Parameters<typeof postDueInterest>[0],
    from,
    rpc,
    postingsIn,
  };
}

describe('postInterestForPlans', () => {
  it('manda a la base solo las cuotas facturadas que todavía no están registradas', async () => {
    const { client, rpc } = fakeClient({ postings: [{ plan_id: 'p1', installment_number: 1 }] });
    const failed = await postInterestForPlans(client, [plan('p1')], '2027-03-16');
    expect(failed.size).toBe(0);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('post_installment_interest', {
      p_plan_id: 'p1',
      p_items: [
        { number: 2, billing_date: '2027-02-15', amount: 22.21 },
        { number: 3, billing_date: '2027-03-15', amount: 20.39 },
      ],
    });
  });

  it('si todo ya está registrado no escribe nada', async () => {
    const { client, rpc } = fakeClient({
      postings: [
        { plan_id: 'p1', installment_number: 1 },
        { plan_id: 'p1', installment_number: 2 },
      ],
    });
    expect((await postInterestForPlans(client, [plan('p1')], '2027-02-20')).size).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('antes del primer corte, o con planes sin intereses, ni siquiera consulta', async () => {
    const { client, from, rpc } = fakeClient();
    await postInterestForPlans(client, [plan('a')], '2027-01-10');
    await postInterestForPlans(client, [plan('b', { interest_rate_annual: 0 })], '2027-06-01');
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('un plan que falla no impide poner al día los demás, y se reporta', async () => {
    const { client, rpc } = fakeClient({ failRpcFor: ['malo'] });
    const failed = await postInterestForPlans(client, [plan('malo'), plan('bueno')], '2027-02-20');
    expect(rpc).toHaveBeenCalledTimes(2);
    expect([...failed]).toEqual(['malo']);
  });

  it('si no se puede leer lo ya registrado, no registra nada (podría duplicar) y reporta todos', async () => {
    const { client, rpc } = fakeClient({ postingsError: true });
    const failed = await postInterestForPlans(client, [plan('a'), plan('b')], '2027-02-20');
    expect(rpc).not.toHaveBeenCalled();
    expect([...failed].sort()).toEqual(['a', 'b']);
  });
});

describe('postDueInterest', () => {
  it('pone al día los planes activos con intereses del usuario', async () => {
    const { client, rpc } = fakeClient({ plans: [plan('p1')] });
    await postDueInterest(client, '2027-01-20');
    expect(rpc).toHaveBeenCalledWith('post_installment_interest', {
      p_plan_id: 'p1',
      p_items: [{ number: 1, billing_date: '2027-01-15', amount: 24 }],
    });
  });

  it('sin planes con intereses no hace nada más', async () => {
    const { client, rpc, postingsIn } = fakeClient({ plans: [] });
    await postDueInterest(client, '2027-01-20');
    expect(postingsIn).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    const sinDatos = fakeClient({ plans: null });
    await postDueInterest(sinDatos.client, '2027-01-20');
    expect(sinDatos.rpc).not.toHaveBeenCalled();
  });

  it('nunca lanza: si algo falla la pantalla sigue (el saldo queda un corte atrás)', async () => {
    const { client } = fakeClient({ plansThrow: true });
    await expect(postDueInterest(client, '2027-01-20')).resolves.toBeUndefined();
  });
});

/** Cliente de mentira para el candado de edición: cuántas cuotas hay registradas antes y después de poner al día. */
function lockClient(
  opts: {
    postedBefore?: number;
    postedAfterRpc?: number;
    countError?: boolean;
    failRpc?: boolean;
    throws?: boolean;
  } = {},
) {
  let posted = opts.postedBefore ?? 0;
  const rpc = vi.fn(async () => {
    if (opts.failRpc) return { error: { message: 'falló' } };
    posted = opts.postedAfterRpc ?? posted;
    return { error: null };
  });
  const from = vi.fn((table: string) => {
    if (opts.throws) throw new Error('sin conexión');
    if (table !== 'cc_installment_interest_postings') throw new Error(`tabla inesperada: ${table}`);
    return {
      select: (_cols: string, options?: { head?: boolean }) =>
        options?.head
          ? {
              eq: async () =>
                opts.countError
                  ? { count: null, error: { message: 'falló' } }
                  : { count: posted, error: null },
            }
          : {
              in: async () => ({
                data: Array.from({ length: posted }, (_, i) => ({
                  plan_id: 'p1',
                  installment_number: i + 1,
                })),
                error: null,
              }),
            },
    };
  });
  return { client: { from, rpc } as unknown as Parameters<typeof interestEditLock>[0], from, rpc };
}

describe('interestEditLock', () => {
  it('un plan sin intereses nunca queda bloqueado y ni siquiera consulta', async () => {
    const { client, from } = lockClient();
    const sinInteres = plan('p1', { interest_rate_annual: 0, installment_amount: 100 });
    expect(await interestEditLock(client, sinInteres, '2027-06-01')).toEqual({
      locked: false,
      posted: 0,
    });
    expect(from).not.toHaveBeenCalled();
  });

  it('antes del primer corte y sin nada registrado, se puede editar', async () => {
    const { client, rpc } = lockClient();
    expect(await interestEditLock(client, plan(), '2027-01-10')).toEqual({
      locked: false,
      posted: 0,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('un corte que ya pasó se registra antes de decidir, y entonces el plan queda bloqueado', async () => {
    const { client, rpc } = lockClient({ postedBefore: 0, postedAfterRpc: 1 });
    expect(await interestEditLock(client, plan(), '2027-01-15')).toEqual({
      locked: true,
      posted: 1,
    });
    expect(rpc).toHaveBeenCalledWith('post_installment_interest', {
      p_plan_id: 'p1',
      p_items: [{ number: 1, billing_date: '2027-01-15', amount: 24 }],
    });
  });

  it('con intereses ya registrados queda bloqueado y dice cuántas cuotas', async () => {
    const { client } = lockClient({ postedBefore: 2 });
    expect(await interestEditLock(client, plan(), '2027-02-20')).toEqual({
      locked: true,
      posted: 2,
    });
  });

  it('un plan completado con sus intereses registrados sigue bloqueado, sin escribir nada', async () => {
    const { client, rpc } = lockClient({ postedBefore: 12 });
    const completado = plan('p1', { status: 'completed' });
    expect(await interestEditLock(client, completado, '2028-02-01')).toEqual({
      locked: true,
      posted: 12,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('ante cualquier duda queda bloqueado: no se pudo registrar, no se pudo leer o se cayó la conexión', async () => {
    expect(
      (await interestEditLock(lockClient({ failRpc: true }).client, plan(), '2027-01-20')).locked,
    ).toBe(true);
    expect(
      (await interestEditLock(lockClient({ countError: true }).client, plan(), '2027-01-10'))
        .locked,
    ).toBe(true);
    expect(
      (await interestEditLock(lockClient({ throws: true }).client, plan(), '2027-01-10')).locked,
    ).toBe(true);
  });
});

/** Cliente de mentira para quitar los intereses de una compra: planes, registros y lo que se borra en `transactions`. */
function removalClient(
  opts: {
    plans?: Array<{ id: string }>;
    postings?: Array<{ transaction_id: string | null }>;
    plansError?: boolean;
    postingsError?: boolean;
    updateError?: boolean;
  } = {},
) {
  const updated: Array<{ payload: unknown; ids: unknown; isArgs: unknown[] }> = [];
  const from = vi.fn((table: string) => {
    if (table === 'cc_installment_plans') {
      return {
        select: () => ({
          eq: async () =>
            opts.plansError
              ? { data: null, error: { message: 'falló' } }
              : { data: opts.plans ?? [], error: null },
        }),
      };
    }
    if (table === 'cc_installment_interest_postings') {
      return {
        select: () => ({
          in: async () =>
            opts.postingsError
              ? { data: null, error: { message: 'falló' } }
              : { data: opts.postings ?? [], error: null },
        }),
      };
    }
    return {
      update: (payload: unknown) => ({
        in: (_column: string, ids: unknown) => ({
          is: async (...isArgs: unknown[]) => {
            updated.push({ payload, ids, isArgs });
            return { error: opts.updateError ? { message: 'falló' } : null };
          },
        }),
      }),
    };
  });
  return {
    client: { from } as unknown as Parameters<typeof removeInterestOfPurchase>[0],
    from,
    updated,
  };
}

describe('removeInterestOfPurchase', () => {
  it('marca como eliminados los movimientos de interés de los planes de la compra', async () => {
    const { client, updated } = removalClient({
      plans: [{ id: 'p1' }],
      postings: [{ transaction_id: 'i1' }, { transaction_id: 'i2' }, { transaction_id: null }],
    });
    expect(await removeInterestOfPurchase(client, 't1')).toBe(true);
    expect(updated).toHaveLength(1);
    expect(updated[0]!.payload).toEqual({ deleted_at: expect.any(String) });
    expect(updated[0]!.ids).toEqual(['i1', 'i2']);
    // Solo los que siguen vigentes: no vuelve a tocar uno que ya se eliminó.
    expect(updated[0]!.isArgs).toEqual(['deleted_at', null]);
  });

  it('una compra sin plan, o sin intereses registrados, no escribe nada', async () => {
    const sinPlan = removalClient({ plans: [] });
    expect(await removeInterestOfPurchase(sinPlan.client, 't1')).toBe(true);
    expect(sinPlan.updated).toHaveLength(0);

    const sinIntereses = removalClient({ plans: [{ id: 'p1' }], postings: [] });
    expect(await removeInterestOfPurchase(sinIntereses.client, 't1')).toBe(true);
    const yaBorrados = removalClient({
      plans: [{ id: 'p1' }],
      postings: [{ transaction_id: null }],
    });
    expect(await removeInterestOfPurchase(yaBorrados.client, 't1')).toBe(true);
    expect(sinIntereses.updated).toHaveLength(0);
    expect(yaBorrados.updated).toHaveLength(0);
  });

  it('si algo falla devuelve false y no lanza', async () => {
    expect(await removeInterestOfPurchase(removalClient({ plansError: true }).client, 't1')).toBe(
      false,
    );
    expect(
      await removeInterestOfPurchase(
        removalClient({ plans: [{ id: 'p1' }], postingsError: true }).client,
        't1',
      ),
    ).toBe(false);
    expect(
      await removeInterestOfPurchase(
        removalClient({
          plans: [{ id: 'p1' }],
          postings: [{ transaction_id: 'i1' }],
          updateError: true,
        }).client,
        't1',
      ),
    ).toBe(false);
    const roto = {
      from: () => {
        throw new Error('sin conexión');
      },
    } as unknown as Parameters<typeof removeInterestOfPurchase>[0];
    expect(await removeInterestOfPurchase(roto, 't1')).toBe(false);
  });
});
