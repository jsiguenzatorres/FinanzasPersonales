import { describe, expect, it } from 'vitest';
import { aggregate, financedTerms, measureValue, splitBalance } from '@flowfinance/shared/utils';
import {
  buildCommitments,
  shareSplit,
  zeroRateSavings,
  type CommitmentDebt,
  type CommitmentPlan,
} from './facts';
import { releases } from './releases';

const plan = (id: string, extra: Partial<CommitmentPlan> = {}): CommitmentPlan => ({
  id,
  card_id: 'k1',
  transaction_id: `t-${id}`,
  description: `Compra ${id}`,
  total_amount: 1200,
  installments_count: 12,
  installment_amount: 100,
  interest_rate_annual: 0,
  first_billing_date: '2026-11-20',
  status: 'active',
  ...extra,
});
const debt = (id: string, extra: Partial<CommitmentDebt> = {}): CommitmentDebt => ({
  id,
  name: `Crédito ${id}`,
  currency: 'USD',
  current_balance: 300,
  original_amount: 1000,
  interest_rate_annual: 0,
  monthly_payment: 100,
  next_payment_date: '2027-01-08',
  ...extra,
});
const cards = [
  { id: 'k1', name: 'Banco Ejemplo Clásica', currency: 'USD', interest_rate_annual: 24 },
  { id: 'k2', name: 'Banco Demo Oro', currency: 'USD', interest_rate_annual: 0 },
];
const own = (amount: number) => splitBalance(amount, []);
const base = {
  plans: [] as CommitmentPlan[],
  debts: [] as CommitmentDebt[],
  cards,
  planSplit: (_: CommitmentPlan, pending: number) => own(pending),
  debtSplit: (d: CommitmentDebt) => own(d.current_balance),
};
const total = (facts: Parameters<typeof aggregate>[0]) => measureValue(aggregate(facts), 'expense');

describe('buildCommitments', () => {
  it('suma lo que falta facturar y las mensualidades, y reparte lo de cada persona', () => {
    const [group] = buildCommitments(
      {
        ...base,
        plans: [plan('a')],
        debts: [debt('d')],
        planSplit: (_, pending) =>
          splitBalance(pending, [{ key: 'pAna', name: 'Persona Ejemplo', amount: pending / 4 }]),
      },
      '2026-12-24',
    );
    // Van 2 de 12 cuotas facturadas: faltan 1,000, y 300 del crédito.
    expect(total(group!.facts)).toBe(1300);
    expect(total(group!.facts.filter((f) => f.person === 'pAna'))).toBe(250);
    expect(group!.labels.person.pAna).toBe('Persona Ejemplo');
    expect(total(group!.facts.filter((f) => f.date.startsWith('2027-01')))).toBe(200);
    expect(
      releases(group!.facts).map((r) => [group!.labels.merchant[r.merchant], r.date, r.amount]),
    ).toEqual([
      ['Crédito d', '2027-03-08', 100],
      ['Compra a', '2027-10-20', 100],
    ]);
  });

  it('no repite identificadores: la lista de pagos los usa como clave', () => {
    const [group] = buildCommitments(
      { ...base, plans: [plan('a'), plan('b')], debts: [debt('d')] },
      '2026-12-24',
    );
    const ids = group!.facts.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('avisa de los créditos que no se pueden proyectar', () => {
    const [group] = buildCommitments(
      {
        ...base,
        plans: [plan('a')],
        debts: [
          debt('sin', { monthly_payment: null }),
          debt('eterno', { current_balance: 10_000, interest_rate_annual: 24 }),
          debt('pagado', { current_balance: 0 }),
        ],
      },
      '2026-12-24',
    );
    expect(group!.withoutPayment).toEqual(['Crédito sin']);
    expect(group!.endless).toEqual(['Crédito eterno']);
  });

  it('separa los intereses que van dentro de las cuotas', () => {
    const terms = financedTerms(1200, 24, 12);
    const [group] = buildCommitments(
      {
        ...base,
        plans: [
          plan('i', {
            interest_rate_annual: 24,
            installment_amount: terms.installment_amount,
            first_billing_date: '2027-01-20',
          }),
        ],
      },
      '2026-12-24',
    );
    expect(total(group!.interest)).toBe(terms.total_interest);
    expect(total(group!.facts)).toBe(terms.total_payable);
  });
});

describe('zeroRateSavings', () => {
  it('compara con la tasa de la propia tarjeta y no inventa una si no la tiene', () => {
    const { savings, unknown } = zeroRateSavings(
      [
        plan('a'),
        plan('b', { card_id: 'k2' }),
        plan('c', { interest_rate_annual: 18 }),
        plan('d', { status: 'cancelled' }),
      ],
      cards,
      () => [],
    );
    expect(savings.map((s) => [s.id, s.saving])).toEqual([
      ['a', financedTerms(1200, 24, 12).total_interest],
    ]);
    expect(unknown).toBe(1);
  });
});

describe('shareSplit', () => {
  it('reparte por la parte de cada persona sin perder centavos', () => {
    const split = shareSplit(10.01, [
      { key: 'a', name: 'A', share: 0.5 },
      { key: 'b', name: 'B', share: 0.25 },
    ]);
    expect(Math.round((split.own + split.family) * 100)).toBe(1001);
    expect(split.people.map((p) => p.key)).toEqual(['a', 'b']);
  });
});
