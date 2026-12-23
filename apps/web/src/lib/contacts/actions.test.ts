import { beforeEach, describe, expect, it, vi } from 'vitest';

class RedirectSignal extends Error {
  constructor(public url: string) {
    super(`REDIRECT:${url}`);
  }
}

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new RedirectSignal(url);
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

// El parentesco del catálogo: cada prueba dice cuáles existen.
const resolveItem = vi.fn();
vi.mock('@/lib/catalogs/queries', () => ({
  resolveCatalogItem: (...args: unknown[]) => resolveItem(...args),
  listCatalogRows: vi.fn(),
}));

/**
 * Una consulta de Supabase de mentira: todos los métodos devuelven la misma consulta y, al esperarla o pedir una fila,
 * entrega el resultado. Cada llamada a \`from(tabla)\` toma el siguiente resultado de la cola de esa tabla.
 */
function query(result: unknown) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'is', 'limit', 'insert', 'update']) q[m] = vi.fn(() => q);
  q.maybeSingle = vi.fn(() => Promise.resolve(result));
  q.single = vi.fn(() => Promise.resolve(result));
  q.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return q as Record<string, ReturnType<typeof vi.fn>> & PromiseLike<unknown>;
}

const queues: Record<string, ReturnType<typeof query>[]> = {};
const used: Record<string, ReturnType<typeof query>[]> = {};
function enqueue(table: string, ...results: unknown[]) {
  queues[table] = [...(queues[table] ?? []), ...results.map(query)];
}
const rpc = vi.fn();
const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn((table: string) => {
    const next = queues[table]?.shift();
    if (!next) throw new Error(`Sin resultado preparado para from('${table}')`);
    (used[table] ??= []).push(next);
    return next;
  }),
  rpc,
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const {
  createContactQuickAction,
  createContactAction,
  updateContactAction,
  syncContactEmailAction,
  setContactArchivedAction,
  setContactFavoriteAction,
  createContactsFromExistingAction,
} = await import('./actions');

const USER_ID = '22222222-2222-4222-8222-222222222222';
const CONTACT_ID = '33333333-3333-4333-8333-333333333333';
const REL_ID = '44444444-4444-4444-8444-444444444444';
const OLD_REL_ID = '55555555-5555-4555-8555-555555555555';

const LIST = '/app/configuracion/contactos';
const row = (extra: Record<string, unknown> = {}) => ({
  id: CONTACT_ID,
  kind: 'debtor',
  entity_type: 'person',
  full_name: 'Persona Ejemplo',
  alias: null,
  relationship_id: REL_ID,
  email: 'persona@ejemplo.com',
  phone: null,
  address: null,
  notes: null,
  is_favorite: false,
  archived_at: null,
  ...extra,
});

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

async function redirectOf(fn: () => Promise<void>): Promise<string> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof RedirectSignal) return err.url;
    throw err;
  }
  throw new Error('Se esperaba un redirect y no ocurrió');
}

const decoded = (url: string) => decodeURIComponent(url.replace(/\+/g, ' '));

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of Object.keys(queues)) delete queues[k];
  for (const k of Object.keys(used)) delete used[k];
  mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
  resolveItem.mockResolvedValue({ id: REL_ID, label: 'Hermano/a', behavior: null });
});

