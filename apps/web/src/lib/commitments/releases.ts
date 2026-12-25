import type { Fact } from '@flowfinance/shared/utils';

export interface Release {
  merchant: string;
  /** Fecha del último pago. */
  date: string;
  /** Lo que se deja de pagar cada mes. */
  amount: number;
}

/** Cuándo termina cada compra o crédito y cuánto se deja de pagar al mes, de la más próxima a la más lejana. */
export function releases(facts: readonly Fact[]): Release[] {
  const months = new Map<string, Map<string, number>>();
  for (const fact of facts) {
    const byDate = months.get(fact.merchant) ?? new Map<string, number>();
    byDate.set(fact.date, (byDate.get(fact.date) ?? 0) + Math.round(fact.amount * 100));
    months.set(fact.merchant, byDate);
  }
  return [...months]
    .map(([merchant, byDate]) => {
      const dates = [...byDate.keys()].sort();
      // La primera es la cuota normal; la última suele ser distinta por el redondeo.
      return { merchant, date: dates[dates.length - 1]!, amount: byDate.get(dates[0]!)! / 100 };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
}
