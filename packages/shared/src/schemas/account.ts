import { z } from 'zod';
import { currencyCodeSchema, moneyAmountSchema } from './common';

/**
 * Tipos de cuenta expuestos en el flujo de creación MVP.
 * credit_card/investment/virtual tienen sus propios flujos (MOD-15, Fase 2).
 */
export const accountTypeSchema = z.enum(['checking', 'savings', 'cash', 'digital_wallet', 'fx']);

export type AccountType = z.infer<typeof accountTypeSchema>;

export const ACCOUNT_CODE_MAX_LENGTH = 34; // el IBAN, el código más largo en uso, tiene 34

/**
 * Código o número con el que el banco identifica la cuenta (opcional). Sirve para distinguir cuentas del
 * mismo banco sin ensuciar el nombre. Admite letras, números, espacios, puntos y guiones (hay bancos con
 * códigos alfanuméricos). Vacío o solo espacios = sin código. Se guarda en `accounts.account_number_mask`.
 */
export const accountCodeSchema = z
  .string()
  .trim()
  .max(ACCOUNT_CODE_MAX_LENGTH, `El código de la cuenta no puede pasar de ${ACCOUNT_CODE_MAX_LENGTH} caracteres`)
  .refine(
    (value) => value === '' || /^[A-Za-z0-9][A-Za-z0-9 .-]*$/.test(value),
    'El código de la cuenta solo admite letras, números, espacios, puntos y guiones',
  )
  .transform((value) => (value === '' ? undefined : value))
  .optional();

export const accountCreateSchema = z.object({
  name: z.string().min(1, 'Ingresa un nombre').max(100),
  type: accountTypeSchema,
  // Banco del catálogo del usuario (opcional); el nombre en texto lo completa la acción.
  bank_id: z.string().uuid().optional(),
  account_code: accountCodeSchema,
  currency: currencyCodeSchema,
  initial_balance: moneyAmountSchema,
});

export type AccountCreateInput = z.infer<typeof accountCreateSchema>;

/** Moneda e initial_balance no son editables: cambiarlas retroactivamente
 *  desalinearía el balance ya calculado por los triggers de transacciones. */
export const accountUpdateSchema = z.object({
  name: z.string().min(1, 'Ingresa un nombre').max(100),
  type: accountTypeSchema,
  // Banco del catálogo del usuario (opcional); el nombre en texto lo completa la acción.
  bank_id: z.string().uuid().optional(),
  account_code: accountCodeSchema,
});

export type AccountUpdateInput = z.infer<typeof accountUpdateSchema>;
