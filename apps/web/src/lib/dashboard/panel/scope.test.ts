import { aggregate, measureValue } from '@flowfinance/shared/utils';
import { describe, expect, it } from 'vitest';
import {
  buildPanelData,
  factHref,
  type PanelLookups,
  type RepaymentRow,
  type TransactionRow,
} from './facts';
import { initialState, parseState, scopeFacts, serializeState, withScope } from './state';

const TODAY = '2026-12-24';
const lookups: PanelLookups = {
  currency: 'USD',
  categories: [{ id: 'c1', name: 'Hogar', parent_id: null, money_class: 'need' }],
  incomeTypes: [],
  accounts: [{ id: 'a1', name: 'Cuenta Ejemplo' }],
  cards: [{ id: 'k1', card_name: 'Tarjeta Ejemplo' }],
  spaces: [],
  plans: [],
  loanLinks: [
    { id: 'L1', person_name: 'Persona A', transaction_id: 'cena', linked_amount: 30 },
    { id: 'L2', person_name: 'Persona B', transaction_id: 'cena', linked_amount: 20 },
    { id: 'L3', person_name: 'persona  a', transaction_id: 'avance', linked_amount: null },
  ],
};
const tx = (over: Partial<TransactionRow>): TransactionRow => ({
  id: 'x',
  kind: 'cc_charge',
  amount: 100,
  currency: 'USD',
  fx_rate: 1,
  transaction_date: '2026-12-10',
  category_id: 'c1',
  account_id: null,
  card_id: 'k1',
  collab_space_id: null,
  merchant_name: null,
  description: null,
  money_class_override: null,
  ...over,
});
const repayment: RepaymentRow = {
  id: 'R1',
  loan_id: 'L1',
  amount: 10,
  paid_at: '2026-12-20',
  destination_account_id: 'a1',
  family_loans: { person_name: 'Persona A', currency: 'USD' },
};
const data = buildPanelData(
  [
    tx({ id: 'cena' }),
    tx({ id: 'avance', kind: 'cc_cash_advance', amount: 200, category_id: null }),
    tx({ id: 'traspaso', kind: 'transfer_out', amount: 500, card_id: null, account_id: 'a1' }),
  ],
  [],
  lookups,
  [repayment],
);
const expense = (scope: 'own' | 'family' | 'all') =>
  measureValue(aggregate(scopeFacts(data.facts, scope)), 'expense');

describe('panel: propio y para familiares', () => {
  it('reparte una compra entre varias personas y lo propio, y las vistas suman el total', () => {
    expect(expense('own')).toBe(50);
    expect(expense('family')).toBe(250);
    expect(expense('all')).toBe(300);
  });

  it('un traspaso que no es préstamo no entra al panel', () => {
    expect(data.facts.some((f) => f.id.includes('traspaso'))).toBe(false);
  });

  it('la misma persona escrita distinto es una sola', () => {
    expect(Object.values(data.labels.person)).toEqual(['Propio', 'Persona A', 'Persona B']);
  });

  it('lo prestado sin categoría se reconoce, y lleva a su préstamo', () => {
    const fact = data.facts.find((f) => f.id === 'l:L3')!;
    expect(data.labels.category[fact.category]).toBe('Préstamos a familiares');
    expect(factHref(fact)).toBe('/app/prestamos/L3');
  });

  it('los abonos son ingreso de la persona, no del usuario', () => {
    expect(measureValue(aggregate(scopeFacts(data.facts, 'own')), 'income')).toBe(0);
    expect(measureValue(aggregate(scopeFacts(data.facts, 'family')), 'income')).toBe(10);
    expect(factHref(data.facts.find((f) => f.flow === 'income')!)).toBe('/app/prestamos/L1');
  });
});

describe('estado de la vista', () => {
  it('al pasar a familiares agrupa por persona, y al volver quita todo rastro de personas', () => {
    const family = withScope(initialState(TODAY), 'family');
    expect(family.groupBy).toBe('person');
    const back = withScope(
      { ...family, columnBy: 'category', filters: { person: ['p1'], category: ['c1'] } },
      'own',
    );
    expect(back).toMatchObject({
      groupBy: 'category',
      columnBy: null,
      filters: { category: ['c1'] },
    });
    expect(back.filters.person).toBeUndefined();
  });

  it('va y vuelve por la dirección; lo desconocido queda en propio', () => {
    const state = withScope(initialState(TODAY), 'family');
    expect(parseState(serializeState(state, TODAY), TODAY)).toEqual(state);
    expect(parseState(new URLSearchParams('o=nadie&g=person'), TODAY)).toMatchObject({
      scope: 'own',
      groupBy: 'category',
    });
  });
});
