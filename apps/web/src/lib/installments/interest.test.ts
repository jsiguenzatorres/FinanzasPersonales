import { describe, expect, it, vi } from 'vitest';
import { interestToPost, planHasInterest, postDueInterest, postInterestForPlans } from './interest';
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
