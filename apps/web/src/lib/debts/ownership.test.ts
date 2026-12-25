import { describe, expect, it, vi } from 'vitest';
import type { CalendarEvent } from '@/lib/calendar/aggregate';
import { scopeEvents } from '@/lib/calendar/aggregate';
import { splitBalance } from '@flowfinance/shared/utils';
import { convertSplit } from './overview';
import {
  buildOwnership,
  loadDebtOwnership,
  splitManualLiability,
  splitsByCurrency,
  type OwnershipLoan,
  type OwnershipRows,
} from './ownership';
import { mergeOrder } from './rules';
import { parseScope, peopleLabel, scopeHref } from './scope';

const TODAY = '2026-12-24';
const loan = (over: Partial<OwnershipLoan> = {}): OwnershipLoan => ({
  id: 'L1',
  person_name: 'Persona A',
  balance: 300,
  original_amount: 300,
  linked_amount: null,
  currency: 'USD',
  transaction_id: null,
  funded_by_debt_id: null,
  ...over,
});
const charge = (id: string, amount: number, date: string, card_id = 'k1') => ({
  id,
  card_id,
  amount,
  transaction_date: date,
  created_at: `${date}T12:00:00Z`,
});
const build = (rows: Partial<OwnershipRows>) =>
  buildOwnership({ loans: [], loanCharges: [], charges: [], plans: [], ...rows }, TODAY);
const debt = { id: 'd1', current_balance: 1000, original_amount: 1000, currency: 'USD' };
const card = { id: 'k1', current_balance: 400, currency: 'USD' };

describe('splitManualLiability', () => {
  const manual = (person_name: string | null, family_amount: number | null = null) =>
    splitManualLiability({ amount: 300, person_name, family_amount });

  it('sin persona es propio; con persona y sin parte, todo es suyo', () => {
    expect(manual(null)).toMatchObject({ own: 300, family: 0, people: [] });
    expect(manual('Persona A')).toMatchObject({ own: 0, family: 300 });
  });

  it('con una parte, el resto es propio', () => {
    expect(manual('Persona A', 120.5)).toMatchObject({ total: 300, own: 179.5, family: 120.5 });
  });

  it('usa la misma clave que los préstamos de esa persona', () => {
    const fromLoan = build({ loans: [loan({ funded_by_debt_id: 'd1' })] }).debt(debt);
    expect(manual(' persona a ').people[0]!.key).toBe(fromLoan.people[0]!.key);
  });
});

describe('buildOwnership', () => {
  it('sin préstamos, todo es propio', () => {
    expect(build({}).debt(debt)).toMatchObject({ own: 1000, family: 0 });
    expect(build({}).card(card)).toMatchObject({ own: 400, family: 0 });
  });

  it('un préstamo hecho con un crédito cuenta en ese crédito y no en la tarjeta', () => {
    const t1 = charge('t1', 300, '2026-12-01');
    const ownership = build({
      loans: [loan({ transaction_id: 't1', funded_by_debt_id: 'd1' })],
      loanCharges: [t1],
      charges: [t1],
    });
    expect(ownership.debt(debt).family).toBe(300);
    expect(ownership.card(card).family).toBe(0);
    expect(ownership.funding('L1')).toEqual({ type: 'debt', id: 'd1' });
  });

  it('una compra compartida con tarjeta cuenta solo la parte vinculada', () => {
    const t1 = charge('t1', 400, '2026-12-01');
    const ownership = build({
      loans: [
        loan({ transaction_id: 't1', linked_amount: 100, balance: 100, original_amount: 100 }),
      ],
      loanCharges: [t1],
      charges: [t1],
    });
    expect(ownership.card(card)).toMatchObject({ own: 300, family: 100 });
    expect(ownership.funding('L1')).toEqual({ type: 'card', id: 'k1' });
  });

  it('en cuotas, separa el plan, el saldo y el próximo pago', () => {
    const t1 = charge('t1', 1200, '2026-12-01');
    const ownership = build({
      loans: [loan({ transaction_id: 't1', balance: 1200, original_amount: 1200 })],
      loanCharges: [t1],
      charges: [t1, charge('t2', 60, '2026-12-10')],
      plans: [
        {
          id: 'plan1',
          card_id: 'k1',
          transaction_id: 't1',
          total_amount: 1200,
          installments_count: 12,
          installment_amount: 100,
          interest_rate_annual: 0,
          first_billing_date: '2026-12-15',
          status: 'active',
        },
      ],
    });
    const withPlan = { ...card, current_balance: 1260 };
    expect(ownership.card(withPlan)).toMatchObject({ own: 60, family: 1200 });
    expect(ownership.cardDue(withPlan, 160, TODAY)).toMatchObject({ own: 60, family: 100 });
    expect(ownership.plan({ transaction_id: 't1' }, 1100)).toMatchObject({ own: 0, family: 1100 });
    expect(ownership.plan({ transaction_id: 'otra' }, 50)).toMatchObject({ own: 50, family: 0 });
  });

  it('un préstamo en otra moneda no se resta de la deuda', () => {
    const ownership = build({ loans: [loan({ funded_by_debt_id: 'd1', currency: 'EUR' })] });
    expect(ownership.debt(debt).family).toBe(0);
  });

  it('un préstamo en efectivo no hace ajena ninguna deuda', () => {
    expect(build({ loans: [loan()] }).funding('L1')).toEqual({ type: 'cash' });
  });
});

