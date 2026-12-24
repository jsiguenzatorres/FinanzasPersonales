import { describe, it, expect, vi, beforeEach } from 'vitest';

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

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

/**
 * Cliente de Supabase simulado: cada `from(tabla)` devuelve una consulta encadenable que anota lo que se le pidió
 * y se resuelve con lo que el caso de prueba configure para esa tabla y operación.
 */
type Result = { data: unknown; error: { message: string } | null };
interface Call {
  table: string;
  op: 'select' | 'insert' | 'update' | 'upsert' | 'delete';
  payload?: unknown;
  options?: unknown;
  filters: [string, ...unknown[]][];
}

const calls: Call[] = [];
let resolver: (call: Call, single: boolean) => Result = () => ({ data: null, error: null });

function makeQuery(table: string, op: Call['op'], payload?: unknown, options?: unknown) {
  const call: Call = { table, op, payload, options, filters: [] };
  calls.push(call);
  const query: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'is', 'in', 'not', 'order', 'limit']) {
    query[method] = (...args: unknown[]) => {
      call.filters.push([method, ...args]);
      return query;
    };
  }
  query.maybeSingle = () => Promise.resolve(resolver(call, true));
  query.single = () => Promise.resolve(resolver(call, true));
  query.then = (onOk: (r: Result) => unknown, onErr: (e: unknown) => unknown) =>
    Promise.resolve(resolver(call, false)).then(onOk, onErr);
  return query;
}

const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn((table: string) => ({
    select: (...cols: unknown[]) => {
      const q = makeQuery(table, 'select');
      (q.select as (...a: unknown[]) => unknown)(...cols);
      return q;
    },
    insert: (payload: unknown) => makeQuery(table, 'insert', payload),
    update: (payload: unknown) => makeQuery(table, 'update', payload),
    upsert: (payload: unknown, options: unknown) => makeQuery(table, 'upsert', payload, options),
    delete: () => makeQuery(table, 'delete'),
  })),
};

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const {
  createCategoryAction,
  createCategoryQuickAction,
  updateCategoryAction,
  setCategoryVisibilityAction,
  renameCategoryForMeAction,
  restoreCategoryNameAction,
} = await import('./actions');

const USER_ID = '22222222-2222-2222-2222-222222222222';
const GROUP_ID = '33333333-3333-3333-3333-333333333333';
const SUB_ID = '44444444-4444-4444-4444-444444444444';
const OWN_ID = '55555555-5555-5555-5555-555555555555';
const OWN_SUB_ID = '66666666-6666-6666-6666-666666666666';

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

async function captureRedirect(fn: () => Promise<void>): Promise<string> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof RedirectSignal) return decodeURIComponent(err.url);
    throw err;
  }
  throw new Error('Se esperaba un redirect y no ocurrió');
}

const sistema = (id: string, parent_id: string | null) => ({ id, parent_id, is_system: true, user_id: null });
const propia = (id: string, parent_id: string | null) => ({ id, parent_id, is_system: false, user_id: USER_ID });
const writes = () => calls.filter((c) => c.op !== 'select');

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
  resolver = () => ({ data: null, error: null });
});

