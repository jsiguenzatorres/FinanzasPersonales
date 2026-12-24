import { z } from 'zod';
import { isoDateSchema } from './common';
import { MAX_INSTALLMENTS, MIN_INSTALLMENTS } from '../utils/installments';

/** Tasa anual máxima que acepta la app para una compra a cuotas (en %): más allá es casi seguro un error de captura. */
export const MAX_INSTALLMENT_RATE = 100;

/**
 * Lo que se pide en un formulario de gasto o de préstamo cuando la compra con tarjeta de crédito se paga en cuotas.
 * El monto de cada cuota no se escribe: sale del total (la última absorbe el redondeo) o, con intereses, de la
 * tasa. `interest_rate_annual` es la tasa anual nominal en %; sin ella (o en 0) las cuotas son sin intereses.
 */
export const installmentPlanInputSchema = z.object({
  installments_count: z
    .number({ invalid_type_error: 'Indica en cuántas cuotas se paga' })
    .int('El número de cuotas debe ser entero')
    .min(MIN_INSTALLMENTS, `Mínimo ${MIN_INSTALLMENTS} cuotas`)
    .max(MAX_INSTALLMENTS, `Máximo ${MAX_INSTALLMENTS} cuotas`),
  first_billing_date: isoDateSchema,
  interest_rate_annual: z
    .number({ invalid_type_error: 'Indica la tasa anual en %' })
    .min(0, 'La tasa no puede ser negativa')
    .max(MAX_INSTALLMENT_RATE, `La tasa anual debe ser de ${MAX_INSTALLMENT_RATE} % como máximo`)
    .optional(),
});

export type InstallmentPlanInput = z.infer<typeof installmentPlanInputSchema>;
