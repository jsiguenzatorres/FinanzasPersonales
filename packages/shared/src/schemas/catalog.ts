import { z } from 'zod';
import { incomeTypeSchema } from './income';
import { uuidSchema } from './common';

/**
 * Catálogos que el usuario puede editar (tabla `catalog_items`, una copia sembrada por usuario):
 *  · bank: bancos de cuentas y tarjetas.
 *  · income_type: tipos de ingreso. Cada uno se apoya en uno de los 8 valores internos (`behavior`),
 *    para que los reportes sigan cuadrando aunque el usuario cree tipos propios.
 *  · loan_category, loan_delivery_mode, relationship: préstamos familiares y contactos (se activan después).
 */
export const CATALOG_KINDS = [
  'bank',
  'income_type',
  'loan_category',
  'loan_delivery_mode',
  'relationship',
] as const;

export const catalogKindSchema = z.enum(CATALOG_KINDS);
export type CatalogKind = z.infer<typeof catalogKindSchema>;

/** Igual que el CHECK de la base de datos (`chk_catalog_label`). */
export const CATALOG_LABEL_MAX_LENGTH = 60;

export const catalogLabelSchema = z
  .string()
  .trim()
  .min(1, 'Escribe un nombre')
  .max(
    CATALOG_LABEL_MAX_LENGTH,
    `El nombre no puede pasar de ${CATALOG_LABEL_MAX_LENGTH} caracteres`,
  );

/** Tipos de ingreso internos y cómo se llaman: sobre cuál se apoya un tipo propio. */
export const INCOME_BEHAVIOR_LABELS: Record<z.infer<typeof incomeTypeSchema>, string> = {
  salary: 'Ingreso laboral',
  freelance: 'Freelance / Proyectos',
  rental: 'Renta de inmuebles',
  investment_yield: 'Rendimientos / Inversiones',
  loan_payment: 'Abono de préstamo',
  business: 'Negocio propio',
  eventual: 'Eventual',
  other: 'Otro',
};

/**
 * Alta de un elemento del catálogo. Un tipo de ingreso necesita decir en cuál de los valores internos se
 * apoya; un banco no lleva comportamiento.
 */
export const catalogItemCreateSchema = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('bank'), label: catalogLabelSchema }),
    z.object({
      kind: z.literal('income_type'),
      label: catalogLabelSchema,
      behavior: incomeTypeSchema,
    }),
  ])
  .describe('Por ahora solo bancos y tipos de ingreso');

export type CatalogItemCreateInput = z.infer<typeof catalogItemCreateSchema>;

/** Renombrar: el tipo, el código y el comportamiento no cambian (la base lo exige). */
export const catalogItemRenameSchema = z.object({
  id: uuidSchema,
  label: catalogLabelSchema,
});

export type CatalogItemRenameInput = z.infer<typeof catalogItemRenameSchema>;

/** Un elemento listo para mostrar en un selector. */
export interface CatalogOption {
  id: string;
  label: string;
  /** Solo en tipos de ingreso: el valor interno en que se apoya. */
  behavior: string | null;
  archived: boolean;
}