describe('createCategoryAction', () => {
  it('crea una subcategoría propia dentro de un grupo', async () => {
    resolver = (call, single) => {
      if (single) return { data: { id: GROUP_ID, parent_id: null }, error: null }; // el grupo existe
      if (call.op === 'select') return { data: [{ id: 'x', name: 'Restaurantes' }], error: null }; // hermanas
      return { data: null, error: null };
    };
    const url = await captureRedirect(() =>
      createCategoryAction(formData({ name: '  Gas propano ', parent_id: GROUP_ID, money_class: 'need', icon: '🔥' })),
    );
    expect(url).toContain('/app/configuracion/categorias?message=Categoría agregada.');
    const [insert] = writes();
    expect(insert?.table).toBe('categories');
    expect(insert?.payload).toEqual({
      user_id: USER_ID,
      parent_id: GROUP_ID,
      name: 'Gas propano',
      icon: null, // el ícono solo vale para los grupos
      money_class: 'need',
      is_system: false,
      sort_order: 1000,
    });
  });

  it('crea un grupo nuevo (sin padre) y guarda su ícono', async () => {
    resolver = (call) => (call.op === 'select' ? { data: [], error: null } : { data: null, error: null });
    const url = await captureRedirect(() =>
      createCategoryAction(formData({ name: 'Mascotas', money_class: 'want', icon: '🐶' })),
    );
    expect(url).toContain('message=Grupo agregado');
    expect(writes()[0]?.payload).toMatchObject({ parent_id: null, name: 'Mascotas', icon: '🐶' });
  });

  it('rechaza un nombre repetido en el mismo grupo, sin tildes ni mayúsculas', async () => {
    resolver = (_call, single) => {
      if (single) return { data: { id: GROUP_ID, parent_id: null }, error: null };
      return { data: [{ id: 'x', name: 'Cafeterías' }], error: null };
    };
    const url = await captureRedirect(() =>
      createCategoryAction(formData({ name: 'cafeterias', parent_id: GROUP_ID, money_class: 'want' })),
    );
    expect(url).toContain('?error=Ya existe una categoría con ese nombre en ese grupo.');
    expect(writes()).toHaveLength(0);
  });

  it('no deja crear una subcategoría dentro de otra subcategoría', async () => {
    resolver = (_call, single) => (single ? { data: { id: SUB_ID, parent_id: GROUP_ID }, error: null } : { data: [], error: null });
    const url = await captureRedirect(() =>
      createCategoryAction(formData({ name: 'Algo', parent_id: SUB_ID, money_class: 'need' })),
    );
    expect(url).toContain('?error=Elige un grupo válido.');
    expect(writes()).toHaveLength(0);
  });

  it('un grupo que no existe o no es visible para el usuario se rechaza', async () => {
    resolver = (_call, single) => (single ? { data: null, error: null } : { data: [], error: null });
    const url = await captureRedirect(() =>
      createCategoryAction(formData({ name: 'Algo', parent_id: GROUP_ID, money_class: 'need' })),
    );
    expect(url).toContain('?error=Elige un grupo válido.');
    expect(writes()).toHaveLength(0);
  });

  it('valida nombre vacío o clase de gasto inválida antes de tocar la base', async () => {
    expect(
      await captureRedirect(() => createCategoryAction(formData({ name: '   ', money_class: 'need' }))),
    ).toContain('?error=Ingresa un nombre');
    expect(
      await captureRedirect(() => createCategoryAction(formData({ name: 'Algo', money_class: 'otra' }))),
    ).toContain('?error=');
    expect(calls).toHaveLength(0);
  });

  it('sin sesión manda al login', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null } });
    const url = await captureRedirect(() => createCategoryAction(formData({ name: 'Algo', money_class: 'need' })));
    expect(url).toBe('/login');
  });

  it('si la base falla muestra un mensaje genérico, no el error técnico', async () => {
    resolver = (call) =>
      call.op === 'insert' ? { data: null, error: { message: 'duplicate key value violates...' } } : { data: [], error: null };
    const url = await captureRedirect(() => createCategoryAction(formData({ name: 'Algo', money_class: 'need' })));
    expect(url).toContain('?error=No se pudo guardar la categoría.');
    expect(url).not.toContain('duplicate key');
  });
});

