import { describe, expect, it } from 'vitest';
import { debtCreateSchema, debtQuickCreateSchema } from './debt';
import { familyLoanCreateSchema, familyLoanUpdateSchema } from './family-loan';

const ID = '11111111-1111-4111-8111-111111111111';

const debt = {
  name: 'Préstamo de ejemplo',
  creditor: 'Cooperativa Ejemplo',
  type: 'personal_loan',
  original_amount: 1000,
  current_balance: 800,
  currency: 'USD',
  interest_rate_annual: 12,
  start_date: '2026-01-15',
} as const;

describe('referencia del crédito', () => {
  it('es opcional y se recorta', () => {
    expect(debtCreateSchema.safeParse(debt).success).toBe(true);
    const r = debtCreateSchema.safeParse({ ...debt, credit_reference: '  REF-123  ' });
    expect(r.success && r.data.credit_reference).toBe('REF-123');
  });

  it('no pasa de 60 caracteres, igual que la base', () => {
    expect(debtCreateSchema.safeParse({ ...debt, credit_reference: 'x'.repeat(60) }).success).toBe(
      true,
    );
    expect(debtCreateSchema.safeParse({ ...debt, credit_reference: 'x'.repeat(61) }).success).toBe(
      false,
    );
  });
});

describe('debtQuickCreateSchema', () => {
  const quick = {
    name: 'Crédito para préstamo familiar',
    creditor: 'Cooperativa Ejemplo',
    original_amount: 500,
    currency: 'USD',
    interest_rate_annual: 0,
    start_date: '2026-12-01',
  };

  it('pide solo lo básico', () => {
    expect(debtQuickCreateSchema.safeParse(quick).success).toBe(true);
    expect(debtQuickCreateSchema.safeParse({ ...quick, creditor: '' }).success).toBe(false);
    expect(debtQuickCreateSchema.safeParse({ ...quick, original_amount: 0 }).success).toBe(false);
    expect(debtQuickCreateSchema.safeParse({ ...quick, interest_rate_annual: 101 }).success).toBe(
      false,
    );
  });

  it('no deja pasar campos de más (tipo, saldo, estado)', () => {
    const r = debtQuickCreateSchema.safeParse({
      ...quick,
      type: 'mortgage',
      current_balance: 1,
      status: 'paid',
    });
    expect(r.success && Object.keys(r.data).sort()).toEqual(
      [
        'creditor',
        'currency',
        'interest_rate_annual',
        'name',
        'original_amount',
        'start_date',
      ].sort(),
    );
  });
});

describe('préstamo familiar financiado con un crédito', () => {
  const loan = {
    person_name: 'Persona Ejemplo',
    original_amount: 100,
    currency: 'USD',
    delivery_date: '2026-12-20',
    delivery_method: 'cash',
    origin_account_id: ID,
    reminders_enabled: false,
  } as const;

  it('el crédito es opcional y debe ser un id válido', () => {
    expect(familyLoanCreateSchema.safeParse(loan).success).toBe(true);
    expect(familyLoanCreateSchema.safeParse({ ...loan, funded_by_debt_id: ID }).success).toBe(true);
    expect(
      familyLoanCreateSchema.safeParse({ ...loan, funded_by_debt_id: 'no-es-un-id' }).success,
    ).toBe(false);
  });

  it('también se puede indicar al editar', () => {
    const base = { person_name: 'Persona Ejemplo', reminders_enabled: false };
    expect(familyLoanUpdateSchema.safeParse({ ...base, funded_by_debt_id: ID }).success).toBe(true);
    expect(
      familyLoanUpdateSchema.safeParse({ ...base, funded_by_debt_id: 'no-es-un-id' }).success,
    ).toBe(false);
  });
});
