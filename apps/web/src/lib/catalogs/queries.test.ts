import { describe, expect, it, vi } from 'vitest';
import { resolveCatalogItems } from './queries';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

type Row = { id: string; label: string; behavior: string | null; archived_at: string | null };
const fila = (id: string, label: string, archived_at: string | null = null): Row => ({
  id,
  label,
  behavior: null,
  archived_at,
});

/** Un cliente que contesta lo mismo a la consulta .from().select().eq().in().order().order(). */
function clientWith(rows: Row[] | null) {
  const inMock = vi.fn();
  const chain = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    in: inMock.mockImplementation(() => chain),
    order: vi.fn(() => chain),
    then: (resolve: (v: { data: Row[] | null }) => void) => resolve({ data: rows }),
  };
  return { client: { from: vi.fn(() => chain) } as never, chain, inMock };
}

describe('resolveCatalogItems', () => {
  it('sin ids no consulta la base', async () => {
    const { client, chain } = clientWith([]);
    expect(await resolveCatalogItems(client, 'trip_preference', [])).toEqual([]);
    expect(chain.select).not.toHaveBeenCalled();
  });

  it('devuelve los elementos del tipo pedido, sin repetir ids', async () => {
    const { client, chain, inMock } = clientWith([fila(A, 'Playas'), fila(B, 'Compras')]);
    const result = await resolveCatalogItems(client, 'trip_preference', [A, B, A]);
    expect(result).toEqual([
      { id: A, label: 'Playas', behavior: null },
      { id: B, label: 'Compras', behavior: null },
    ]);
    expect(chain.eq).toHaveBeenCalledWith('kind', 'trip_preference');
    expect(inMock).toHaveBeenCalledWith('id', [A, B]);
  });

  it('devuelve null si falta alguno (de otro tipo, de otra persona o inexistente)', async () => {
    const { client } = clientWith([fila(A, 'Playas')]);
    expect(await resolveCatalogItems(client, 'trip_preference', [A, B])).toBeNull();
  });

  it('devuelve null si alguno está oculto', async () => {
    const { client } = clientWith([fila(A, 'Playas'), fila(B, 'Compras', '2027-01-01T00:00:00Z')]);
    expect(await resolveCatalogItems(client, 'trip_preference', [A, B])).toBeNull();
  });

  it('si la consulta no devuelve datos, tampoco acepta los ids', async () => {
    const { client } = clientWith(null);
    expect(await resolveCatalogItems(client, 'trip_preference', [A])).toBeNull();
  });
});
