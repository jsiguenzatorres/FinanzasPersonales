import { describe, expect, it } from 'vitest';
import {
  CONTACT_KINDS,
  CONTACT_KIND_LABELS,
  contactCreateSchema,
  contactNeedsRelationship,
  contactUpdateSchema,
} from './contact';

const REL = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';

describe('contactNeedsRelationship', () => {
  it('solo una persona que me debe (o ambos) lleva parentesco obligatorio', () => {
    expect(contactNeedsRelationship('debtor', 'person')).toBe(true);
    expect(contactNeedsRelationship('both', 'person')).toBe(true);
    expect(contactNeedsRelationship('creditor', 'person')).toBe(false);
    expect(contactNeedsRelationship('debtor', 'institution')).toBe(false);
    expect(contactNeedsRelationship('both', 'institution')).toBe(false);
  });
});

describe('contactCreateSchema', () => {
  const base = { kind: 'debtor', entity_type: 'person', full_name: ' Persona Ejemplo ' } as const;

  it('un deudor persona exige parentesco', () => {
    const r = contactCreateSchema.safeParse(base);
    expect(r.success).toBe(false);
    expect(!r.success && r.error.issues[0]?.path).toEqual(['relationship_id']);
  });

  it('con parentesco es válido y recorta el nombre', () => {
    const r = contactCreateSchema.safeParse({ ...base, relationship_id: REL });
    expect(r.success && r.data.full_name).toBe('Persona Ejemplo');
    expect(r.success && r.data.is_favorite).toBe(false);
  });

  it('un acreedor o una institución pueden no tener parentesco', () => {
    expect(
      contactCreateSchema.safeParse({
        kind: 'creditor',
        entity_type: 'person',
        full_name: 'Prestamista Ejemplo',
      }).success,
    ).toBe(true);
    expect(
      contactCreateSchema.safeParse({
        kind: 'creditor',
        entity_type: 'institution',
        full_name: 'Cooperativa Ejemplo',
      }).success,
    ).toBe(true);
  });

  it('deja el correo en minúsculas y rechaza uno mal escrito', () => {
    const ok = contactCreateSchema.safeParse({
      ...base,
      relationship_id: REL,
      email: ' Persona@Ejemplo.COM ',
    });
    expect(ok.success && ok.data.email).toBe('persona@ejemplo.com');
    expect(
      contactCreateSchema.safeParse({ ...base, relationship_id: REL, email: 'no-es-correo' })
        .success,
    ).toBe(false);
  });

  it('pide nombre y respeta los largos de la base', () => {
    expect(
      contactCreateSchema.safeParse({ ...base, full_name: '   ', relationship_id: REL }).success,
    ).toBe(false);
    expect(
      contactCreateSchema.safeParse({ ...base, full_name: 'a'.repeat(121), relationship_id: REL })
        .success,
    ).toBe(false);
    expect(
      contactCreateSchema.safeParse({ ...base, relationship_id: REL, alias: 'a'.repeat(61) })
        .success,
    ).toBe(false);
    expect(
      contactCreateSchema.safeParse({ ...base, relationship_id: REL, phone: '1'.repeat(31) })
        .success,
    ).toBe(false);
    expect(
      contactCreateSchema.safeParse({ ...base, relationship_id: REL, address: 'a'.repeat(201) })
        .success,
    ).toBe(false);
    expect(
      contactCreateSchema.safeParse({ ...base, relationship_id: REL, notes: 'a'.repeat(501) })
        .success,
    ).toBe(false);
  });

  it('no acepta un tipo de contacto que no existe', () => {
    expect(
      contactCreateSchema.safeParse({ ...base, relationship_id: REL, kind: 'otro' }).success,
    ).toBe(false);
  });
});

describe('contactUpdateSchema', () => {
  it('pide el id y aplica la misma regla del parentesco', () => {
    const base = { kind: 'both', entity_type: 'person', full_name: 'Persona Ejemplo' } as const;
    expect(contactUpdateSchema.safeParse({ ...base, relationship_id: REL }).success).toBe(false);
    expect(contactUpdateSchema.safeParse({ ...base, id: ID }).success).toBe(false);
    expect(contactUpdateSchema.safeParse({ ...base, id: ID, relationship_id: REL }).success).toBe(
      true,
    );
  });
});

describe('etiquetas', () => {
  it('cada tipo de contacto tiene su nombre', () => {
    expect(Object.keys(CONTACT_KIND_LABELS).sort()).toEqual([...CONTACT_KINDS].sort());
  });
});
