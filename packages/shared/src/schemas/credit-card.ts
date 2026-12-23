import { z } from 'zod';
import { currencyCodeSchema, moneyAmountSchema, uuidSchema } from './common';

/**
 * Tipos de tarjeta. «credit»: tiene límite, día de corte y de pago, y su saldo es la
 * deuda con el banco. «debit»: no tiene nada de eso, se asocia a una cuenta bancaria y
 * el dinero sale de esa cuenta (el saldo que se ve es el de la cuenta).
 */
export const CARD_TYPES = ['credit', 'debit'] as const;
export const cardTypeSchema = z.enum(CARD_TYPES);
export type CardType = z.infer<typeof cardTypeSchema>;

export const CARD_TYPE_LABELS: Record<CardType, string> = {
  credit: 'Crédito',
  debit: 'Débito',
};

// El banco se elige del catálogo del usuario; el nombre en texto lo completa la acción desde el elemento elegido.
const bankId = z.string().uuid('Selecciona un banco');
const cardName = z.string().min(1, 'Ingresa un nombre').max(100);
const cardBrand = z.string().max(50).optional();
const cardMask = z
  .string()
  .regex(/^\d{0,4}$/, 'Solo los últimos 4 dígitos')
  .optional();

const creditLimit = moneyAmountSchema.refine((v) => v > 0, {
  message: 'El límite debe ser mayor a 0',
});
const dayOfMonth = z.number().int().min(1).max(31);

/** Campos que solo existen en una tarjeta de crédito. */
const creditOnly = {
  credit_limit: creditLimit,
  cut_day: dayOfMonth,
  payment_due_day: dayOfMonth,
  // Capturado como porcentaje (ej. 36) y convertido a decimal (0.36) al guardar.
  interest_rate_annual_pct: z.number().min(0).max(200),
  min_payment_pct: z.number().min(0).max(100).default(5),
  /**
   * Deuda que la tarjeta ya tenía antes de registrarla en la app (opcional). Es lo único
   * que se escribe del saldo: el saldo actual = esta deuda + los cargos y pagos registrados.
   */
  opening_balance: moneyAmountSchema.default(0),
};

/**
 * Alta de tarjeta. La moneda de una tarjeta de débito es la de su cuenta, por eso no se
 * pide aquí: la resuelve la acción al leer la cuenta.
 */
export const creditCardCreateSchema = z.discriminatedUnion('card_type', [
  z.object({
    card_type: z.literal('credit'),
    bank_id: bankId,
    card_name: cardName,
    card_brand: cardBrand,
    card_number_mask: cardMask,
    currency: currencyCodeSchema,
    ...creditOnly,
  }),
  z.object({
    card_type: z.literal('debit'),
    bank_id: bankId,
    card_name: cardName,
    card_brand: cardBrand,
    card_number_mask: cardMask,
    debit_account_id: uuidSchema.describe('Cuenta de la que sale el dinero'),
  }),
]);

export type CreditCardCreateInput = z.infer<typeof creditCardCreateSchema>;

/**
 * Edición. El tipo, la moneda y la cuenta de una tarjeta de débito no se cambian: los
 * movimientos ya registrados dependen de ellos. El saldo de crédito se calcula solo; lo único
 * corregible es la deuda inicial.
 */
export const creditCardUpdateSchema = z.discriminatedUnion('card_type', [
  z.object({
    card_type: z.literal('credit'),
    bank_id: bankId,
    card_name: cardName,
    card_brand: cardBrand,
    card_number_mask: cardMask,
    ...creditOnly,
  }),
  z.object({
    card_type: z.literal('debit'),
    bank_id: bankId,
    card_name: cardName,
    card_brand: cardBrand,
    card_number_mask: cardMask,
  }),
]);

export type CreditCardUpdateInput = z.infer<typeof creditCardUpdateSchema>;
