import { z } from 'zod';
import { currencyCodeSchema, moneyAmountSchema, uuidSchema } from './common';

export const assetTypeSchema = z.enum([
  'cash',
  'investment',
  'real_estate',
  'vehicle',
  'collectible',
  'crypto',
  'other',
]);

export const liabilityTypeSchema = z.enum([
  'credit_card',
  'personal_loan',
  'mortgage',
  'auto_loan',
  'student_loan',
  'other',
]);

export const manualAssetCreateSchema = z.object({
  name: z.string().min(1, 'Ingresa un nombre').max(100),
  type: assetTypeSchema,
  /** Tipo del catálogo del usuario; `type` (valor interno) sale de su comportamiento. */
  asset_type_id: uuidSchema.optional(),
  value: moneyAmountSchema.refine((v) => v > 0, { message: 'El valor debe ser mayor a 0' }),
  currency: currencyCodeSchema,
  notes: z.string().max(500).optional(),
});

export type ManualAssetCreateInput = z.infer<typeof manualAssetCreateSchema>;

/** Sirve para crear y para editar: el formulario envía todos los campos en los dos casos. */
export const manualLiabilityCreateSchema = z
  .object({
    name: z.string().min(1, 'Ingresa un nombre').max(100),
    type: liabilityTypeSchema,
    /** Tipo del catálogo del usuario; `type` (valor interno) sale de su comportamiento. */
    liability_type_id: uuidSchema.optional(),
    amount: moneyAmountSchema.refine((v) => v > 0, { message: 'El monto debe ser mayor a 0' }),
    currency: currencyCodeSchema,
    notes: z.string().max(500).optional(),
    /** Familiar o amigo para quien se adquirió; sin él, el pasivo es propio. */
    person_name: z
      .string()
      .trim()
      .min(1, 'Escribe para quién es')
      .max(100, 'El nombre es demasiado largo')
      .optional(),
    /** La parte de esa persona; sin ella, todo el monto. */
    family_amount: moneyAmountSchema
      .refine((v) => v > 0, { message: 'La parte del familiar debe ser mayor a 0' })
      .optional(),
  })
  .refine((v) => v.family_amount === undefined || v.family_amount <= v.amount, {
    message: 'La parte del familiar no puede ser mayor que el monto',
    path: ['family_amount'],
  });

export type ManualLiabilityCreateInput = z.infer<typeof manualLiabilityCreateSchema>;
