import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ receipts: [] as string[], failRead: false, removed: [] as string[] }));

vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) => {
      const rows = table === 'transactions' ? state.receipts.map((receipt_url) => ({ receipt_url })) : [];
      const query = {
        select: () => query,
        not: () => query,
        order: () => query,
        // Como la API real: nunca más de 1,000 filas.
        range: async (from: number, to: number) =>
          state.failRead
            ? { data: null, error: { message: 'x' } }
            : { data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null },
      };
      return query;
    },
    storage: {
      from: (bucket: string) => ({
        list: async (folder?: string) => {
          if (bucket !== 'receipts') return { data: [], error: null };
          if (!folder) return { data: [{ name: 'u1' }], error: null };
          return {
            data: ['1500.jpg', 'sobrante.jpg'].map((name) => ({ name, created_at: '2026-01-01T00:00:00Z' })),
            error: null,
          };
        },
        remove: async (paths: string[]) => {
          state.removed.push(...paths);
          return { error: null };
        },
      }),
    },
  }),
}));

const { GET } = await import('./route');
const call = () => GET(new Request('http://localhost/', { headers: { authorization: 'Bearer prueba' } }) as never);

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'prueba');
  Object.assign(state, { receipts: Array.from({ length: 1600 }, (_, i) => `u1/${i}.jpg`), failRead: false, removed: [] });
});

it('con más de 1,000 recibos solo borra los que nadie usa', async () => {
  await call();
  expect(state.removed).toEqual(['u1/sobrante.jpg']);
});

it('si no se pudo leer qué está en uso, no borra nada', async () => {
  state.failRead = true;
  expect((await call()).status).toBe(500);
  expect(state.removed).toEqual([]);
});
