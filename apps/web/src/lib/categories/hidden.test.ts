import { describe, expect, it } from 'vitest';
import { fetchHiddenCategoryIds, includeCurrentCategory, type CategoryOption } from './hidden';

type Client = Parameters<typeof fetchHiddenCategoryIds>[0];

/** Cliente de Supabase mínimo: cada tabla responde con las filas que se le indican y se anotan las consultas. */
function fakeClient(tables: Record<string, unknown>) {
  const queried: string[] = [];
  const client = {
    from(table: string) {
      queried.push(table);
      const result = { data: tables[table] ?? null, error: null };
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: () => Promise.resolve(result),
        then: (resolve: (value: typeof result) => unknown) => resolve(result),
      };
      return chain;
    },
  } as unknown as Client;
  return { client, queried };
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
