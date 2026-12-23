import { z } from 'zod';

export const currencyCodeSchema = z
  .string()
  .length(3)
  .regex(/^[A-Z]{3}$/, 'Debe ser código ISO 4217 en mayúsculas');

export const moneyAmountSchema = z
  .number()
  .nonnegative('El monto no puede ser negativo')
  .multipleOf(0.01, 'Máximo 2 decimales');

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato esperado: YYYY-MM-DD');

export const uuidSchema = z.string().uuid();

/**
 * Correo de una persona ajena a la cuenta (deudor, invitado): se recorta y pasa a
 * minúsculas ANTES de validar. Supabase Auth guarda los correos en minúsculas y el
 * portal del deudor compara por igualdad exacta, así que "Maria@Gmail.com " debe
 * guardarse como "maria@gmail.com". La base lo refuerza con un trigger.
 */
export const normalizedEmailSchema = z.string().trim().toLowerCase().email('Correo inválido');

export const moneyClassSchema = z.enum(['need', 'want', 'savings_debt']);
