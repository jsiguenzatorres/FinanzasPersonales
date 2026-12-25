import type { Direction, TargetType } from './movements';

/** Mismos signos que `transaction_balance_delta` y `cc_balance_delta` en la base. */
const ACCOUNT_IN = new Set(['income', 'transfer_in', 'refund', 'interest_earned', 'adjustment']);
const CARD_IN = new Set(['cc_payment', 'refund']);

/** Si el movimiento metió o sacó dinero de la cuenta, o si bajó o subió la deuda de la tarjeta. */
export function directionOf(kind: string, target: TargetType): Direction {
  return (target === 'account' ? ACCOUNT_IN : CARD_IN).has(kind) ? 'in' : 'out';
}

/** Cuánto movieron estos movimientos el saldo de cada cuenta y la deuda de cada tarjeta de crédito. */
export function balanceChange(
  rows: readonly {
    account_id: string | null;
    card_id: string | null;
    kind: string;
    amount: number;
  }[],
): { accounts: Map<string, number>; cards: Map<string, number> } {
  const accounts = new Map<string, number>();
  const cards = new Map<string, number>();
  const add = (map: Map<string, number>, id: string, value: number) =>
    map.set(id, Math.round(((map.get(id) ?? 0) + value) * 100) / 100);
  for (const { account_id, card_id, kind, amount } of rows) {
    if (kind === 'cc_charge') {
      if (card_id) add(cards, card_id, amount);
    } else if (account_id) {
      add(accounts, account_id, kind === 'income' ? amount : -amount);
    }
  }
  return { accounts, cards };
}
