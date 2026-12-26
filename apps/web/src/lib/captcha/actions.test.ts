import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signInAction, requestPasswordResetAction } from '@/lib/auth/actions';
import { requestPortalAccessAction } from '@/lib/portal/actions';
import { resetPortalAccessLimits } from '@/lib/portal/rate-limit';
import { isRegisteredDebtorEmail } from '@/lib/portal/debtor';
import { CAPTCHA_FAILED, CAPTCHA_FIELD } from './config';

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  signInWithOtp: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth }) }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => ({}) }));
vi.mock('@/lib/portal/debtor', () => ({ isRegisteredDebtorEmail: vi.fn() }));

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const rejected = { message: 'captcha protection: request disallowed (timeout-or-duplicate)' };
const to = (path: string, message: string) => `redirect:${path}?error=${encodeURIComponent(message)}`;

beforeEach(() => {
  vi.clearAllMocks();
  resetPortalAccessLimits();
});
afterEach(() => vi.unstubAllEnvs());

describe('CAPTCHA en las acciones públicas', () => {
  it('inicia sesión con la respuesta de la casilla y explica el rechazo', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: rejected });
    const data = form({ email: 'persona@ejemplo.com', password: 'clave-de-prueba', [CAPTCHA_FIELD]: 'respuesta' });

    await expect(signInAction(data)).rejects.toThrow(to('/login', CAPTCHA_FAILED));
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'persona@ejemplo.com',
      password: 'clave-de-prueba',
      options: { captchaToken: 'respuesta' },
    });
  });

  it('no dice que envió el enlace de recuperación si la casilla se rechazó', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: rejected });

    await expect(requestPasswordResetAction(form({ email: 'persona@ejemplo.com' }))).rejects.toThrow(
      to('/forgot-password', CAPTCHA_FAILED),
    );
  });

  it('en el portal, pide la casilla a todos antes de mirar si el correo es de un deudor', async () => {
    vi.stubEnv('TURNSTILE_SITE_KEY', 'clave-publica');

    await expect(requestPortalAccessAction(form({ email: 'persona@ejemplo.com' }))).rejects.toThrow(
      to('/portal', CAPTCHA_FAILED),
    );
    expect(isRegisteredDebtorEmail).not.toHaveBeenCalled();
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });
});
