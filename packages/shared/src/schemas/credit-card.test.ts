import { describe, it, expect } from 'vitest';
import { creditCardCreateSchema, creditCardUpdateSchema } from './credit-card';

const CUENTA = '11111111-1111-4111-8111-111111111111';
const BANCO = '99999999-9999-4999-8999-999999999999';

const credito = {
  card_type: 'credit' as const,
  bank_id: BANCO,
  card_name: 'Visa Oro',
  currency: 'USD',
  credit_limit: 1500,
  cut_day: 10,
  payment_due_day: 28,
  interest_rate_annual_pct: 36,
};

const debito = {
  card_type: 'debit' as const,
  bank_id: BANCO,
  card_name: 'Débito Nómina',
  debit_account_id: CUENTA,
};

describe('alta de tarjeta de crédito', () => {
  it('acepta los datos mínimos y completa pago mínimo y deuda inicial por defecto', () => {
    const r = creditCardCreateSchema.parse(credito);
    expect(r.card_type).toBe('credit');
    if (r.card_type === 'credit') {
      expect(r.min_payment_pct).toBe(5);
      expect(r.opening_balance).toBe(0);
    }
  });

  it('acepta una deuda inicial (lo que ya debía la tarjeta)', () => {
    const r = creditCardCreateSchema.parse({ ...credito, opening_balance: 360.5 });
    expect(r.card_type === 'credit' && r.opening_balance).toBe(360.5);
  });

  it('exige límite, día de corte y día de pago', () => {
    for (const campo of ['credit_limit', 'cut_day', 'payment_due_day'] as const) {
      const sin = { ...credito } as Record<string, unknown>;
      delete sin[campo];
      expect(creditCardCreateSchema.safeParse(sin).success, campo).toBe(false);
    }
  });

  it('rechaza límite 0, días fuera de 1–31 y deuda inicial negativa', () => {
    expect(creditCardCreateSchema.safeParse({ ...credito, credit_limit: 0 }).success).toBe(false);
    expect(creditCardCreateSchema.safeParse({ ...credito, cut_day: 0 }).success).toBe(false);
    expect(creditCardCreateSchema.safeParse({ ...credito, payment_due_day: 32 }).success).toBe(
      false,
    );
    expect(creditCardCreateSchema.safeParse({ ...credito, opening_balance: -1 }).success).toBe(
      false,
    );
  });
});

describe('alta de tarjeta de débito', () => {
  it('solo necesita la cuenta asociada: sin límite, cortes, tasa ni saldo', () => {
    const r = creditCardCreateSchema.parse(debito);
    expect(r.card_type).toBe('debit');
    expect(r).not.toHaveProperty('credit_limit');
    expect(r).not.toHaveProperty('opening_balance');
  });

  it('exige una cuenta válida', () => {
    const { debit_account_id: _omit, ...sinCuenta } = debito;
    expect(creditCardCreateSchema.safeParse(sinCuenta).success).toBe(false);
    expect(
      creditCardCreateSchema.safeParse({ ...debito, debit_account_id: 'no-es-uuid' }).success,
    ).toBe(false);
  });

  it('descarta los datos de crédito que lleguen por error (no llegan a la base)', () => {
    const r = creditCardCreateSchema.parse({
      ...debito,
      credit_limit: 1000,
      cut_day: 5,
      payment_due_day: 20,
    });
    expect(r).not.toHaveProperty('credit_limit');
    expect(r).not.toHaveProperty('cut_day');
    expect(r).not.toHaveProperty('payment_due_day');
  });
});

describe('tipo de tarjeta', () => {
  it('rechaza un tipo desconocido o ausente', () => {
    expect(creditCardCreateSchema.safeParse({ ...credito, card_type: 'prepago' }).success).toBe(
      false,
    );
    const { card_type: _omit, ...sinTipo } = credito;
    expect(creditCardCreateSchema.safeParse(sinTipo).success).toBe(false);
  });
});

describe('edición de tarjeta', () => {
  it('crédito: permite corregir la deuda inicial y los datos del banco', () => {
    const { currency: _omit, ...sinMoneda } = credito;
    const r = creditCardUpdateSchema.parse({ ...sinMoneda, opening_balance: 120 });
    expect(r.card_type === 'credit' && r.opening_balance).toBe(120);
  });

  it('débito: solo datos de identificación, nada de crédito', () => {
    const { debit_account_id: _omit, ...sinCuenta } = debito;
    const r = creditCardUpdateSchema.parse({ ...sinCuenta, credit_limit: 1000 });
    expect(r.card_type).toBe('debit');
    expect(r).not.toHaveProperty('credit_limit');
    expect(r).not.toHaveProperty('debit_account_id');
  });
});
