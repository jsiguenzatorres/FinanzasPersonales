import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPTCHA_FIELD, captchaSiteKey, captchaToken, isCaptchaError } from './config';

afterEach(() => vi.unstubAllEnvs());

describe('captcha', () => {
  it('está apagado sin clave del sitio', () => {
    vi.stubEnv('TURNSTILE_SITE_KEY', '  ');
    expect(captchaSiteKey()).toBeNull();
  });

  it('se enciende con la clave del sitio', () => {
    vi.stubEnv('TURNSTILE_SITE_KEY', ' clave-publica ');
    expect(captchaSiteKey()).toBe('clave-publica');
  });

  it('toma la respuesta del formulario solo si viene', () => {
    const form = new FormData();
    expect(captchaToken(form)).toBeUndefined();
    form.set(CAPTCHA_FIELD, '');
    expect(captchaToken(form)).toBeUndefined();
    form.set(CAPTCHA_FIELD, 'respuesta');
    expect(captchaToken(form)).toBe('respuesta');
  });

  it('reconoce el rechazo de Supabase', () => {
    expect(isCaptchaError('captcha protection: request disallowed (timeout-or-duplicate)')).toBe(true);
    expect(isCaptchaError('Invalid login credentials')).toBe(false);
  });
});
