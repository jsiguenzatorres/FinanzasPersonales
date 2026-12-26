import { describe, expect, it, vi } from 'vitest';
import { isPlusLocked, plusLocked } from './access';

const FREE = { plan: 'free', plus_until: null };
const FUTURE = '2999-01-01T00:00:00Z';

function client(profile: object | null, { locks = true, error = null as object | null } = {}) {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: profile, error }) };
  const getUser = vi.fn(async () => ({ data: { user: { id: 'u' } } }));
  const rpc = vi.fn(async () => ({ data: locks, error: null }));
  return { getUser, supabase: { rpc, auth: { getUser }, from: () => query } as never };
}

describe('candados de Plus', () => {
  it('apagados no cierran nada ni consultan el plan', async () => {
    const { supabase, getUser } = client(FREE, { locks: false });
    expect(plusLocked(FREE, false)).toBe(false);
    expect(await isPlusLocked(supabase)).toBe(false);
    expect(getUser).not.toHaveBeenCalled();
  });

  it('encendidos cierran a Gratis, no a Plus ni al administrador', () => {
    expect(plusLocked(FREE, true)).toBe(true);
    expect(plusLocked({ plan: 'pro', plus_until: null }, true)).toBe(false);
    expect(plusLocked({ ...FREE, is_superadmin: true }, true)).toBe(false);
  });

  it('el Plus pagado o regalado abre hasta su fecha', () => {
    expect(plusLocked({ plan: 'free', plus_until: FUTURE }, true)).toBe(false);
    expect(plusLocked({ plan: 'free', plus_until: '2000-01-01T00:00:00Z' }, true)).toBe(true);
  });

  it('si no se puede leer el plan, no cierra', async () => {
    expect(await isPlusLocked(client(FREE).supabase)).toBe(true);
    expect(await isPlusLocked(client(null, { error: { message: 'x' } }).supabase)).toBe(false);
  });
});