describe('updateCategoryAction', () => {
  it('renombra una categoría propia', async () => {
    resolver = (call, single) => {
      if (single) return { data: propia(OWN_ID, GROUP_ID), error: null };
      if (call.op === 'select') return { data: [{ id: OWN_ID, name: 'Gas' }], error: null };
      return { data: null, error: null };
    };
    const url = await captureRedirect(() =>
      updateCategoryAction(formData({ category_id: OWN_ID, name: 'Gas y leña', money_class: 'need' })),
    );
    expect(url).toContain('message=Categoría actualizada.');
    const [update] = writes();
    expect(update?.payload).toEqual({ name: 'Gas y leña', money_class: 'need' });
    expect(update?.filters).toContainEqual(['eq', 'id', OWN_ID]);
    expect(update?.filters).toContainEqual(['eq', 'user_id', USER_ID]);
  });

  it('no deja editar una categoría del sistema', async () => {
    resolver = (_call, single) => (single ? { data: sistema(SUB_ID, GROUP_ID), error: null } : { data: [], error: null });
    const url = await captureRedirect(() =>
      updateCategoryAction(formData({ category_id: SUB_ID, name: 'Otro nombre', money_class: 'want' })),
    );
    expect(url).toContain('?error=Las categorías del sistema no se editan');
    expect(writes()).toHaveLength(0);
  });

  it('puede conservar su propio nombre pero no copiar el de una hermana', async () => {
    resolver = (call, single) => {
      if (single) return { data: propia(OWN_ID, GROUP_ID), error: null };
      if (call.op === 'select') return { data: [{ id: OWN_ID, name: 'Gas' }, { id: 'h', name: 'Leña' }], error: null };
      return { data: null, error: null };
    };
    const mismoNombre = await captureRedirect(() =>
      updateCategoryAction(formData({ category_id: OWN_ID, name: 'Gas', money_class: 'want' })),
    );
    expect(mismoNombre).toContain('message=Categoría actualizada.');

    calls.length = 0;
    const copia = await captureRedirect(() =>
      updateCategoryAction(formData({ category_id: OWN_ID, name: 'leña', money_class: 'want' })),
    );
    expect(copia).toContain('?error=Ya existe una categoría con ese nombre');
    expect(writes()).toHaveLength(0);
  });

  it('una categoría que no se ve (de otro usuario o inexistente) no se puede editar', async () => {
    resolver = () => ({ data: null, error: null });
    const url = await captureRedirect(() =>
      updateCategoryAction(formData({ category_id: OWN_ID, name: 'Algo', money_class: 'need' })),
    );
    expect(url).toContain('?error=No encontré esa categoría.');
    expect(writes()).toHaveLength(0);
  });
});

