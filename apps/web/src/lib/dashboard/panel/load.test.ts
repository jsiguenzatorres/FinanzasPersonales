import { describe, expect, it, vi } from 'vitest';
import { readAllPages } from '@/lib/read-all-pages';
import { todayIn } from './load';

describe('readAllPages', () => {
  it('sigue pidiendo hasta la última página, sin perder ni repetir filas', async () => {
    const rows = Array.from({ length: 2300 }, (_, i) => i);
    const read = vi.fn(async (from: number, to: number) => ({
      data: rows.slice(from, to + 1),
      error: null,
    }));
    expect(await readAllPages(read)).toEqual(rows);
    expect(read.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it('un error no se convierte en un total incompleto', async () => {
    await expect(
      readAllPages(async (from) =>
        from === 0 ? { data: Array(1000).fill(1), error: null } : { data: null, error: {} },
      ),
    ).rejects.toThrow();
  });
});

describe('todayIn', () => {
  it('usa el día del usuario, no el de UTC', () => {
    const evening = new Date('2027-01-01T03:00:00Z');
    expect(todayIn('America/El_Salvador', evening)).toBe('2026-12-31');
    expect(todayIn('Europe/Madrid', evening)).toBe('2027-01-01');
  });

  it('una zona desconocida no rompe el inicio', () => {
    expect(todayIn('Marte/Olimpo', new Date('2026-12-24T18:00:00Z'))).toBe('2026-12-24');
  });
});
