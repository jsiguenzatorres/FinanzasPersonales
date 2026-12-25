import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adjustmentRows, readAdjustments, type AdjustmentRow } from './adjustments';

const state = vi.hoisted(() => ({ user: { id: 'u1' } as { id: string } | null, insertError: null as unknown, log: [] as string[] }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: () => {
      const filters: string[] = [];
      const read = {
        eq: (column: string, value: unknown) => {
          filters.push(`${column}=${value}`);
          return read;
        },
        then: (done: (r: unknown) => unknown) => {
          state.log.push(`leer ${filters.join(' ')}`);
          return Promise.resolve({ data: [{ id: 'viejo' }], error: null }).then(done);
        },
      };
      return {
        select: () => read,
        insert: async (rows: unknown[]) => {
          state.log.push(`insertar ${rows.length}`);
          return { error: state.insertError };
        },
        delete: () => ({
          in: async (_: string, ids: string[]) => {
            state.log.push(`borrar ${ids}`);
            return { error: null };
          },
        }),
      };
    },
  }),
}));
const { saveTaxAdjustmentsAction } = await import('./actions');

const adjustments = { amounts: { withheld: 120.5, medical: 0 }, included: { 'eventual:': true, 'salary:x': false } };

beforeEach(() => Object.assign(state, { user: { id: 'u1' }, insertError: null, log: [] }));

describe('correcciones de la renta', () => {
  it('lo guardado se lee igual, y un cero corregido no es lo mismo que sin corregir', () => {
    const rows = adjustmentRows('u1', 2026, adjustments).map((r) => ({ is_validated: false, ...r })) as AdjustmentRow[];
    expect(readAdjustments(rows)).toEqual(adjustments);
  });

  it('ignora una categoría que no conoce', () => {
    expect(
      readAdjustments([{ type: 'iva_paid', deduction_category: 'otra', amount: 5, is_validated: false }]),
    ).toEqual({ amounts: {}, included: {} });
  });

  it('guarda lo nuevo antes de borrar lo anterior, solo del año y del usuario', async () => {
    expect(await saveTaxAdjustmentsAction(2026, adjustments)).toEqual({ ok: true });
    expect(state.log).toEqual(['leer user_id=u1 fiscal_year=2026 fiscal_period=ajuste', 'insertar 4', 'borrar viejo']);
  });

  it('si no se pudo guardar, lo anterior se queda', async () => {
    state.insertError = { message: 'x' };
    expect((await saveTaxAdjustmentsAction(2026, adjustments)).ok).toBe(false);
    expect(state.log).not.toContain('borrar viejo');
  });

  it('quitar todas las correcciones borra lo anterior', async () => {
    await saveTaxAdjustmentsAction(2026, { amounts: {}, included: {} });
    expect(state.log.slice(1)).toEqual(['borrar viejo']);
  });

  it.each([
    [2025, adjustments],
    [9999, adjustments],
    [2026, { amounts: { withheld: -1 }, included: {} }],
    [2026, { amounts: { withheld: NaN }, included: {} }],
  ])('rechaza el año %i o montos inválidos sin tocar la base', async (year, input) => {
    expect((await saveTaxAdjustmentsAction(year, input)).ok).toBe(false);
    expect(state.log).toEqual([]);
  });

  it('sin sesión no guarda', async () => {
    state.user = null;
    expect((await saveTaxAdjustmentsAction(2026, adjustments)).ok).toBe(false);
    expect(state.log).toEqual([]);
  });
});
