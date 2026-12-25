import { describe, expect, it } from 'vitest';
import { findUsualCategory, usualCategory } from './usual-category';

describe('categoría de siempre para un comercio', () => {
  it('usa la que más se repite', () => {
    expect(usualCategory(['super', 'super', 'regalos'])).toEqual({ id: 'super', share: 2 / 3 });
  });

  it('con un gasto anterior basta', () => {
    expect(usualCategory(['super'])).toEqual({ id: 'super', share: 1 });
  });

  it('no decide sin historial ni con empate', () => {
    expect(usualCategory([])).toBeNull();
    expect(usualCategory(['super', 'regalos'])).toBeNull();
  });

  it('busca el nombre literal y descarta las categorías ocultas', async () => {
    const asked: unknown[][] = [];
    const query: Record<string, unknown> = {};
    for (const name of ['select', 'eq', 'in', 'is', 'not', 'order', 'ilike'])
      query[name] = (...args: unknown[]) => {
        asked.push([name, ...args]);
        return query;
      };
    query.limit = async () => ({ data: [{ category_id: 'oculta' }, { category_id: 'super' }] });
    const client = { from: () => query } as never;

    expect(await findUsualCategory(client, 'u1', ' 100% Café ', new Set(['super']))).toEqual({
      id: 'super',
      share: 1,
    });
    expect(asked).toContainEqual(['ilike', 'merchant_name', '100\\% Café']);
    expect(asked).toContainEqual(['eq', 'user_id', 'u1']);
    expect(await findUsualCategory(client, 'u1', '  ', new Set(['super']))).toBeNull();
  });
});
