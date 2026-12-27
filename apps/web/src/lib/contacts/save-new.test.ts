import { beforeEach, describe, expect, it, vi } from 'vitest';

const REL_OTRO = '11111111-1111-4111-8111-111111111111';
const REL_AMIGO = '22222222-2222-4222-8222-222222222222';
const REL_OCULTO = '33333333-3333-4333-8333-333333333333';
const CONTACT_ID = '44444444-4444-4444-8444-444444444444';
const USER_ID = '55555555-5555-4555-8555-555555555555';

const rows = [
  { id: REL_AMIGO, label: 'Amigo/a', code: 'friend', behavior: null, archived_at: null },
  { id: REL_OTRO, label: 'Otro', code: 'other', behavior: null, archived_at: null },
  {
    id: REL_OCULTO,
    label: 'Vecino/a',
    code: 'neighbor',
    behavior: null,
    archived_at: '2026-01-01',
  },
];
vi.mock('@/lib/catalogs/queries', () => ({
  listCatalogRows: vi.fn(async () => rows),
  resolveCatalogItem: vi.fn(async (_s: unknown, _k: unknown, id: string) =>
    rows.find((r) => r.id === id),
  ),
}));

type Known = { id: string; full_name: string; kind: string; relationship_id: string | null };
let known: Known[] = [];
let insertError: { message: string } | null = null;
const insert = vi.fn();
const update = vi.fn();
const supabase = {
  from: () => ({
    select: () => ({ eq: () => ({ is: () => ({ limit: async () => ({ data: known }) }) }) }),
    insert: (payload: Record<string, unknown>) => {
      insert(payload);
      const data = insertError ? null : { id: CONTACT_ID, ...payload };
      return { select: () => ({ single: async () => ({ data, error: insertError }) }) };
    },
    update: (payload: Record<string, unknown>) => {
      update(payload);
      return { eq: () => ({ eq: async () => ({ error: null }) }) };
    },
  }),
};

const { saveNewContact } = await import('./save-new');

function save(
  fields: Record<string, string>,
  person: Partial<Parameters<typeof saveNewContact>[3]> = {},
) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return saveNewContact(supabase as never, USER_ID, fd, {
    role: 'debtor',
    name: 'Persona Ejemplo',
    ...person,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  known = [];
  insertError = null;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('saveNewContact', () => {
  it('sin la casilla no guarda nada', async () => {
    expect(await save({})).toBeNull();
    expect(insert).not.toHaveBeenCalled();
  });

  it('guarda al deudor con el parentesco elegido', async () => {
    const id = await save(
      { save_contact: 'on', contact_relationship_id: REL_AMIGO },
      { email: 'persona@ejemplo.com', phone: '0000-0000' },
    );
    expect(id).toBe(CONTACT_ID);
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: USER_ID,
        kind: 'debtor',
        entity_type: 'person',
        full_name: 'Persona Ejemplo',
        relationship_id: REL_AMIGO,
        email: 'persona@ejemplo.com',
        phone: '0000-0000',
      }),
    );
  });

  it('acepta el parentesco por su nombre; sin elegir, o si está oculto, queda como «Otro»', async () => {
    await save({ save_contact: 'on' }, { relationship: 'amigo/a' });
    await save({ save_contact: 'on' });
    await save({ save_contact: 'on', contact_relationship_id: REL_OCULTO });
    expect(insert.mock.calls.map(([p]) => p.relationship_id)).toEqual([
      REL_AMIGO,
      REL_OTRO,
      REL_OTRO,
    ]);
  });

  it('un acreedor es institución salvo que se diga que es persona, y no lleva parentesco', async () => {
    await save({ save_contact: 'on' }, { role: 'creditor' });
    await save({ save_contact: 'on', contact_entity_type: 'person' }, { role: 'creditor' });
    expect(insert.mock.calls.map(([p]) => [p.entity_type, p.relationship_id])).toEqual([
      ['institution', null],
      ['person', null],
    ]);
  });

  it('con el correo de un contacto que ya existe usa ese, sin repetirlo', async () => {
    known = [{ id: CONTACT_ID, full_name: 'Persona', kind: 'debtor', relationship_id: REL_AMIGO }];
    expect(await save({ save_contact: 'on' }, { email: 'persona@ejemplo.com' })).toBe(CONTACT_ID);
    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('si estaba solo como acreedor, pasa a servir para los dos', async () => {
    known = [{ id: CONTACT_ID, full_name: 'Persona', kind: 'creditor', relationship_id: null }];
    expect(await save({ save_contact: 'on' }, { email: 'persona@ejemplo.com' })).toBe(CONTACT_ID);
    expect(update).toHaveBeenCalledWith({ kind: 'both', relationship_id: REL_OTRO });
  });

  it('si la base falla devuelve null, para no impedir el registro', async () => {
    insertError = { message: 'sin conexión' };
    expect(await save({ save_contact: 'on' })).toBeNull();
  });
});
