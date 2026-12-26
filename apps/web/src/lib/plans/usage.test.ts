import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { returnUse, takeQuota } from './usage';

const eq = vi.fn().mockResolvedValue({ error: null });
const from = vi.fn(() => ({ delete: () => ({ eq }) }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => ({ from }) }));

const rpc = vi.fn();
const supabase = { rpc } as never;

beforeEach(() => {
  rpc.mockReset();
  eq.mockClear();
});

it('todo archivo que le pide algo a un proveedor de IA gasta un cupo', () => {
  const root = join(__dirname, '..', '..');
  const calls = /(getFinnClient|createFinnClient|createFinnTtsClient)\(/;
  const users = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !f.endsWith('ai-client.ts'))
    .map((f) => ({ f, code: readFileSync(join(root, f), 'utf8') }))
    .filter(({ code }) => calls.test(code));
  expect(users.length).toBeGreaterThanOrEqual(8);
  for (const { f, code } of users) expect(code, f).toMatch(/await (takeQuota|takeAssist)\(/);
});

describe('takeQuota', () => {
  it('pide el cupo del plan y devuelve el uso anotado', async () => {
    rpc.mockResolvedValue({ data: { id: 'u1' }, error: null });
    await expect(takeQuota(supabase, { plan: 'free', plus_until: null }, 'message')).resolves.toEqual({ ok: true, useId: 'u1' });
    expect(rpc).toHaveBeenCalledWith('take_ai_use', { p_feature: 'message', p_max_month: 7, p_max_day: 5 });
  });

  it('sin cupo, explica por qué', async () => {
    rpc.mockResolvedValue({ data: { reached: 'month' }, error: null });
    const result = await takeQuota(supabase, { plan: 'free', plus_until: null }, 'receipt');
    expect(result).toEqual({ ok: false, error: expect.stringContaining('5 lecturas de recibos') });
    expect(rpc).toHaveBeenCalledWith('take_ai_use', { p_feature: 'receipt', p_max_month: 5 });
  });

  it('si no se puede contar, no deja gastar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: 'no existe' } });
    await expect(takeQuota(supabase, { plan: 'free', plus_until: null }, 'itinerary')).resolves.toMatchObject({ ok: false });
  });

  it('un administrador no gasta cupo', async () => {
    await expect(takeQuota(supabase, { plan: 'free', plus_until: null, is_superadmin: true }, 'message')).resolves.toEqual({ ok: true, useId: null });
    expect(rpc).not.toHaveBeenCalled();
  });
});

it('returnUse borra solo ese uso', async () => {
  await returnUse(null);
  expect(eq).not.toHaveBeenCalled();
  await returnUse('u1');
  expect(eq).toHaveBeenCalledWith('id', 'u1');
});
