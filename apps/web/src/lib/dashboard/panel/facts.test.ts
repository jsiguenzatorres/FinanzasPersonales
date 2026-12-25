import { describe, expect, it } from 'vitest';
import {
  buildPanelData,
  factHref,
  merchantKey,
  mergePanelData,
  type IncomeRow,
  type PanelLookups,
  type TransactionRow,
} from './facts';

const lookups: PanelLookups = {
  currency: 'USD',
  categories: [
    { id: 'g1', name: 'Hogar', parent_id: null, money_class: 'need' },
    { id: 'c1', name: 'Supermercado', parent_id: 'g1', money_class: 'need' },
  ],
  incomeTypes: [{ id: 't1', label: 'Salario' }],
  accounts: [{ id: 'a1', name: 'Cuenta Ejemplo' }],
  cards: [{ id: 'k1', card_name: 'Tarjeta Ejemplo' }],
  spaces: [{ id: 's1', name: 'Casa' }],
  loanLinks: [],
  plans: [],
};
const tx = (over: Partial<TransactionRow> = {}): TransactionRow => ({
  id: 'x1',
  kind: 'expense',
  amount: 100,
  currency: 'USD',
  fx_rate: 1,
  transaction_date: '2026-12-10',
  category_id: 'c1',
  account_id: 'a1',
  card_id: null,
  collab_space_id: null,
  merchant_name: 'Tienda Ejemplo',
  description: null,
  money_class_override: null,
  ...over,
});
const income = (over: Partial<IncomeRow> = {}): IncomeRow => ({
  id: 'n1',
  net_amount: 900,
  currency: 'USD',
  fx_rate: 1,
  income_date: '2026-12-15',
  account_id: 'a1',
  income_type_id: 't1',
  source_name: 'Empresa Ejemplo',
  ...over,
});
const build = (
  txs: TransactionRow[],
  incomes: IncomeRow[] = [],
  over: Partial<PanelLookups> = {},
) => buildPanelData(txs, incomes, { ...lookups, ...over });