describe('setCategoryVisibilityAction', () => {
  it('ocultar una subcategoría del sistema agrega una fila a user_hidden_categories', async () => {
    resolver = (_call, single) => {
      if (single) return { data: sistema(SUB_ID, GROUP_ID), error: null };
      return { data: null, error: null };
    };
    const url = await captureRedirect(() =>
      setCategoryVisibilityAction(formData({ category_id: SUB_ID, visible: 'false' })),
    );
    expect(url).toContain('message=Categoría oculta.');
    const [upsert] = writes();
    expect(upsert?.table).toBe('user_hidden_categories');
    expect(upsert?.op).toBe('upsert');
    expect(upsert?.payload).toEqual([{ user_id: USER_ID, category_id: SUB_ID }]);
    expect(upsert?.options).toEqual({ onConflict: 'user_id,category_id', ignoreDuplicates: true });
  });

  it('ocultar un grupo oculta también sus subcategorías: las del sistema por fila, las propias archivándolas', async () => {
    resolver = (call, single) => {
      if (single) return { data: sistema(GROUP_ID, null), error: null };
      if (call.op === 'select') return { data: [sistema(SUB_ID, GROUP_ID), propia(OWN_SUB_ID, GROUP_ID)], error: null };
      return { data: null, error: null };
    };
    const url = await captureRedirect(() =>
      setCategoryVisibilityAction(formData({ category_id: GROUP_ID, visible: 'false' })),
    );
    expect(url).toContain('message=Grupo oculto con sus categorías');
    const [hide, archive] = writes();
    expect(hide?.payload).toEqual([
      { user_id: USER_ID, category_id: GROUP_ID },
      { user_id: USER_ID, category_id: SUB_ID },
    ]);
    expect(archive?.table).toBe('categories');
    expect(archive?.payload).toEqual({ archived_at: expect.any(String) });
    expect(archive?.filters).toContainEqual(['in', 'id', [OWN_SUB_ID]]);
    expect(archive?.filters).toContainEqual(['eq', 'user_id', USER_ID]);
  });

  it('ocultar una categoría propia la archiva (conserva los gastos que ya la usan)', async () => {
    resolver = (_call, single) => (single ? { data: propia(OWN_ID, GROUP_ID), error: null } : { data: null, error: null });
    await captureRedirect(() => setCategoryVisibilityAction(formData({ category_id: OWN_ID, visible: 'false' })));
    const [archive, ...resto] = writes();
    expect(archive?.table).toBe('categories');
    expect(archive?.op).toBe('update');
    expect(resto).toHaveLength(0); // no toca user_hidden_categories
  });

  it('mostrar una subcategoría quita su fila oculta y también muestra su grupo', async () => {
    resolver = (_call, single) => {
      if (!single) return { data: null, error: null };
      // La primera consulta es la subcategoría; la segunda, su grupo.
      return calls.filter((c) => c.op === 'select').length <= 1
        ? { data: sistema(SUB_ID, GROUP_ID), error: null }
        : { data: sistema(GROUP_ID, null), error: null };
    };
    const url = await captureRedirect(() =>
      setCategoryVisibilityAction(formData({ category_id: SUB_ID, visible: 'true' })),
    );
    expect(url).toContain('message=Categoría visible de nuevo.');
    const [del] = writes();
    expect(del?.op).toBe('delete');
    expect(del?.table).toBe('user_hidden_categories');
    expect(del?.filters).toContainEqual(['eq', 'user_id', USER_ID]);
    expect(del?.filters).toContainEqual(['in', 'category_id', [SUB_ID, GROUP_ID]]);
  });

  it('mostrar una categoría propia le quita el archivado', async () => {
    resolver = (_call, single) => (single ? { data: propia(OWN_SUB_ID, null), error: null } : { data: [], error: null });
    await captureRedirect(() => setCategoryVisibilityAction(formData({ category_id: OWN_SUB_ID, visible: 'true' })));
    const [update] = writes();
    expect(update?.payload).toEqual({ archived_at: null });
  });

  it('una categoría que no se ve no se puede ocultar', async () => {
    resolver = () => ({ data: null, error: null });
    const url = await captureRedirect(() =>
      setCategoryVisibilityAction(formData({ category_id: SUB_ID, visible: 'false' })),
    );
    expect(url).toContain('?error=No encontré esa categoría.');
    expect(writes()).toHaveLength(0);
  });

  it('rechaza un id que no es UUID antes de consultar', async () => {
    const url = await captureRedirect(() => setCategoryVisibilityAction(formData({ category_id: 'no-es-uuid', visible: 'false' })));
    expect(url).toContain('?error=');
    expect(calls).toHaveLength(0);
  });
});

