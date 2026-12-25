import { afterEach, describe, expect, it, vi } from 'vitest';
import { isLeakedPassword } from './leaked-password';

// SHA-1 de «password»: 5BAA6 1E4C9B93F3F0682250B6CF8331B7EE68FD8.
const REST = '1E4C9B93F3F0682250B6CF8331B7EE68FD8';

function answer(body: string, ok = true) {
  const fetch = vi.fn(async (..._args: unknown[]) => ({ ok, status: ok ? 200 : 503, text: async () => body }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('contraseñas filtradas', () => {
  it('la reconoce y solo envía el comienzo de la huella', async () => {
    const fetch = answer(`0000000000000000000000000000000000A:3\r\n${REST}:52000\r\n`);
    expect(await isLeakedPassword('password')).toBe(true);
    expect(fetch.mock.calls[0]![0]).toBe('https://api.pwnedpasswords.com/range/5BAA6');
    expect(JSON.stringify(fetch.mock.calls[0])).not.toContain(REST);
  });

  it('no cuenta las entradas de relleno ni las de otras claves', async () => {
    answer(`${REST}:0\r\n0000000000000000000000000000000000A:3`);
    expect(await isLeakedPassword('password')).toBe(false);
  });

  it('si el servicio falla, deja pasar', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    answer('', false);
    expect(await isLeakedPassword('password')).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('sin red'))));
    expect(await isLeakedPassword('password')).toBe(false);
  });
});