describe('alta rápida desde un formulario', () => {
  const quick = {
    kind: 'debtor',
    entity_type: 'person',
    full_name: ' Persona Ejemplo ',
    relationship_id: REL_ID,
  };

  it('guarda el contacto y lo devuelve con el nombre de su parentesco', async () => {
    enqueue('contacts', { data: [] }, { data: row(), error: null });
    const result = await createContactQuickAction({ ...quick, email: 'Persona@Ejemplo.com' });
    expect(result).toEqual({
      ok: true,
      contact: {
        id: CONTACT_ID,
        name: 'Persona Ejemplo',
        alias: null,
        email: 'persona@ejemplo.com',
        phone: null,
        relationship: 'Hermano/a',
        kind: 'debtor',
        entityType: 'person',
        favorite: false,
      },
    });
    expect(resolveItem).toHaveBeenCalledWith(mockSupabase, 'relationship', REL_ID);
    expect(used.contacts?.[1]?.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: USER_ID,
        kind: 'debtor',
        full_name: 'Persona Ejemplo',
        relationship_id: REL_ID,
        email: 'persona@ejemplo.com',
      }),
    );
  });

  it('un deudor persona sin parentesco se rechaza sin tocar la base', async () => {
    const result = await createContactQuickAction({
      kind: 'debtor',
      entity_type: 'person',
      full_name: 'Persona Ejemplo',
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain('parentesco');
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  it('un acreedor institución se guarda sin parentesco', async () => {
    enqueue('contacts', {
      data: row({
        kind: 'creditor',
        entity_type: 'institution',
        full_name: 'Cooperativa Ejemplo',
        relationship_id: null,
        email: null,
      }),
      error: null,
    });
    const result = await createContactQuickAction({
      kind: 'creditor',
      entity_type: 'institution',
      full_name: 'Cooperativa Ejemplo',
    });
    expect(result.ok).toBe(true);
    expect(resolveItem).not.toHaveBeenCalled();
    expect(used.contacts?.[0]?.insert).toHaveBeenCalledWith(
      expect.objectContaining({ relationship_id: null, email: null }),
    );
  });

  it('un parentesco que no existe o está oculto se rechaza', async () => {
    resolveItem.mockResolvedValue(null);
    const result = await createContactQuickAction(quick);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain('parentesco');
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  it('un correo que ya tiene otro contacto activo se rechaza y dice cuál', async () => {
    enqueue('contacts', { data: [{ id: 'otro', full_name: 'Otra Persona' }] });
    const result = await createContactQuickAction({ ...quick, email: 'persona@ejemplo.com' });
    expect(result).toEqual({
      ok: false,
      error: 'Ya tienes un contacto con ese correo: Otra Persona.',
    });
  });

  it('si la base falla, devuelve un aviso sin detalles internos', async () => {
    enqueue('contacts', { data: null, error: { message: 'detalle interno' } });
    const result = await createContactQuickAction({
      kind: 'creditor',
      entity_type: 'institution',
      full_name: 'Cooperativa Ejemplo',
    });
    expect(result).toEqual({ ok: false, error: 'No se pudo guardar. Inténtalo de nuevo.' });
  });
});

describe('Configuración → Contactos', () => {
  it('agregar vuelve a la lista con un aviso', async () => {
    enqueue('contacts', { data: row(), error: null });
    const url = await redirectOf(() =>
      createContactAction(
        formData({
          kind: 'debtor',
          entity_type: 'person',
          full_name: 'Persona Ejemplo',
          relationship_id: REL_ID,
        }),
      ),
    );
    expect(url).toBe(`${LIST}?message=${encodeURIComponent('Se agregó a Persona Ejemplo.')}`);
  });

  it('agregar con datos inválidos vuelve a la lista con el error', async () => {
    const url = await redirectOf(() =>
      createContactAction(formData({ kind: 'debtor', entity_type: 'person', full_name: '' })),
    );
    expect(url).toContain(`${LIST}?error=`);
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  const edicion = (extra: Record<string, string> = {}) =>
    formData({
      id: CONTACT_ID,
      kind: 'debtor',
      entity_type: 'person',
      full_name: 'Persona Ejemplo',
      relationship_id: REL_ID,
      email: 'persona@ejemplo.com',
      ...extra,
    });

  it('guardar sin cambiar el correo no avisa de préstamos', async () => {
    enqueue(
      'contacts',
      { data: { relationship_id: REL_ID, email: 'persona@ejemplo.com' } },
      { data: [] },
      { error: null },
    );
    const url = await redirectOf(() => updateContactAction(edicion()));
    expect(url).toBe(
      `${LIST}/${CONTACT_ID}?message=${encodeURIComponent('Se guardó el contacto.')}`,
    );
    expect(mockSupabase.from).not.toHaveBeenCalledWith('family_loans');
  });

  it('acepta el parentesco que el contacto ya tenía aunque se haya ocultado', async () => {
    enqueue(
      'contacts',
      { data: { relationship_id: OLD_REL_ID, email: 'persona@ejemplo.com' } },
      { data: [] },
      { error: null },
    );
    await redirectOf(() => updateContactAction(edicion({ relationship_id: OLD_REL_ID })));
    expect(resolveItem).toHaveBeenCalledWith(mockSupabase, 'relationship', OLD_REL_ID, OLD_REL_ID);
  });

  it('cambiar el correo NO toca los préstamos y avisa de cuántos quedan con el anterior', async () => {
    enqueue(
      'contacts',
      { data: { relationship_id: REL_ID, email: 'persona@ejemplo.com' } },
      { data: [] },
      { error: null },
    );
    enqueue('family_loans', {
      data: [{ person_email: 'persona@ejemplo.com' }, { person_email: 'nuevo@ejemplo.com' }],
    });
    enqueue('loan_portfolio', { data: [{ borrower_email: null }] });
    const url = await redirectOf(() =>
      updateContactAction(edicion({ email: 'nuevo@ejemplo.com' })),
    );
    expect(decoded(url)).toContain('2 préstamos siguen con el correo anterior');
    // Solo se leyeron los préstamos: ninguna actualización a family_loans ni loan_portfolio.
    expect(used.family_loans?.[0]?.update).not.toHaveBeenCalled();
    expect(used.loan_portfolio?.[0]?.update).not.toHaveBeenCalled();
    expect(used.contacts?.[2]?.update).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'nuevo@ejemplo.com' }),
    );
  });

  it('un contacto que no existe vuelve a la lista', async () => {
    enqueue('contacts', { data: null });
    const url = await redirectOf(() => updateContactAction(edicion()));
    expect(url).toContain(`${LIST}?error=`);
  });

  it('copiar el correo a los préstamos exige confirmar', async () => {
    const url = await redirectOf(() => syncContactEmailAction(formData({ id: CONTACT_ID })));
    expect(url).toContain(`${LIST}/${CONTACT_ID}?error=`);
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  it('confirmado, copia el correo del contacto a sus préstamos vinculados', async () => {
    enqueue('contacts', { data: { email: 'nuevo@ejemplo.com' } });
    enqueue('family_loans', { error: null });
    enqueue('loan_portfolio', { error: null });
    const url = await redirectOf(() =>
      syncContactEmailAction(formData({ id: CONTACT_ID, confirm: 'on' })),
    );
    expect(decoded(url)).toContain('Se actualizó el correo de los préstamos vinculados.');
    expect(used.family_loans?.[0]?.update).toHaveBeenCalledWith({
      person_email: 'nuevo@ejemplo.com',
    });
    expect(used.loan_portfolio?.[0]?.update).toHaveBeenCalledWith({
      borrower_email: 'nuevo@ejemplo.com',
    });
  });

  it('un contacto sin correo no tiene nada que copiar', async () => {
    enqueue('contacts', { data: { email: null } });
    const url = await redirectOf(() =>
      syncContactEmailAction(formData({ id: CONTACT_ID, confirm: 'on' })),
    );
    expect(url).toContain('error=');
    expect(mockSupabase.from).toHaveBeenCalledTimes(1);
  });

  it('ocultar conserva lo que se estaba buscando y avisa', async () => {
    enqueue('contacts', { error: null });
    const url = await redirectOf(() =>
      setContactArchivedAction(formData({ id: CONTACT_ID, archived: 'true', q: 'persona' })),
    );
    expect(url).toBe(
      `${LIST}?q=persona&message=${encodeURIComponent('Se ocultó el contacto.').replace(/%20/g, '+')}`,
    );
    expect(used.contacts?.[0]?.update).toHaveBeenCalledWith({ archived_at: expect.any(String) });
  });

  it('volver a mostrar quita la marca de oculto', async () => {
    enqueue('contacts', { error: null });
    await redirectOf(() =>
      setContactArchivedAction(formData({ id: CONTACT_ID, archived: 'false' })),
    );
    expect(used.contacts?.[0]?.update).toHaveBeenCalledWith({ archived_at: null });
  });

  it('marcar como favorito vuelve a la lista sin aviso', async () => {
    enqueue('contacts', { error: null });
    const url = await redirectOf(() =>
      setContactFavoriteAction(formData({ id: CONTACT_ID, favorite: 'true' })),
    );
    expect(url).toBe(LIST);
    expect(used.contacts?.[0]?.update).toHaveBeenCalledWith({ is_favorite: true });
  });
});

describe('crear contactos desde lo registrado', () => {
  it('avisa cuántos contactos nuevos creó', async () => {
    rpc.mockResolvedValue({ data: 3, error: null });
    const url = await redirectOf(() => createContactsFromExistingAction());
    expect(rpc).toHaveBeenCalledWith('create_contacts_from_existing');
    expect(decoded(url)).toContain('Se crearon 3 contactos');
  });

  it('si no había nada nuevo, lo dice', async () => {
    rpc.mockResolvedValue({ data: 0, error: null });
    const url = await redirectOf(() => createContactsFromExistingAction());
    expect(decoded(url)).toContain('No había nada nuevo');
  });

  it('si la base falla, vuelve a la lista con el error', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'detalle interno' } });
    const url = await redirectOf(() => createContactsFromExistingAction());
    expect(url).toContain(`${LIST}?error=`);
    expect(decoded(url)).not.toContain('detalle interno');
  });
});
