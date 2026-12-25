import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const exchange = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ auth: { exchangeCodeForSession: exchange } }),
}));

import { GET } from '@/app/auth/callback/route';
import { safePath } from './safe-path';

const visit = async (query: string) =>
  (await GET(new Request(`https://0.0.0.0:3000/auth/callback${query}`))).headers.get('location');

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.ejemplo.com');
  exchange.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe('enlaces de los correos de acceso', () => {
  it('llevan al dominio público, no a la dirección interna del contenedor', async () => {
    expect(await visit('?code=x&next=/reset-password')).toBe(
      'https://app.ejemplo.com/reset-password',
    );
    expect(await visit('?code=x')).toBe('https://app.ejemplo.com/app');
  });

  it('un enlace vencido o sin código vuelve al inicio de sesión del dominio público', async () => {
    exchange.mockResolvedValue({ error: { message: 'expired' } });
    expect(await visit('?code=x')).toMatch(/^https:\/\/app\.ejemplo\.com\/login\?error=/);
    expect(await visit('')).toMatch(/^https:\/\/app\.ejemplo\.com\/login\?error=/);
  });

  it('no acepta como destino un sitio ajeno', async () => {
    for (const next of [
      'https://malo.com',
      '//malo.com',
      '/\\malo.com',
      '@malo.com',
      '.malo.com',
      '/\t/malo.com',
    ]) {
      expect(await visit(`?code=x&next=${encodeURIComponent(next)}`)).toBe(
        'https://app.ejemplo.com/app',
      );
    }
  });

  it('acepta rutas propias con parámetros', () => {
    expect(safePath('/portal/dashboard?mes=1')).toBe('/portal/dashboard?mes=1');
    expect(safePath(null, '/login')).toBe('/login');
  });
});
