import { describe, expect, it, vi } from 'vitest';
import { readAllPages } from './read-all-pages';

/** Como la API: nunca más de 1,000 filas, aunque se pidan más. */
const api = (total: number) =>
  vi.fn(async (from: number, to: number) => ({
    data: Array.from({ length: Math.max(0, Math.min(to + 1, total, from + 1000) - from) }, (_, i) => from + i),
    error: null,
  }));

describe('readAllPages', () => {
  it.each([0, 1, 999, 1000, 1001, 5000, 5001, 12_345])('lee %i filas completas y en orden', async (total) => {
    expect(await readAllPages(api(total))).toEqual(Array.from({ length: total }, (_, i) => i));
  });

  it('con una sola página hace una sola consulta', async () => {
    const read = api(300);
    await readAllPages(read);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('si falla una página cualquiera no devuelve un total incompleto', async () => {
    const read = api(9000);
    await expect(
      readAllPages((from, to) => (from === 6000 ? Promise.resolve({ data: null, error: 'x' }) : read(from, to))),
    ).rejects.toThrow();
  });
});
