/**
 * Pago mínimo de una tarjeta de crédito: el porcentaje que fija el banco sobre lo que ya se cobra (lo exigible,
 * no el saldo total), con un piso de $10, y nunca más de lo que se debe. Sin nada exigible no hay mínimo.
 */
export function minimumPayment(due: number, pct: number | null): number {
  if (!(due > 0)) return 0;
  const raw = Math.max(due * ((pct ?? 5) / 100), 10);
  return Math.min(Math.round(raw * 100) / 100, due);
}
