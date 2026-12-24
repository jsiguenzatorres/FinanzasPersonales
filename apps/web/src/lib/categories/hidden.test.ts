import { describe, expect, it } from 'vitest';
import { fetchHiddenCategoryIds, fetchVisibleGroups, includeCurrentCategory, type CategoryOption } from './hidden';

type Client = Parameters<typeof fetchHiddenCategoryIds>[0];

/** Cliente de Supabase mínimo: cada tabla responde con las filas que se le indican y se anotan las consultas. */
function fakeClient(tables: Record<string, unknown>) {
  const queried: string[] = [];
  const filters: unknown[][] = [];
  const client = {
    from(table: string) {
      queried.push(table);
      const result = { data: tables[table] ?? null, error: null };
      const chain: Record<string, unknown> = {
        maybeSingle: () => Promise.resolve(result),
        then: (resolve: (value: typeof result) => unknown) => resolve(result),
      };
      for (const method of ['select', 'eq', 'is', 'order']) {
        chain[method] = (...args: unknown[]) => {
          filters.push([method, ...args]);
          return chain;
        };
      }
      return chain;
    },
  } as unknown as Client;
  return { client, queried, filters };
}

const CAFE: CategoryOption = { id: 'cafe', name: 'Cafeterías', parent_id: 'comida' };

describe('fetchHiddenCategoryIds', () => {
  it('devuelve los ids ocultos como conjunto', async () => {
    const { client } = fakeClient({ user_hidden_categories: [{ category_id: 'a' }, { category_id: 'b' }] });
    expect(await fetchHiddenCategoryIds(client)).toEqual(new Set(['a', 'b']));
  });

  it('devuelve un conjunto vacío si no hay filas o la consulta falla', async () => {
    expect(await fetchHiddenCategoryIds(fakeClient({}).client)).toEqual(new Set());
  });
});

describe('includeCurrentCategory', () => {
  it('no consulta nada si el movimiento no tiene categoría', async () => {
    const { client, queried } = fakeClient({});
    expect(await includeCurrentCategory(client, [CAFE], null)).toEqual([CAFE]);
    expect(queried).toEqual([]);
  });

  it('no consulta nada si la categoría actual ya está en la lista', async () => {
    const { client, queried } = fakeClient({});
    expect(await includeCurrentCategory(client, [CAFE], 'cafe')).toEqual([CAFE]);
    expect(queried).toEqual([]);
  });

  it('agrega la categoría actual cuando ya no está en la lista (oculta o archivada)', async () => {
    const oculta = { id: 'gas', name: 'Gas', parent_id: 'hogar' };
    const { client } = fakeClient({ categories: oculta });
    expect(await includeCurrentCategory(client, [CAFE], 'gas')).toEqual([CAFE, oculta]);
  });

  it('deja la lista igual si la categoría actual ya no existe', async () => {
    const { client } = fakeClient({});
    expect(await includeCurrentCategory(client, [CAFE], 'borrada')).toEqual([CAFE]);
  });
});

describe('fetchVisibleGroups', () => {
  const group = (id: string) => ({ id, name: `Grupo ${id}`, icon: null });

  it('pide solo los grupos sin archivar y quita los que el usuario ocultó', async () => {
    const { client, filters } = fakeClient({ categories: [group('a'), group('b'), group('c')] });
    const groups = await fetchVisibleGroups(client, new Set(['b']));
    expect(groups.map((g) => g.id)).toEqual(['a', 'c']);
    expect(filters).toEqual(expect.arrayContaining([['is', 'parent_id', null], ['is', 'archived_at', null]]));
  });

  it('devuelve una lista vacía si no hay grupos', async () => {
    expect(await fetchVisibleGroups(fakeClient({}).client, new Set())).toEqual([]);
  });
});

describe('nombres propios del usuario', () => {
  it('la categoría actual que se vuelve a ofrecer sale con el nombre que el usuario le puso', async () => {
    const oculta = { id: 'gas', name: 'Gas', parent_id: 'hogar' };
    const { client } = fakeClient({
      categories: oculta,
      user_category_overrides: [{ category_id: 'gas', name: 'Gas del hogar' }],
    });
    expect(await includeCurrentCategory(client, [CAFE], 'gas')).toEqual([CAFE, { ...oculta, name: 'Gas del hogar' }]);
  });

  it('los grupos que se ofrecen al agregar una categoría salen con el nombre que el usuario les puso', async () => {
    const { client } = fakeClient({
      categories: [
        { id: 'comida', name: 'Comida', icon: '🍽️' },
        { id: 'hogar', name: 'Hogar', icon: '🏠' },
      ],
      user_category_overrides: [{ category_id: 'comida', name: 'Alimentos' }],
    });
    const grupos = await fetchVisibleGroups(client, new Set());
    expect(grupos.map((g) => g.name)).toEqual(['Alimentos', 'Hogar']);
  });
});
