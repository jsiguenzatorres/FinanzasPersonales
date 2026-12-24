import { z } from 'zod';
import { currencyCodeSchema, isoDateSchema, moneyAmountSchema, uuidSchema } from './common';

export const tripStatusSchema = z.enum(['planning', 'active', 'completed', 'cancelled']);
export type TripStatus = z.infer<typeof tripStatusSchema>;

/**
 * Las 8 preferencias que existían antes de que fueran un catálogo editable (`trip_preference`) y cómo se llaman hoy
 * las sembradas con el mismo código. Los itinerarios guardados antes del cambio traen estos códigos en lugar de los
 * nombres: sirve para reconocerlos al volver a mostrar la pantalla y al armar el prompt.
 */
export const LEGACY_TRIP_PREFERENCE_LABELS: Record<string, string> = {
  playas: 'Playas',
  naturaleza: 'Naturaleza y aire libre',
  museos_cultura: 'Museos y cultura',
  gastronomia: 'Gastronomía local',
  vida_nocturna: 'Vida nocturna',
  aventura: 'Aventura y deportes',
  compras: 'Compras',
  relajacion: 'Relajación y descanso',
};

export const tripCreateSchema = z
  .object({
    destination: z.string().min(1, 'Ingresa el destino').max(150),
    destination_country: z.string().max(2).optional(),
    start_date: isoDateSchema,
    end_date: isoDateSchema,
    travelers_count: z.number().int().min(1).max(50),
    budget: moneyAmountSchema.refine((v) => v > 0, { message: 'El presupuesto debe ser mayor a 0' }),
    budget_currency: currencyCodeSchema,
    notes: z.string().max(2000).optional(),
    collab_space_id: uuidSchema.optional(),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: 'La fecha de fin no puede ser antes que la de inicio',
    path: ['end_date'],
  });

export type TripCreateInput = z.infer<typeof tripCreateSchema>;

export const tripUpdateSchema = tripCreateSchema.and(
  z.object({ status: tripStatusSchema.optional() }),
);

export type TripUpdateInput = z.infer<typeof tripUpdateSchema>;

export const tripExpenseCategorySchema = z.enum([
  'transport',
  'lodging',
  'food',
  'activities',
  'shopping',
  'fees',
  'insurance',
  'other',
]);

export type TripExpenseCategory = z.infer<typeof tripExpenseCategorySchema>;

export const tripExpenseCreateSchema = z.object({
  trip_id: uuidSchema,
  category: tripExpenseCategorySchema,
  /** Categoría del catálogo del usuario; `category` (valor interno) sale de su comportamiento. */
  category_id: uuidSchema.optional(),
  description: z.string().min(1, 'Ingresa una descripción').max(300),
  amount_local: moneyAmountSchema.refine((v) => v > 0, { message: 'El monto debe ser mayor a 0' }),
  currency_local: currencyCodeSchema,
  expense_date: isoDateSchema,
  notes: z.string().max(2000).optional(),
});

export type TripExpenseCreateInput = z.infer<typeof tripExpenseCreateSchema>;

/** Las preferencias llegan como ids de elementos del catálogo del usuario (`trip_preference`). */
export const generateItineraryInputSchema = z.object({
  trip_id: uuidSchema,
  preference_ids: z
    .array(uuidSchema)
    .min(1, 'Elige al menos una preferencia')
    .max(20, 'Elige 20 preferencias como máximo'),
});

export type GenerateItineraryInput = z.infer<typeof generateItineraryInputSchema>;