describe('createCategoryQuickAction (alta desde los formularios)', () => {
  const NEW_ID = '77777777-7777-7777-7777-777777777777';
  const CHILD_ID = '88888888-8888-8888-8888-888888888888';
  const GROUP = { id: GROUP_ID, name: 'Comida', icon: '🍽️', parent_id: null };

  /** Responde al grupo padre, a las hermanas y a cada insert con los ids indicados (o con error). */
  function quickResolver(opts: { insertIds?: (string | null)[]; siblings?: unknown[]; parent?: unknown } = {}) {
    const ids = [...(opts.insertIds ?? [NEW_ID])];
    resolver = (call, single) => {
      if (call.op === 'insert') {
        const id = ids.shift();
        return id ? { data: { id }, error: null } : { data: null, error: { message: 'boom' } };
      }
      if (call.op === 'select') {
        return single
          ? { data: opts.parent === undefined ? GROUP : opts.parent, error: null }
          : { data: opts.siblings ?? [], error: null };
      }
      return { data: null, error: null };
    };
  }

  it('crea una subcategoría y devuelve lo necesario para agregarla al selector, sin redirigir', async () => {
    quickResolver();
    const result = await createCategoryQuickAction({ name: '  Gas propano ', parent_id: GROUP_ID, money_class: 'need' });
    expect(result).toEqual({
      ok: true,
      category: { id: NEW_ID, name: 'Gas propano', parent_id: GROUP_ID },
      group: { id: GROUP_ID, name: 'Comida', icon: '🍽️' },
    });
    expect(writes()).toHaveLength(1);
    expect(writes()[0]?.payload).toMatchObject({ user_id: USER_ID, parent_id: GROUP_ID, name: 'Gas propano', is_system: false });
  });

  it('crea un grupo nuevo solo, con su ícono', async () => {
    quickResolver();
    const result = await createCategoryQuickAction({ name: 'Mascotas', money_class: 'want', icon: '🐶' });
    expect(result).toEqual({
      ok: true,
      group: { id: NEW_ID, name: 'Mascotas', icon: '🐶' },
      category: { id: NEW_ID, name: 'Mascotas', parent_id: null },
    });
    expect(writes()).toHaveLength(1);
  });

  it('un ícono vacío no se guarda como texto vacío', async () => {
    quickResolver();
    await createCategoryQuickAction({ name: 'Mascotas', money_class: 'want', icon: '' });
    expect(writes()[0]?.payload).toMatchObject({ icon: null });
  });

  it('con with_first_subcategory crea el grupo y una subcategoría con el mismo nombre, usable de inmediato', async () => {
    quickResolver({ insertIds: [NEW_ID, CHILD_ID], parent: { id: NEW_ID, name: 'Mascotas', icon: '🐶', parent_id: null } });
    const result = await createCategoryQuickAction({
      name: 'Mascotas',
      money_class: 'want',
      icon: '🐶',
      with_first_subcategory: true,
    });
    expect(result).toEqual({
      ok: true,
      group: { id: NEW_ID, name: 'Mascotas', icon: '🐶' },
      category: { id: CHILD_ID, name: 'Mascotas', parent_id: NEW_ID },
    });
    const [group, child] = writes();
    expect(group?.payload).toMatchObject({ parent_id: null, icon: '🐶' });
    expect(child?.payload).toMatchObject({ parent_id: NEW_ID, name: 'Mascotas', icon: null, money_class: 'want' });
  });

  it('si la subcategoría falla, borra el grupo recién creado para no dejarlo vacío', async () => {
    quickResolver({ insertIds: [NEW_ID, null], parent: { id: NEW_ID, name: 'Mascotas', icon: null, parent_id: null } });
    const result = await createCategoryQuickAction({ name: 'Mascotas', money_class: 'want', with_first_subcategory: true });
    expect(result).toEqual({ ok: false, error: 'No se pudo guardar la categoría.' });
    const removal = calls.find((c) => c.op === 'delete');
    expect(removal?.table).toBe('categories');
    expect(removal?.filters).toEqual(expect.arrayContaining([['eq', 'id', NEW_ID], ['eq', 'user_id', USER_ID]]));
  });

  it('rechaza un nombre repetido en el grupo (sin tildes ni mayúsculas) y no escribe nada', async () => {
    quickResolver({ siblings: [{ id: 'x', name: 'Cafeterías' }] });
    const result = await createCategoryQuickAction({ name: 'cafeterias', parent_id: GROUP_ID, money_class: 'want' });
    expect(result).toEqual({ ok: false, error: 'Ya existe una categoría con ese nombre en ese grupo.' });
    expect(writes()).toHaveLength(0);
  });

  it('rechaza un padre que no es un grupo visible para el usuario', async () => {
    quickResolver({ parent: { id: SUB_ID, name: 'Algo', icon: null, parent_id: GROUP_ID } });
    const result = await createCategoryQuickAction({ name: 'Otra', parent_id: SUB_ID, money_class: 'need' });
    expect(result).toEqual({ ok: false, error: 'Elige un grupo válido.' });
    expect(writes()).toHaveLength(0);
  });

  it('devuelve el error de validación sin tocar la base', async () => {
    expect(await createCategoryQuickAction({ name: '   ', money_class: 'need' })).toEqual({
      ok: false,
      error: 'Ingresa un nombre',
    });
    expect(await createCategoryQuickAction({ name: 'Algo', money_class: 'otra' })).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
  });

  it('sin sesión devuelve un error en lugar de redirigir', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null } });
    const result = await createCategoryQuickAction({ name: 'Algo', money_class: 'need' });
    expect(result).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
  });
});

