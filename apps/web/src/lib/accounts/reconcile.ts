/** Cuadrar una cuenta: cuánto se aparta el saldo de la app del que dice el banco y qué movimiento lo corrige. */

/** Marca de estos movimientos en `transactions.reference`, para listarlos y poder deshacerlos. */
export const ADJUSTMENT_REFERENCE = 'balance_adjustment';

const MAX = 9_999_999_999;

/** Lo que falta (negativo) o sobra (positivo) en la app respecto al saldo real, en centavos exactos. */
export function balanceDifference(real: number, current: number): number {
  return (Math.round(real * 100) - Math.round(current * 100)) / 100;
}

/** Saldo escrito a mano; puede ser negativo (sobregiro). Null si no es un número con centavos. */
export function parseBalance(raw: unknown): number | null {
  const text = String(raw ?? '').trim();
  if (!/^-?\d+([.,]\d{1,2})?$/.test(text)) return null;
  const value = Number(text.replace(',', '.'));
  return Math.abs(value) <= MAX ? value : null;
}

/**
 * Tipo de movimiento que corrige la diferencia. La base solo guarda montos positivos y el signo sale del tipo: `adjustment`
 * suma y `transfer_out` resta. Ninguno de los dos cuenta como gasto ni ingreso en reportes, presupuesto o límites
 * (`transfer_out` solo cuenta si está vinculado a un préstamo).
 */
export function correctionKind(
  difference: number,
  asExpense: boolean,
): 'adjustment' | 'transfer_out' | 'expense' {
  if (difference > 0) return 'adjustment';
  return asExpense ? 'expense' : 'transfer_out';
}
