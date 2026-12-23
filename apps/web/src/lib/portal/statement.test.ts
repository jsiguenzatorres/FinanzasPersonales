import { describe, it, expect } from 'vitest';
import { EMPTY_PORTAL_STATEMENT, parsePortalStatement } from './statement';

const familyLoan = {
  id: 'fl-1',
  lender_name: 'Juan Pérez',
  original_amount: 100,
  balance: 60.5,
  currency: 'USD',
  delivery_date: '2026-10-01',
  agreed_payment_date: '2026-12-31',
  status: 'active',
  payments: [{ id: 'p-1', amount: 39.5, resulting_balance: 60.5, paid_at: '2026-11-01' }],
};

const portfolioLoan = {
  id: 'lp-1',
  lender_name: 'Juan Pérez',
  principal: 1000,
  currency: 'USD',
  interest_rate_monthly: 2.5,
  interest_type: 'simple',
  term_months: 12,
  start_date: '2026-09-01',
  payment_day: 5,
  monthly_payment: 95.83,
  total_to_collect: 1150,
  balance_pending: 900,
  status: 'active',
  payments: [{ id: 'p-2', amount: 95.83, balance_after: 900, payment_date: '2026-10-05', installment_number: 1 }],
};

describe('parsePortalStatement', () => {
  it('acepta una respuesta completa de la función', () => {
    const result = parsePortalStatement({
      email: 'deudor@test.com',
      family_loans: [familyLoan],
      portfolio_loans: [portfolioLoan],
    });
    expect(result.email).toBe('deudor@test.com');
    expect(result.family_loans).toHaveLength(1);
    expect(result.family_loans[0]!.payments[0]!.amount).toBe(39.5);
    expect(result.portfolio_loans[0]!.payments[0]!.installment_number).toBe(1);
  });

  it('acepta préstamos sin fechas opcionales ni cuota', () => {
    const result = parsePortalStatement({
      email: 'deudor@test.com',
      family_loans: [{ ...familyLoan, agreed_payment_date: null, payments: [] }],
      portfolio_loans: [{ ...portfolioLoan, monthly_payment: null, total_to_collect: null, payments: [] }],
    });
    expect(result.family_loans[0]!.agreed_payment_date).toBeNull();
    expect(result.portfolio_loans[0]!.monthly_payment).toBeNull();
  });

  it('una sesión sin correo confirmado llega como listas vacías', () => {
    const result = parsePortalStatement({ email: null, family_loans: [], portfolio_loans: [] });
    expect(result).toEqual(EMPTY_PORTAL_STATEMENT);
  });

  it.each([null, undefined, 'texto', 42, [], {}, { email: 'a@b.com' }])(
    'una respuesta inesperada (%j) se trata como "sin préstamos", sin lanzar error',
    (raw) => {
      expect(parsePortalStatement(raw)).toEqual(EMPTY_PORTAL_STATEMENT);
    },
  );

  it('una respuesta con un préstamo mal formado se descarta completa en vez de mostrarse a medias', () => {
    const result = parsePortalStatement({
      email: 'deudor@test.com',
      family_loans: [{ ...familyLoan, balance: 'mucho' }],
      portfolio_loans: [],
    });
    expect(result).toEqual(EMPTY_PORTAL_STATEMENT);
  });

  it('no deja pasar campos que la función no debería devolver', () => {
    const result = parsePortalStatement({
      email: 'deudor@test.com',
      family_loans: [{ ...familyLoan, notes: 'nota privada', user_id: 'uuid-del-titular' }],
      portfolio_loans: [],
    });
    expect(result.family_loans[0]).not.toHaveProperty('notes');
    expect(result.family_loans[0]).not.toHaveProperty('user_id');
  });
});