describe('renameCategoryForMeAction', () => {
  const ORIGINAL = 'Videojuegos / Hobbies';

  /** La categoría del sistema elegida, sus hermanas y los nombres propios que el usuario ya tiene. */
  function escenario(opts: { siblings?: { id: string; name: string }[]; overrides?: { category_id: string; name: string }[] } = {}) {
    resolver = (call, single) => {
      if (call.table === 'user_category_overrides' && call.op === 'select') return { data: opts.overrides ?? [], error: null };
      if (single) return { data: { ...sistema(SUB_ID, GROUP_ID), name: ORIGINAL }, error: null };
      if (call.op === 'select') {
        return { data: opts.siblings ?? [{ id: SUB_ID, name: ORIGINAL }, { id: 'otra', name: 'Cine' }], error: null };
      }
      return { data: null, error: null };
    };
  }

  it('guarda el nombre propio del usuario sin tocar la categoría compartida', async () => {
    escenario();
    const url = await captureRedirect(() =>
      renameCategoryForMeAction(formData({ category_id: SUB_ID, name: '  Juegos y pasatiempos ' })),
    );
    expect(url).toContain('message=Listo. Solo tú ves el nombre nuevo');
    const [write] = writes();
    expect(write?.table).toBe('user_category_overrides');
    expect(write?.op).toBe('upsert');
    expect(write?.payload).toEqual({ user_id: USER_ID, category_id: SUB_ID, name: 'Juegos y pasatiempos' });
    expect(write?.options).toEqual({ onConflict: 'user_id,category_id' });
    expect(writes().some((c) => c.table === 'categories')).toBe(false);
  });

  it('una categoría propia no se renombra por aquí', async () => {
    resolver = (_call, single) => (single ? { data: { ...propia(OWN_ID, GROUP_ID), name: 'Gas' }, error: null } : { data: [], error: null });
    const url = await captureRedirect(() => renameCategoryForMeAction(formData({ category_id: OWN_ID, name: 'Otro' })));
    expect(url).toContain('?error=Esa categoría es tuya');
    expect(writes()).toHaveLength(0);
  });

  it('rechaza un nombre que ya usa otra categoría del grupo, sin tildes ni mayúsculas', async () => {
    escenario();
    const url = await captureRedirect(() => renameCategoryForMeAction(formData({ category_id: SUB_ID, name: 'cine' })));
    expect(url).toContain('?error=Ya existe una categoría con ese nombre en ese grupo.');
    expect(writes()).toHaveLength(0);
  });

  it('compara contra el nombre que el usuario ve, no contra el original de las hermanas', async () => {
    // «Cine» ya fue renombrada por el usuario como «Películas»: «Cine» queda libre y «Películas» no.
    escenario({ overrides: [{ category_id: 'otra', name: 'Películas' }] });
    expect(
      await captureRedirect(() => renameCategoryForMeAction(formData({ category_id: SUB_ID, name: 'peliculas' }))),
    ).toContain('?error=Ya existe una categoría con ese nombre');
    expect(writes()).toHaveLength(0);

    escenario({ overrides: [{ category_id: 'otra', name: 'Películas' }] });
    expect(
      await captureRedirect(() => renameCategoryForMeAction(formData({ category_id: SUB_ID, name: 'Cine' }))),
    ).toContain('message=Listo.');
    expect(writes()[0]?.op).toBe('upsert');
  });

  it('escribir el nombre original restaura la categoría en vez de guardar un duplicado', async () => {
    escenario({ overrides: [{ category_id: SUB_ID, name: 'Juegos y pasatiempos' }] });
    const url = await captureRedirect(() => renameCategoryForMeAction(formData({ category_id: SUB_ID, name: 'videojuegos / hobbies' })));
    expect(url).toContain('message=Nombre original restaurado.');
    const [write] = writes();
    expect(write?.op).toBe('delete');
    expect(write?.table).toBe('user_category_overrides');
    expect(write?.filters).toContainEqual(['eq', 'user_id', USER_ID]);
    expect(write?.filters).toContainEqual(['eq', 'category_id', SUB_ID]);
  });

  it('valida el nombre antes de tocar la base', async () => {
    expect(await captureRedirect(() => renameCategoryForMeAction(formData({ category_id: SUB_ID, name: '   ' })))).toContain(
      '?error=Ingresa un nombre',
    );
    expect(
      await captureRedirect(() => renameCategoryForMeAction(formData({ category_id: 'no-es-uuid', name: 'Algo' }))),
    ).toContain('?error=');
    expect(calls).toHaveLength(0);
  });

  it('una categoría que no existe o no se ve se rechaza', async () => {
    resolver = () => ({ data: null, error: null });
    const url = await captureRedirect(() => renameCategoryForMeAction(formData({ category_id: SUB_ID, name: 'Algo' })));
    expect(url).toContain('?error=No encontré esa categoría.');
    expect(writes()).toHaveLength(0);
  });

  it('si la base falla muestra un mensaje genérico, no el error técnico', async () => {
    escenario();
    const base = resolver;
    resolver = (call, single) =>
      call.op === 'upsert' ? { data: null, error: { message: 'violates check constraint chk_override_name' } } : base(call, single);
    const url = await captureRedirect(() => renameCategoryForMeAction(formData({ category_id: SUB_ID, name: 'Algo' })));
    expect(url).toContain('?error=No se pudo guardar el cambio.');
    expect(url).not.toContain('chk_override_name');
  });

  it('sin sesión manda al login', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null } });
    expect(await captureRedirect(() => renameCategoryForMeAction(formData({ category_id: SUB_ID, name: 'Algo' })))).toBe('/login');
  });
});

