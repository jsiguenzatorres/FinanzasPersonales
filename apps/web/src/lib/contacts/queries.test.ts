import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { resolveContact } from './queries';

const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const REL = '33333333-3333-4333-8333-333333333333';

type Row = {
  id: string;
  kind: string;
  entity_type: string;
  full_name: string;
  alias: string | null;
  relationship_id: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  is_favorite: boolean;
  archived_at: string | null;
};

const row = (extra: Partial<Row> = {}): Row => ({
  id: ID,
  kind: 'debtor',
  entity_type: 'person',
  full_name: 'Persona Ejemplo',
  alias: null,
  relationship_id: REL,
  email: 'persona@ejemplo.com',
  phone: '7111-1111',
  address: null,
  notes: null,
  is_favorite: false,
  archived_at: null,
  ...extra,
});

/** Un cliente que contesta lo mismo a `contacts` y devuelve el nombre del parentesco en `catalog_items`. */
function client(contact: Row | null): SupabaseClient<Database> {
  return {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: table === 'contacts' ? contact : { label: 'Hermano/a' },
            error: null,
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient<Database>;
}

describe('resolveContact', () => {
  it('devuelve los datos de un contacto activo que sirve para el rol', async () => {
    expect(await resolveContact(client(row()), ID, 'debtor')).toEqual({
      id: ID,
      name: 'Persona Ejemplo',
      email: 'persona@ejemplo.com',
      phone: '7111-1111',
      relationship: 'Hermano/a',
    });
  });

  it('un contacto «ambos» sirve para los dos roles', async () => {
    const both = client(row({ kind: 'both' }));
    expect(await resolveContact(both, ID, 'debtor')).not.toBeNull();
    expect(await resolveContact(both, ID, 'creditor')).not.toBeNull();
  });

  it('rechaza un contacto que no existe o no es del usuario', async () => {
    expect(await resolveContact(client(null), ID, 'debtor')).toBeNull();
  });

  it('rechaza un contacto archivado', async () => {
    const archived = client(row({ archived_at: '2026-12-01T00:00:00Z' }));
    expect(await resolveContact(archived, ID, 'debtor')).toBeNull();
  });

  it('rechaza un contacto de otro rol', async () => {
    expect(await resolveContact(client(row({ kind: 'creditor' })), ID, 'debtor')).toBeNull();
    expect(await resolveContact(client(row({ kind: 'debtor' })), ID, 'creditor')).toBeNull();
  });

  describe('al editar un registro que ya tenía ese contacto', () => {
    it('lo acepta aunque se haya archivado después', async () => {
      const archived = client(row({ archived_at: '2026-12-01T00:00:00Z' }));
      expect(await resolveContact(archived, ID, 'debtor', ID)).not.toBeNull();
    });

    it('lo acepta aunque haya cambiado de rol después', async () => {
      expect(
        await resolveContact(client(row({ kind: 'creditor' })), ID, 'debtor', ID),
      ).not.toBeNull();
    });

    it('un contacto distinto del que tenía se sigue validando como nuevo', async () => {
      const archived = client(row({ archived_at: '2026-12-01T00:00:00Z' }));
      expect(await resolveContact(archived, ID, 'debtor', OTHER)).toBeNull();
      expect(await resolveContact(archived, ID, 'debtor', null)).toBeNull();
    });

    it('aun con el actual, un contacto que no existe o no es del usuario se rechaza', async () => {
      expect(await resolveContact(client(null), ID, 'debtor', ID)).toBeNull();
    });
  });
});
