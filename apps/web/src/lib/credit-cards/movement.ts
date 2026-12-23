import { CARD_TYPE_LABELS, type CardType } from '@flowfinance/shared/schemas';

/** Lo mínimo de una tarjeta que hace falta para decidir cómo se registra un gasto. */
export interface CardRef {
  card_type: CardType;
  debit_account_id: string | null;
}

export type CardExpenseMovement =
  | { ok: true; kind: 'cc_charge' | 'expense'; account_id: string | null }
  | { ok: false; error: string };

/**
 * Cómo se guarda un gasto hecho con una tarjeta:
 *  · Crédito → «cc_charge» sin cuenta: suma a la deuda de la tarjeta.
 *  · Débito → «expense» con la cuenta asociada y la tarjeta: el dinero sale de la cuenta
 *    (el saldo de la cuenta baja solo) y la tarjeta no acumula deuda.
 * La base de datos lo exige igual; resolverlo aquí da un error claro en vez de uno técnico.
 */
export function expenseMovementForCard(card: CardRef | null | undefined): CardExpenseMovement {
  if (!card) return { ok: false, error: 'La tarjeta no existe o no es tuya.' };
  if (card.card_type === 'debit') {
    if (!card.debit_account_id) {
      return { ok: false, error: 'Esta tarjeta de débito no tiene una cuenta asociada.' };
    }
    return { ok: true, kind: 'expense', account_id: card.debit_account_id };
  }
  return { ok: true, kind: 'cc_charge', account_id: null };
}

/** Nombre para mostrar en los selectores: la de débito se distingue de la de crédito. */
export function cardOptionLabel(card: {
  bank_name: string;
  card_name: string;
  /** La base lo guarda como texto; cualquier valor distinto de «debit» se trata como crédito. */
  card_type: string;
}): string {
  const base = `${card.bank_name} ${card.card_name}`;
  return card.card_type === 'debit' ? `${base} · ${CARD_TYPE_LABELS.debit.toLowerCase()}` : base;
}