describe('restoreCategoryNameAction', () => {
  it('borra el nombre propio del usuario y la categoría vuelve a su nombre original', async () => {
    resolver = (call, single) => {
      if (single) return { data: { ...sistema(SUB_ID, GROUP_ID), name: 'Videojuegos / Hobbies' }, error: null };
      if (call.table === 'user_category_overrides' && call.op === 'select') return { data: [{ category_id: SUB_ID, name: 'Juegos' }], error: null };
      if (call.op === 'select') return { data: [{ id: SUB_ID, name: 'Videojuegos / Hobbies' }, { id: 'otra', name: 'Cine' }], error: null };
      return { data: null, error: null };
    };
    const url = await captureRedirect(() => restoreCategoryNameAction(formData({ category_id: SUB_ID })));
    expect(url).toContain('message=Nombre original restaurado.');
    const [write] = writes();
    expect(write?.op).toBe('delete');
    expect(write?.table).toBe('user_category_overrides');
    expect(write?.filters).toContainEqual(['eq', 'user_id', USER_ID]);
    expect(write?.filters).toContainEqual(['eq', 'category_id', SUB_ID]);
  });

  it('no restaura si otra categoría del grupo ya usa ese nombre original', async () => {
    resolver = (call, single) => {
      if (single) return { data: { ...sistema(SUB_ID, GROUP_ID), name: 'Cine' }, error: null };
      if (call.table === 'user_category_overrides' && call.op === 'select') return { data: [{ category_id: SUB_ID, name: 'Películas' }], error: null };
      if (call.op === 'select') return { data: [{ id: SUB_ID, name: 'Cine' }, { id: OWN_SUB_ID, name: 'Cine' }], error: null };
      return { data: null, error: null };
    };
    const url = await captureRedirect(() => restoreCategoryNameAction(formData({ category_id: SUB_ID })));
    expect(url).toContain('?error=Ya tienes otra categoría llamada');
    expect(writes()).toHaveLength(0);
  });

  it('una categoría que no existe se rechaza y un id inválido no toca la base', async () => {
    resolver = () => ({ data: null, error: null });
    expect(await captureRedirect(() => restoreCategoryNameAction(formData({ category_id: SUB_ID })))).toContain('?error=No encontré esa categoría.');
    calls.length = 0;
    expect(await captureRedirect(() => restoreCategoryNameAction(formData({ category_id: 'x' })))).toContain('?error=');
    expect(calls).toHaveLength(0);
  });
});
