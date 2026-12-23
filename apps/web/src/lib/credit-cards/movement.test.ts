import { describe, it, expect } from 'vitest';
import { cardOptionLabel, expenseMovementForCard } from './movement';

const CUENTA = '11111111-1111-4111-8111-111111111111';

describe('expenseMovementForCard', () => {
  it('crédito: es un cargo de tarjeta y no toca ninguna cuenta', () => {
    expect(expenseMovementForCard({ card_type: 'credit', debit_account_id: null })).toEqual({
      ok: true,
      kind: 'cc_charge',
      account_id: null,
    });
  });

  it('débito: es un gasto normal que sale de la cuenta asociada', () => {
    expect(expenseMovementForCard({ card_type: 'debit', debit_account_id: CUENTA })).toEqual({
      ok: true,
      kind: 'expense',
      account_id: CUENTA,
    });
  });

  it('débito sin cuenta: error claro en vez de dejar que falle la base de datos', () => {
    const r = expenseMovementForCard({ card_type: 'debit', debit_account_id: null });
    expect(r.ok).toBe(false);
  });

  it('tarjeta inexistente o ajena (la base no la devuelve): error', () => {
    expect(expenseMovementForCard(null).ok).toBe(false);
    expect(expenseMovementForCard(undefined).ok).toBe(false);
  });
});

describe('cardOptionLabel', () => {
  it('crédito: banco y nombre, como siempre', () => {
    expect(
      cardOptionLabel({ bank_name: 'Banco Ejemplo', card_name: 'Visa Oro', card_type: 'credit' }),
    ).toBe('Banco Ejemplo Visa Oro');
  });

  it('débito: se distingue en el selector', () => {
    expect(
      cardOptionLabel({ bank_name: 'Banco Ejemplo', card_name: 'Nómina', card_type: 'debit' }),
    ).toBe('Banco Ejemplo Nómina · débito');
  });
});
