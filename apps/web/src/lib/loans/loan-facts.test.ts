import { describe, expect, it } from 'vitest';
import { buildPivot, measureValue } from '@flowfinance/shared/utils';
import { buildLoanFacts, type LoanLookups, type LoanRow } from './loan-facts';

const loan = (over: Partial<LoanRow>): LoanRow => ({
  id: 'l1',
  person_name: 'Ana Ejemplo',
  balance: 60,
  original_amount: 100,
  currency: 'USD',
  status: 'active',
  delivery_date: '2026-12-01',
  category: null,
  category_id: null,
  transaction_id: null,
  funded_by_debt_id: null,
  origin_card_id: null,
  origin_account_id: null,
  ...over,
});

const lookups: LoanLookups = {
  transactions: [
    { id: 't1', card_id: 'k1', account_id: null, category_id: 'c1' },
    { id: 't2', card_id: null, account_id: 'a1', category_id: null },
  ],
  cards: [{ id: 'k1', name: 'Banco Ejemplo Oro' }],
  accounts: [{ id: 'a1', name: 'Cuenta Ejemplo' }],
  debts: [{ id: 'd1', name: 'Consolidación' }],
  loanCategories: new Map([['lc1', 'Salud']]),
  categories: [{ id: 'c1', name: 'Hogar' }],
  plans: [{ transaction_id: 't1', installments_count: 10, interest_rate_annual: 0 }],
};

describe('buildLoanFacts', () => {
  it('la fuente es el crédito indicado, la tarjeta o cuenta de la compra, o el dinero propio', () => {
    const { pending, labels } = buildLoanFacts(
      [
        loan({ id: 'credito', funded_by_debt_id: 'd1', transaction_id: 't1' }),
        loan({ id: 'tarjeta', transaction_id: 't1' }),
        loan({ id: 'cuenta', transaction_id: 't2' }),
        loan({ id: 'anotada', origin_account_id: 'a1' }),
        loan({ id: 'efectivo' }),
      ],
      lookups,
      'USD',
    );
    expect(pending.map((f) => labels.payment[f.payment])).toEqual([
      'Crédito Consolidación',
      'Banco Ejemplo Oro',
      'Cuenta Ejemplo',
      'Cuenta Ejemplo',
      'Tu dinero (sin cuenta)',
    ]);
  });

  it('una compra a tasa cero queda identificada, con su número de cuotas', () => {
    const { pending, labels } = buildLoanFacts([loan({ transaction_id: 't1' })], lookups, 'USD');
    expect(labels.terms[pending[0]!.terms]).toBe('Cuotas a tasa cero');
    expect(pending[0]!.note).toBe('10 cuotas a tasa cero');
  });

  it('la categoría es la del préstamo; si no tiene, la de la compra', () => {
    const { pending, labels } = buildLoanFacts(
      [
        loan({ id: '1', category_id: 'lc1', transaction_id: 't1' }),
        loan({ id: '2', transaction_id: 't1' }),
        loan({ id: '3', category: 'HOGAR' }),
        loan({ id: '4' }),
      ],
      lookups,
      'USD',
    );
    expect(pending.map((f) => labels.category[f.category])).toEqual([
      'Salud',
      'Hogar',
      'Hogar',
      'Sin categoría',
    ]);
  });

  it('por cobrar solo cuenta lo activo; prestado cuenta todo; las monedas no se mezclan', () => {
    const loans = [
      loan({ id: '1' }),
      loan({ id: '2', status: 'paid', balance: 0 }),
      loan({ id: '3', status: 'written_off', balance: 40 }),
      loan({ id: '4', currency: 'EUR' }),
    ];
    const { pending, lent } = buildLoanFacts(loans, lookups, 'USD');
    expect(pending.map((f) => f.amount)).toEqual([60]);
    expect(lent.map((f) => f.amount)).toEqual([100, 100, 100]);
  });

  it('agrupa por fuente y categoría a la vez y el total cuadra al invertirlo', () => {
    const { pending } = buildLoanFacts(
      [
        loan({ id: '1', transaction_id: 't1' }),
        loan({ id: '2', transaction_id: 't1', category_id: 'lc1', balance: 25.5 }),
        loan({ id: '3', category_id: 'lc1', balance: 10.1 }),
      ],
      lookups,
      'USD',
    );
    const base = {
      column: null,
      measure: 'expense',
      grain: 'month',
      range: { from: '2026-01-01', to: '2026-12-31' },
    } as const;
    const bySource = buildPivot(pending, { ...base, rows: ['payment', 'category'] });
    const byCategory = buildPivot(pending, { ...base, rows: ['category', 'payment'] });
    expect(bySource.rows.map((r) => r.children.length)).toEqual([2, 1]);
    expect(measureValue(bySource.total, 'expense')).toBe(95.6);
    expect(measureValue(byCategory.total, 'expense')).toBe(95.6);
  });
});
