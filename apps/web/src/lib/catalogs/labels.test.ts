import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { fetchCatalogLabelsByIds, typeLabel } from './labels';

const FALLBACK = { savings: 'Ahorro', other: 'Otra' };

describe('typeLabel', () => {
  const labels = new Map([['id-moto', 'Comprar una moto']]);

  it('muestra el nombre que el usuario le puso al tipo', () => {
    expect(typeLabel(labels, 'id-moto', 'other', FALLBACK)).toBe('Comprar una moto');
  });

  it('sin tipo de catálogo usa el nombre del valor interno', () => {
    expect(typeLabel(labels, null, 'savings', FALLBACK)).toBe('Ahorro');
    expect(typeLabel(labels, undefined, 'other', FALLBACK)).toBe('Otra');
  });

  it('un id que ya no está en la lista cae al valor interno', () => {
    expect(typeLabel(labels, 'id-borrado', 'savings', FALLBACK)).toBe('Ahorro');
  });

  it('un valor desconocido se muestra tal cual', () => {
    expect(typeLabel(labels, null, 'raro', FALLBACK)).toBe('raro');
  });
});

describe('fetchCatalogLabelsByIds', () => {
  function client(rows: Array<{ id: string; label: string }>) {
    const inMock = vi.fn(() => Promise.resolve({ data: rows }));
    const select = vi.fn(() => ({ in: inMock }));
    const from = vi.fn(() => ({ select }));
    return { supabase: { from } as unknown as SupabaseClient<Database>, from, inMock };
  }

  it('consulta una sola vez, sin repetidos ni vacíos, y arma el mapa por id', async () => {
    const { supabase, from, inMock } = client([
      { id: 'a', label: 'Pareja' },
      { id: 'b', label: 'Grupo de viaje' },
    ]);
    const labels = await fetchCatalogLabelsByIds(supabase, ['a', null, 'b', 'a', undefined]);
    expect(from).toHaveBeenCalledWith('catalog_items');
    expect(inMock).toHaveBeenCalledWith('id', ['a', 'b']);
    expect(labels.get('a')).toBe('Pareja');
    expect(labels.get('b')).toBe('Grupo de viaje');
  });

  it('sin ids no consulta la base', async () => {
    const { supabase, from } = client([]);
    expect((await fetchCatalogLabelsByIds(supabase, [null, undefined])).size).toBe(0);
    expect(from).not.toHaveBeenCalled();
  });

  it('un id que la base no deja leer simplemente no aparece', async () => {
    const { supabase } = client([{ id: 'a', label: 'Pareja' }]);
    expect((await fetchCatalogLabelsByIds(supabase, ['a', 'ajeno'])).has('ajeno')).toBe(false);
  });
});
