import { z } from 'zod';
import { incomeTypeSchema } from './income';
import { deliveryMethodSchema } from './family-loan';
import { goalTypeSchema } from './goal';
import { assetTypeSchema, liabilityTypeSchema } from './net-worth';
import { tripExpenseCategorySchema } from './trip';
import { collabKinds } from './collab';
import { uuidSchema } from './common';

/**
 * Catálogos que el usuario puede editar (tabla `catalog_items`, una copia sembrada por usuario):
 *  · bank: bancos de cuentas y tarjetas.
 *  · income_type: tipos de ingreso. Cada uno se apoya en uno de los 8 valores internos (`behavior`),
 *    para que los reportes sigan cuadrando aunque el usuario cree tipos propios.
 *  · loan_category, loan_delivery_mode: categoría de destino y modalidad de entrega de los préstamos familiares
 *    (la modalidad se apoya en uno de los 7 valores internos).
 *  · relationship: parentesco de los contactos (esposo/a, hermano/a, amigo/a…).
 *  · goal_type, asset_type, liability_type: tipos de meta, de activo manual y de deuda o pasivo manual (las deudas y los
 *    pasivos comparten el mismo). Cada uno se apoya en un valor interno del enum de la base (`behavior`).
 *  · trip_expense_category: categorías de los gastos de un viaje (transporte, hospedaje…), también con valor interno.
 *  · trip_preference: preferencias de viaje (playas, museos y cultura…) con las que MiCartera arma el itinerario. Sin valor
 *    interno: el nombre del elemento es la frase que lee el modelo.
 *  · space_kind: tipo de espacio compartido (pareja, familia…), con valor interno. Es del catálogo del dueño del espacio
 *    y lo leen los miembros de ese espacio.
 */
export const CATALOG_KINDS = [
  'bank',
  'income_type',
  'loan_category',
  'loan_delivery_mode',
  'relationship',
  'goal_type',
  'asset_type',
  'liability_type',
  'trip_expense_category',
  'space_kind',
  'trip_preference',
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

/** Tipos de meta internos y cómo se llaman: sobre cuál se apoya un tipo propio. */
export const GOAL_BEHAVIOR_LABELS: Record<z.infer<typeof goalTypeSchema>, string> = {
  emergency_fund: 'Fondo de emergencia',
  savings: 'Ahorro',
  debt_payoff: 'Pago de deuda',
  purchase: 'Compra grande',
  travel: 'Viaje',
  education: 'Educación',
  retirement: 'Retiro',
  other: 'Otra',
};

/**
 * Tipos de activo internos. «Efectivo» e «inversión» no se ofrecen: nacen de las cuentas y de las inversiones, no de
 * los activos manuales.
 */
export const ASSET_BEHAVIOR_LABELS: Record<
  Exclude<z.infer<typeof assetTypeSchema>, 'cash' | 'investment'>,
  string
> = {
  real_estate: 'Bienes raíces',
  vehicle: 'Vehículo',
  collectible: 'Colección / Joyería',
  crypto: 'Cripto (fuera de cuentas)',
  other: 'Otro',
};

/** Tipos de deuda o pasivo internos. La tarjeta de crédito tiene su propio flujo, así que no se ofrece. */
export const LIABILITY_BEHAVIOR_LABELS: Record<
  Exclude<z.infer<typeof liabilityTypeSchema>, 'credit_card'>,
  string
> = {
  personal_loan: 'Préstamo personal',
  mortgage: 'Hipoteca',
  auto_loan: 'Préstamo de auto',
  student_loan: 'Préstamo estudiantil',
  other: 'Otra',
};

/** Categorías de gasto de viaje internas y cómo se llaman: sobre cuál se apoya una categoría propia. */
export const TRIP_EXPENSE_BEHAVIOR_LABELS: Record<
  z.infer<typeof tripExpenseCategorySchema>,
  string
> = {
  transport: 'Transporte',
  lodging: 'Hospedaje',
  food: 'Comida',
  activities: 'Actividades',
  shopping: 'Compras',
  fees: 'Trámites',
  insurance: 'Seguro',
  other: 'Otro',
};

/** Tipos de espacio compartido internos y cómo se llaman: sobre cuál se apoya un tipo propio. */
export const SPACE_KIND_BEHAVIOR_LABELS: Record<(typeof collabKinds)[number], string> = {
  couple: 'Pareja',
  family: 'Familia',
  roommates: 'Compañeros de cuarto',
  business: 'Negocio',
  other: 'Otro',
};

/**
 * Modalidades de entrega internas y cómo se llaman: sobre cuál se apoya una modalidad propia. De ese valor
 * depende la lógica del préstamo (compra o retiro con tarjeta piden la tarjeta; el retiro avisa de su costo).
 */
export const DELIVERY_BEHAVIOR_LABELS: Record<z.infer<typeof deliveryMethodSchema>, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  debit: 'Débito',
  credit_purchase: 'Compra con tarjeta para el familiar',
  credit_cash_advance: 'Retiro de efectivo con tarjeta',
  bitcoin: 'Bitcoin',
  crypto: 'Otra criptomoneda',
};

/**
 * Alta de un elemento del catálogo. Un tipo de ingreso y una modalidad de entrega necesitan decir en cuál de los
 * valores internos se apoyan; un banco, una categoría de destino y una preferencia de viaje no llevan comportamiento.
 */
export const catalogItemCreateSchema = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('bank'), label: catalogLabelSchema }),
    z.object({ kind: z.literal('loan_category'), label: catalogLabelSchema }),
    z.object({ kind: z.literal('relationship'), label: catalogLabelSchema }),
    z.object({ kind: z.literal('trip_preference'), label: catalogLabelSchema }),
    z.object({
      kind: z.literal('income_type'),
      label: catalogLabelSchema,
      behavior: incomeTypeSchema,
    }),
    z.object({
      kind: z.literal('loan_delivery_mode'),
      label: catalogLabelSchema,
      behavior: deliveryMethodSchema,
    }),
    z.object({ kind: z.literal('goal_type'), label: catalogLabelSchema, behavior: goalTypeSchema }),
    z.object({
      kind: z.literal('asset_type'),
      label: catalogLabelSchema,
      behavior: assetTypeSchema.exclude(['cash', 'investment']),
    }),
    z.object({
      kind: z.literal('trip_expense_category'),
      label: catalogLabelSchema,
      behavior: tripExpenseCategorySchema,
    }),
    z.object({
      kind: z.literal('space_kind'),
      label: catalogLabelSchema,
      behavior: z.enum(collabKinds),
    }),
    z.object({
      kind: z.literal('liability_type'),
      label: catalogLabelSchema,
      behavior: liabilityTypeSchema.exclude(['credit_card']),
    }),
  ])
  .describe(
    'Bancos, tipos de ingreso, de meta, de activo y de deuda, categorías de gasto de viaje, tipos de espacio compartido, preferencias de viaje, categoría y modalidad de entrega de préstamos, y parentescos',
  );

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
  /** Solo en los tipos con valor interno (ingreso, meta, activo, deuda, modalidad de entrega): en cuál se apoya. */
  behavior: string | null;
  archived: boolean;
}