describe('buildPanelData', () => {
  it('una compra con tarjeta de crédito es gasto, con el nombre de la tarjeta', () => {
    const { facts, labels } = build([tx({ kind: 'cc_charge', account_id: null, card_id: 'k1' })]);
    expect(facts[0]).toMatchObject({
      flow: 'expense',
      amount: 100,
      category: 'c1',
      group: 'g1',
      moneyClass: 'need',
      payment: 'k1',
      space: 'personal',
      label: 'Tienda Ejemplo',
    });
    expect(labels.payment.k1).toBe('Tarjeta Ejemplo');
    expect(labels.group.g1).toBe('Hogar');
  });

  it('dice si la compra es de un solo pago, a tasa cero o con intereses', () => {
    const { facts, labels } = build([tx({ id: '1' }), tx({ id: '2' }), tx({ id: '3' })], [], {
      plans: [
        { transaction_id: '2', installments_count: 12, interest_rate_annual: 0 },
        { transaction_id: '3', installments_count: 6, interest_rate_annual: 24 },
      ],
    });
    expect(facts.map((f) => labels.terms[f.terms])).toEqual([
      'Un solo pago',
      'Cuotas a tasa cero',
      'Cuotas con intereses',
    ]);
    expect(facts.map((f) => f.note)).toEqual([
      undefined,
      '12 cuotas a tasa cero',
      '6 cuotas al 24 % anual',
    ]);
  });

  it('intereses y comisiones van aparte de las categorías; el reembolso resta', () => {
    const { facts, labels } = build([
      tx({ id: '1', kind: 'interest_paid', category_id: null }),
      tx({ id: '2', kind: 'refund', amount: 30 }),
    ]);
    expect(labels.category[facts[0]!.category]).toBe('Intereses y comisiones');
    expect(facts[1]!.amount).toBe(-30);
  });

  it('descuenta lo prestado: todo, o solo la parte vinculada', () => {
    const { facts } = build([tx({ id: 'todo' }), tx({ id: 'parte' }), tx({ id: 'libre' })], [], {
      loanLinks: [
        { id: 'L1', person_name: 'Persona Ejemplo', transaction_id: 'todo', linked_amount: null },
        { id: 'L2', person_name: 'Persona Ejemplo', transaction_id: 'parte', linked_amount: 40 },
      ],
    });
    expect(facts.filter((f) => f.person === 'me').map((f) => [f.id, f.amount])).toEqual([
      ['e:parte', 60],
      ['e:libre', 100],
    ]);
  });

  it('convierte otras monedas con su tasa y cuenta aparte las que no la tienen', () => {
    const data = build(
      [
        tx({ id: '1', currency: 'EUR', fx_rate: 1.1 }),
        tx({ id: '2', currency: 'EUR', fx_rate: null }),
      ],
      [income({ currency: 'EUR', fx_rate: null })],
    );
    expect(data.facts.map((f) => f.amount)).toEqual([110]);
    expect(data.unconverted).toBe(2);
  });

  it('un ingreso usa su tipo como categoría y su origen como comercio', () => {
    const { facts, labels } = build([], [income()]);
    expect(facts[0]).toMatchObject({
      flow: 'income',
      amount: 900,
      category: 't1',
      group: 'income',
    });
    expect(labels.category.t1).toBe('Salario');
    expect(labels.merchant[facts[0]!.merchant]).toBe('Empresa Ejemplo');
  });

  it('toda clave de un movimiento tiene nombre, aunque falten datos', () => {
    const { facts, labels } = build(
      [
        tx({ category_id: null, account_id: null, merchant_name: '  ' }),
        tx({ id: '2', category_id: 'borrada', account_id: 'a9', collab_space_id: 's9' }),
        tx({ id: '3', card_id: 'k9', collab_space_id: 's1', money_class_override: 'want' }),
      ],
      [income({ income_type_id: null, account_id: null, source_name: null })],
    );
    for (const fact of facts) {
      for (const d of [
        'category',
        'group',
        'moneyClass',
        'payment',
        'terms',
        'merchant',
        'space',
      ] as const) {
        expect(labels[d][fact[d]], `${fact.id} ${d}`).toBeTruthy();
      }
    }
  });
});

describe('merchantKey', () => {
  it('ignora mayúsculas, tildes y espacios, y no revela el nombre', () => {
    expect(merchantKey(' Café  Ejemplo ')).toBe(merchantKey('cafe ejemplo'));
    expect(merchantKey('Café Ejemplo')).not.toBe(merchantKey('Café Ejemplo 2'));
    expect(merchantKey('Café Ejemplo')).toMatch(/^m[0-9a-z]+$/);
  });

  it('no choca entre miles de nombres', () => {
    const keys = new Set(Array.from({ length: 20_000 }, (_, i) => merchantKey(`Comercio ${i}`)));
    expect(keys.size).toBe(20_000);
  });
});

describe('mergePanelData', () => {
  it('no repite movimientos y conserva los nombres de ambas cargas', () => {
    const a = build([tx({ id: '1' })]);
    const b = build([tx({ id: '1' }), tx({ id: '2', card_id: 'k1' })]);
    const merged = mergePanelData(a, b);
    expect(merged.facts.map((f) => f.id)).toEqual(['e:1', 'e:2']);
    expect(merged.labels.payment).toEqual({ a1: 'Cuenta Ejemplo', k1: 'Tarjeta Ejemplo' });
  });
});

describe('factHref', () => {
  it('lleva a editar gastos e ingresos; los intereses no se editan', () => {
    const { facts } = build([tx(), tx({ id: 'i', kind: 'interest_paid' })], [income()]);
    expect(facts.map(factHref)).toEqual(['/app/gastos/x1/editar', null, '/app/ingresos/n1/editar']);
  });
});
