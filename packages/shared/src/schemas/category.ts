import { z } from 'zod';
import { moneyClassSchema, uuidSchema } from './common';

export const CATEGORY_NAME_MAX_LENGTH = 60;

/** Nombre de una categoría de gasto propia (también de un grupo nuevo). */
export const categoryNameSchema = z
  .string()
  .trim()
  .min(1, 'Ingresa un nombre')
  .max(CATEGORY_NAME_MAX_LENGTH, `El nombre no puede pasar de ${CATEGORY_NAME_MAX_LENGTH} caracteres`);

/**
 * Crear una categoría propia. Con `parent_id` es una subcategoría de ese grupo; sin él, es un grupo nuevo
 * (los formularios de gastos solo ofrecen subcategorías, así que un grupo sin subcategorías no se usa todavía).
 * `icon` (un emoji) solo aplica a los grupos.
 */
export const categoryCreateSchema = z.object({
  name: categoryNameSchema,
  parent_id: uuidSchema.optional(),
  money_class: moneyClassSchema,
  icon: z.string().trim().max(16, 'El ícono debe ser un solo emoji').optional(),
});

export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>;

/**
 * Alta rápida desde un formulario de gastos, suscripciones o presupuesto. Igual que `categoryCreateSchema` y, para un grupo
 * nuevo, `with_first_subcategory` crea también una subcategoría con el mismo nombre: así el grupo se puede usar de inmediato
 * (los gastos solo se registran en subcategorías) sin obligar a ir a Configuración.
 */
export const categoryQuickCreateSchema = categoryCreateSchema.extend({
  with_first_subcategory: z.boolean().optional(),
});

export type CategoryQuickCreateInput = z.infer<typeof categoryQuickCreateSchema>;

/** Renombrar o reclasificar una categoría propia (las del sistema no se editan: se ocultan). */
export const categoryUpdateSchema = z.object({
  category_id: uuidSchema,
  name: categoryNameSchema,
  money_class: moneyClassSchema,
});

export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>;

/**
 * Renombrar para el usuario una categoría del sistema (compartida por todos): solo cambia lo que ÉL ve
 * (`user_category_overrides`). Las propias se renombran con `categoryUpdateSchema`.
 */
export const categoryNameOverrideSchema = z.object({
  category_id: uuidSchema,
  name: categoryNameSchema,
});

export type CategoryNameOverrideInput = z.infer<typeof categoryNameOverrideSchema>;

/** Volver al nombre original de una categoría del sistema que el usuario había renombrado. */
export const categoryNameRestoreSchema = z.object({ category_id: uuidSchema });

export const categoryVisibilitySchema = z.object({
  category_id: uuidSchema,
  visible: z.boolean(),
});

export type CategoryVisibilityInput = z.infer<typeof categoryVisibilitySchema>;
