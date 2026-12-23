import { describe, expect, it } from 'vitest';
import { clientIpFromHeaders, createRateLimiter } from './rate-limit';

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('createRateLimiter', () => {
  it('permite hasta el máximo y bloquea el siguiente intento', () => {
    const c = clock();
    const limiter = createRateLimiter({ max: 3, windowMs: 60_000, now: c.now });

    expect([1, 2, 3].map(() => limiter.hit('a').allowed)).toEqual([true, true, true]);
    expect(limiter.hit('a').allowed).toBe(false);
  });

  it('dice cuánto falta para que se libere un intento', () => {
    const c = clock();
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000, now: c.now });

    limiter.hit('a');
    c.advance(20_000);

    expect(limiter.hit('a')).toEqual({ allowed: false, retryAfterMs: 40_000 });
  });

  it('vuelve a permitir cuando pasa la ventana', () => {
    const c = clock();
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000, now: c.now });

    limiter.hit('a');
    expect(limiter.hit('a').allowed).toBe(false);
    c.advance(60_000);

    expect(limiter.hit('a').allowed).toBe(true);
  });

  it('los intentos bloqueados no alargan el castigo', () => {
    const c = clock();
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000, now: c.now });

    limiter.hit('a');
    for (let i = 0; i < 10; i++) {
      c.advance(1_000);
      limiter.hit('a');
    }
    c.advance(50_000);

    expect(limiter.hit('a').allowed).toBe(true);
  });

  it('cada clave lleva su propia cuenta', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000 });
    expect(limiter.hit('a').allowed).toBe(true);
    expect(limiter.hit('a').allowed).toBe(false);
    expect(limiter.hit('b').allowed).toBe(true);
  });

  it('reset deja todo en cero', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000 });
    limiter.hit('a');
    limiter.reset();
    expect(limiter.hit('a').allowed).toBe(true);
  });
});

describe('clientIpFromHeaders', () => {
  it('prefiere X-Real-IP', () => {
    const h = new Headers({ 'x-real-ip': '203.0.113.9', 'x-forwarded-for': '1.1.1.1, 2.2.2.2' });
    expect(clientIpFromHeaders(h)).toBe('203.0.113.9');
  });

  it('sin X-Real-IP usa la ÚLTIMA entrada de X-Forwarded-For (la que puso el proxy, no el cliente)', () => {
    const h = new Headers({ 'x-forwarded-for': '6.6.6.6, 203.0.113.9' });
    expect(clientIpFromHeaders(h)).toBe('203.0.113.9');
  });

  it('devuelve null si no hay ninguna', () => {
    expect(clientIpFromHeaders(new Headers())).toBeNull();
  });
});