describe('loadDebtOwnership', () => {
  it('si no se pueden leer los préstamos lo dice, en vez de dar todo por propio', async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      gt: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({ data: null, error: { message: 'x' } }),
    };
    const ownership = await loadDebtOwnership({ from: () => query } as never, TODAY);
    expect(ownership.complete).toBe(false);
  });
});

describe('scopeEvents', () => {
  const event = (over: Partial<CalendarEvent>): CalendarEvent => ({
    date: '2027-01-05',
    type: 'debt',
    title: 'Pago',
    amount: 100,
    currency: 'USD',
    href: '/',
    ...over,
  });
  const mixed = splitBalance(100, [{ key: 'a', name: 'Persona A', amount: 40 }]);
  const events = [
    event({ type: 'income', amount: 900 }),
    event({ split: mixed }),
    event({ split: splitBalance(100, []) }),
    event({ type: 'family_loan', amount: 40 }),
    event({ amount: null, split: mixed }),
  ];

  it('reparte los pagos compartidos y deja cada cosa en su vista', () => {
    expect(scopeEvents(events, 'all')).toHaveLength(5);
    expect(scopeEvents(events, 'own').map((e) => e.amount)).toEqual([900, 60, 100, null]);
    expect(scopeEvents(events, 'family').map((e) => e.amount)).toEqual([40, 40, null]);
  });
});

describe('utilidades', () => {
  it('no suma monedas distintas', () => {
    const groups = splitsByCurrency([
      { currency: 'USD', split: splitBalance(10, []) },
      { currency: 'EUR', split: splitBalance(5, []) },
      { currency: 'USD', split: splitBalance(7, []) },
    ]);
    expect(groups.map((g) => [g.currency, g.split.total])).toEqual([
      ['EUR', 5],
      ['USD', 17],
    ]);
  });

  it('convierte de moneda sin descuadrar; sin tasa no suma', () => {
    const split = splitBalance(100, [{ key: 'a', name: 'Persona A', amount: 33.33 }]);
    const converted = convertSplit(split, 1.0837);
    expect(Math.round((converted.own + converted.family) * 100)).toBe(10837);
    expect(convertSplit(split, null).total).toBe(0);
  });

  it('confirmar una vista deja las demás deudas después, sin repetir', () => {
    expect(mergeOrder(['b'], ['a', 'b', 'c'])).toEqual(['b', 'a', 'c']);
  });

  it('la vista viaja en la dirección', () => {
    expect(parseScope('propias')).toBe('own');
    expect(parseScope('familiares')).toBe('family');
    expect(parseScope(['propias'])).toBe('all');
    expect(scopeHref('/app/deudas', 'family')).toBe('/app/deudas?de=familiares');
    expect(scopeHref('/app/deudas', 'all')).toBe('/app/deudas');
  });

  it('nombra a las personas sin alargarse', () => {
    const people = (n: number) =>
      splitBalance(
        100,
        ['Persona A', 'Persona B', 'Persona C']
          .slice(0, n)
          .map((name) => ({ key: name, name, amount: 10 })),
      );
    expect([0, 1, 2, 3].map((n) => peopleLabel(people(n)))).toEqual([
      '',
      'Para Persona A',
      'Para Persona A y Persona B',
      'Para Persona A y 2 más',
    ]);
  });
});
