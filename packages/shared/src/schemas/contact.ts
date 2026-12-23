import { z } from 'zod';
import { normalizedEmailSchema, uuidSchema } from './common';

/**
 * Directorio de contactos: las personas e instituciones que se repiten como deudor (me debe) o acreedor
 * (le debo). Se registran una vez y se eligen en los formularios de préstamos, cartera y deudas.
 *
 * No se guarda documento de identidad: no hace falta para cobrar y es un dato sensible.
 */
export const CONTACT_KINDS = ['debtor', 'creditor', 'both'] as const;
export const contactKindSchema = z.enum(CONTACT_KINDS);
export type ContactKind = z.infer<typeof contactKindSchema>;

export const CONTACT_KIND_LABELS: Record<ContactKind, string> = {
  debtor: 'Me debe',
  creditor: 'Le debo',
  both: 'Ambos',
};

export const CONTACT_ENTITY_TYPES = ['person', 'institution'] as const;
export const contactEntityTypeSchema = z.enum(CONTACT_ENTITY_TYPES);
export type ContactEntityType = z.infer<typeof contactEntityTypeSchema>;

export const CONTACT_ENTITY_LABELS: Record<ContactEntityType, string> = {
  person: 'Persona',
  institution: 'Institución',
};

/** Igual que los CHECK de la tabla `contacts`. */
export const CONTACT_NAME_MAX_LENGTH = 120;

/**
 * Una persona que me debe tiene que tener parentesco (familiar, amigo, vecino…); un acreedor o una institución
 * (un banco, una cooperativa) puede no tenerlo. Es la misma regla que `chk_contact_relationship` en la base.
 */
export function contactNeedsRelationship(
  kind: ContactKind,
  entityType: ContactEntityType,
): boolean {
  return entityType === 'person' && kind !== 'creditor';
}

const contactFieldsSchema = z.object({
  kind: contactKindSchema,
  entity_type: contactEntityTypeSchema,
  full_name: z
    .string()
    .trim()
    .min(1, 'Escribe el nombre completo')
    .max(
      CONTACT_NAME_MAX_LENGTH,
      `El nombre no puede pasar de ${CONTACT_NAME_MAX_LENGTH} caracteres`,
    ),
  alias: z.string().trim().max(60, 'El alias no puede pasar de 60 caracteres').optional(),
  relationship_id: uuidSchema.optional(),
  email: normalizedEmailSchema.max(255).optional().or(z.literal('')),
  phone: z.string().trim().max(30, 'El celular no puede pasar de 30 caracteres').optional(),
  address: z.string().trim().max(200, 'La dirección no puede pasar de 200 caracteres').optional(),
  notes: z.string().trim().max(500, 'Las notas no pueden pasar de 500 caracteres').optional(),
  is_favorite: z.boolean().default(false),
});

type ContactFields = z.infer<typeof contactFieldsSchema>;

function hasRequiredRelationship(data: ContactFields): boolean {
  return !contactNeedsRelationship(data.kind, data.entity_type) || !!data.relationship_id;
}

const RELATIONSHIP_REQUIRED = {
  message: 'Elige el parentesco: es obligatorio para una persona que te debe.',
  path: ['relationship_id'],
};

export const contactCreateSchema = contactFieldsSchema.refine(
  hasRequiredRelationship,
  RELATIONSHIP_REQUIRED,
);
export type ContactCreateInput = z.infer<typeof contactCreateSchema>;

export const contactUpdateSchema = contactFieldsSchema
  .extend({ id: uuidSchema })
  .refine(hasRequiredRelationship, RELATIONSHIP_REQUIRED);
export type ContactUpdateInput = z.infer<typeof contactUpdateSchema>;

/** Un contacto listo para mostrar en un selector. */
export interface ContactOption {
  id: string;
  /** Nombre completo. */
  name: string;
  alias: string | null;
  email: string | null;
  phone: string | null;
  /** Nombre del parentesco (del catálogo), no su id. */
  relationship: string | null;
  kind: ContactKind;
  entityType: ContactEntityType;
  favorite: boolean;
}
