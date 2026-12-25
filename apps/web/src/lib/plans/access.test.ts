import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPlusLocked, plusLocked } from './access';

function client(profile: object | null, error: object | null = null) {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: profile, error }) };
  const getUser = vi.fn(async () => ({ data: { user: { id: 'u' } } }));
  return { getUser, supabase: { auth: { getUser }, from: () => query } as never };
}

afterEach(() => vi.unstubAllEnvs());

describe('candados de Plus', () => {
  it('apagados no cierran nada ni consultan la base', async () => {
    const { supabase, getUser } = client({ plan: 'free' });
    expect(plusLocked({ plan: 'free' })).toBe(false);
    expect(await isPlusLocked(supabase)).toBe(false);
    expect(getUser).not.toHaveBeenCalled();
  });

  it('encendidos cierran a Gratis, no a Plus ni al administrador', () => {
    vi.stubEnv('PLUS_LOCKS', 'on');
    expect(plusLocked({ plan: 'free' })).toBe(true);
    expect(plusLocked({ plan: 'pro' })).toBe(false);
    expect(plusLocked({ plan: 'free', is_superadmin: true })).toBe(false);
  });

  it('si no se puede leer el plan, no cierra', async () => {
    vi.stubEnv('PLUS_LOCKS', 'on');
    expect(await isPlusLocked(client({ plan: 'free' }).supabase)).toBe(true);
    expect(await isPlusLocked(client(null, { message: 'x' }).supabase)).toBe(false);
  });
});
