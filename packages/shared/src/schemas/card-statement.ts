import { z } from 'zod';
import { isoDateSchema, moneyAmountSchema, uuidSchema } from './common';

/** Lo que se copia del estado de cuenta del banco. La base repite estas reglas (`save_card_statement`). */
export const cardStatementSchema = z
  .object({
    card_id: uuidSchema,
    cut_date: isoDateSchema,
    due_date: isoDateSchema,
    payment_no_interest: moneyAmountSchema,
    minimum_payment: moneyAmountSchema,
    interest: moneyAmountSchema,
    fees: moneyAmountSchema,
  })
  .refine((s) => s.due_date >= s.cut_date, {
    message: 'La fecha límite de pago no puede ser anterior al corte.',
    path: ['due_date'],
  })
  .refine((s) => s.minimum_payment <= s.payment_no_interest, {
    message: 'El pago mínimo no puede ser mayor que el pago de contado.',
    path: ['minimum_payment'],
  });

export type CardStatementInput = z.infer<typeof cardStatementSchema>;
