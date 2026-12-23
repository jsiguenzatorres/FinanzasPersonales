import { z } from 'zod';
import { isoDateSchema } from './common';
import { MAX_INSTALLMENTS, MIN_INSTALLMENTS } from '../utils/installments';

/**
 * Lo que se pide en un formulario de gasto o de préstamo cuando la compra con tarjeta de crédito se paga en cuotas
 * sin intereses. El monto de cada cuota no se escribe: sale del total (la última absorbe el redondeo).
 */
export const installmentPlanInputSchema = z.object({
  installments_count: z
    .number({ invalid_type_error: 'Indica en cuántas cuotas se paga' })
    .int('El número de cuotas debe ser entero')
    .min(MIN_INSTALLMENTS, `Mínimo ${MIN_INSTALLMENTS} cuotas`)
    .max(MAX_INSTALLMENTS, `Máximo ${MAX_INSTALLMENTS} cuotas`),
  first_billing_date: isoDateSchema,
});

export type InstallmentPlanInput = z.infer<typeof installmentPlanInputSchema>;
