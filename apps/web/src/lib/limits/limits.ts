/** Un límite mensual de gasto en una tarjeta o cuenta, en la moneda de esa fuente. */
export interface SpendingLimit {
  id: string;
  sourceId: string;
  source: string;
  type: 'card' | 'account';
  currency: string;
  amount: number;
  alertPct: number;
}

export interface LimitMovement {
  id: string;
  kind: string;
  amount: number;
  currency: string;
  card_id: string | null;
  account_id: string | null;
}

export interface LimitUsage extends SpendingLimit {
  spent: number;
  /** De lo gastado, lo que fue para familiares o amigos. */
  family: number;
  remaining: number;
  pct: number;
  status: 'ok' | 'near' | 'over';
  /** Movimientos en otra moneda: no se pueden comparar con el límite. */
  otherCurrency: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Cuánto se lleva gastado de cada límite. Cuenta todo lo que salió por esa fuente, también lo comprado para otros, porque
 * el límite es de la tarjeta o cuenta; un reembolso resta. `lent`: cuánto de cada movimiento fue prestado (nulo = todo).
 */
export function limitUsage(
  limits: readonly SpendingLimit[],
  movements: readonly LimitMovement[],
  lent: readonly { transaction_id: string | null; linked_amount: number | null }[],
): LimitUsage[] {
  const lentBy = new Map<string, number>();
  for (const { transaction_id, linked_amount } of lent) {
    if (!transaction_id) continue;
    lentBy.set(transaction_id, (lentBy.get(transaction_id) ?? 0) + (linked_amount ?? Infinity));
  }
  return limits.map((limit) => {
    let spent = 0;
    let family = 0;
    let otherCurrency = 0;
    for (const movement of movements) {
      const source = limit.type === 'card' ? movement.card_id : movement.account_id;
      if (source !== limit.sourceId) continue;
      if (movement.currency !== limit.currency) {
        otherCurrency += 1;
        continue;
      }
      spent += movement.kind === 'refund' ? -movement.amount : movement.amount;
      family += Math.min(movement.amount, lentBy.get(movement.id) ?? 0);
    }
    spent = round(Math.max(0, spent));
    const pct = (spent / limit.amount) * 100;
    return {
      ...limit,
      spent,
      family: round(family),
      remaining: round(limit.amount - spent),
      pct,
      status: spent > limit.amount ? 'over' : pct >= limit.alertPct ? 'near' : 'ok',
      otherCurrency,
    };
  });
}
