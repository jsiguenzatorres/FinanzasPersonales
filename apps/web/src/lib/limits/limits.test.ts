import { describe, expect, it } from 'vitest';
import { limitUsage, type LimitMovement, type SpendingLimit } from './limits';

const limit = (extra: Partial<SpendingLimit> = {}): SpendingLimit => ({
  id: 'l',
  sourceId: 'visa',
  source: 'Tarjeta Ejemplo',
  type: 'card',
  currency: 'USD',
  amount: 100,
  alertPct: 80,
  ...extra,
});
const buy = (id: string, amount: number, extra: Partial<LimitMovement> = {}): LimitMovement => ({
  id,
  kind: 'cc_charge',
  amount,
  currency: 'USD',
  card_id: 'visa',
  account_id: null,
  ...extra,
});

describe('limitUsage', () => {
  it('suma lo de esa fuente, resta reembolsos y separa lo de familiares', () => {
    const [usage] = limitUsage(
      [limit()],
      [
        buy('a', 50),
        buy('b', 30),
        buy('c', 10, { kind: 'refund' }),
        buy('d', 500, { card_id: 'otra' }),
      ],
      [{ transaction_id: 'b', linked_amount: 12.5 }],
    );
    expect(usage).toMatchObject({ spent: 70, family: 12.5, remaining: 30, pct: 70, status: 'ok' });
  });

  it('avisa al acercarse y al pasarse; gastar justo el límite no es pasarse', () => {
    const status = (amount: number) => limitUsage([limit()], [buy('a', amount)], [])[0]!.status;
    expect([79.99, 80, 100, 100.01].map(status)).toEqual(['ok', 'near', 'near', 'over']);
  });

  it('una compra prestada completa no cuenta más que su monto, aunque sea de varias personas', () => {
    const [usage] = limitUsage(
      [limit()],
      [buy('a', 40)],
      [
        { transaction_id: 'a', linked_amount: 30 },
        { transaction_id: 'a', linked_amount: null },
      ],
    );
    expect(usage!.family).toBe(40);
  });

  it('no suma otra moneda y lo dice; la cuenta incluye lo pagado con su débito', () => {
    const [usage] = limitUsage(
      [limit({ type: 'account', sourceId: 'cuenta' })],
      [
        buy('a', 20, { kind: 'expense', account_id: 'cuenta', card_id: 'debito' }),
        buy('b', 9, { account_id: 'cuenta', currency: 'EUR' }),
      ],
      [],
    );
    expect(usage).toMatchObject({ spent: 20, otherCurrency: 1 });
  });
});
