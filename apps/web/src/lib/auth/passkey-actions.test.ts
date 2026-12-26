import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  finishPasskeyRegistrationAction,
  finishPasskeySignInAction,
  removePasskeyAction,
  startPasskeyRegistrationAction,
  startPasskeySignInAction,
  type PasskeyAnswer,
} from './passkey-actions';
import { forgetPasskeysEnabled, passkeysEnabled } from './passkeys';

const token = (aal: string) => `x.${btoa(JSON.stringify({ aal }))}.x`;
const enrolled = [{ status: 'verified' }];

const state = vi.hoisted(() => ({
  user: null as null | { email: string; factors?: { status: string }[] },
  aal: 'aal1',
  password: 'correcta',
}));
const passkey = vi.hoisted(() => ({
  startAuthentication: vi.fn(),
  verifyAuthentication: vi.fn(),
  startRegistration: vi.fn(),
  verifyRegistration: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`→ ${decodeURIComponent(url)}`);
  },
}));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: async ({ password }: { password: string }) => ({
        error: password === state.password ? null : { message: 'Invalid login credentials' },
      }),
    },
  }),
}));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: state.user } }),
      getSession: async () => ({ data: { session: { access_token: token(state.aal) } } }),
      passkey,
    },
  }),
}));

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const answer: PasskeyAnswer = {
  challengeId: 'reto',
  credential: {
    id: 'a',
    rawId: 'a',
    type: 'public-key',
    response: { signature: 'x' },
    clientExtensionResults: {},
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  state.user = { email: 'persona@ejemplo.com' };
  state.aal = 'aal1';
  const started = { data: { challenge_id: 'reto', options: { challenge: 'AQ' } }, error: null };
  passkey.startAuthentication.mockResolvedValue(started);
  passkey.startRegistration.mockResolvedValue(started);
  passkey.verifyRegistration.mockResolvedValue({ data: {}, error: null });
  passkey.delete.mockResolvedValue({ data: null, error: null });
});

describe('entrar con huella o rostro', () => {
  it('reenvía la respuesta del CAPTCHA y explica su rechazo', async () => {
    await startPasskeySignInAction(form({ 'cf-turnstile-response': 'casilla' }));
    expect(passkey.startAuthentication).toHaveBeenCalledWith({
      options: { captchaToken: 'casilla' },
    });
    passkey.startAuthentication.mockResolvedValue({
      data: null,
      error: { message: 'captcha protection: request disallowed' },
    });
    expect(await startPasskeySignInAction(form({}))).toMatchObject({
      ok: false,
      error: expect.stringContaining('robot'),
    });
  });

  it('abre la app, pero a quien tiene dos pasos todavía le pide el código', async () => {
    const session = { access_token: token('aal1') };
    passkey.verifyAuthentication.mockResolvedValue({ data: { user: {}, session }, error: null });
    await expect(finishPasskeySignInAction(answer)).rejects.toThrow('→ /app');

    passkey.verifyAuthentication.mockResolvedValue({
      data: { user: { factors: enrolled }, session },
      error: null,
    });
    await expect(finishPasskeySignInAction(answer)).rejects.toThrow('→ /verificar?next=/app');
  });

  it('no abre nada si Supabase la rechaza o la respuesta no tiene forma', async () => {
    passkey.verifyAuthentication.mockResolvedValue({
      data: null,
      error: { code: 'webauthn_credential_not_found', message: 'x' },
    });
    expect(await finishPasskeySignInAction(answer)).toMatchObject({
      ok: false,
      error: expect.stringContaining('ya no está agregado'),
    });
    passkey.verifyAuthentication.mockClear();
    expect(await finishPasskeySignInAction({ challengeId: 'x' } as never)).toMatchObject({
      ok: false,
    });
    expect(passkey.verifyAuthentication).not.toHaveBeenCalled();
  });
});

describe('agregar y quitar dispositivos', () => {
  it('sin la contraseña correcta no se pide nada a Supabase', async () => {
    expect(await startPasskeyRegistrationAction(form({ password: 'otra' }))).toEqual({
      ok: false,
      error: 'La contraseña no es correcta.',
    });
    expect(passkey.startRegistration).not.toHaveBeenCalled();
    expect(await startPasskeyRegistrationAction(form({ password: 'correcta' }))).toMatchObject({
      ok: true,
      challengeId: 'reto',
    });
    expect(await finishPasskeyRegistrationAction(answer)).toEqual({ ok: true });
  });

  it('sin sesión, o sin el código de los dos pasos, ninguna acción responde', async () => {
    const all = [
      () => startPasskeyRegistrationAction(form({ password: 'correcta' })),
      () => finishPasskeyRegistrationAction(answer),
      () => removePasskeyAction('1'),
    ];
    state.user = null;
    for (const action of all) await expect(action()).rejects.toThrow('→ /login');
    state.user = { email: 'persona@ejemplo.com', factors: enrolled };
    for (const action of all) await expect(action()).rejects.toThrow('→ /verificar');
    for (const call of [passkey.startRegistration, passkey.verifyRegistration, passkey.delete]) {
      expect(call).not.toHaveBeenCalled();
    }
    state.aal = 'aal2';
    expect(await removePasskeyAction('1')).toEqual({ ok: true });
  });
});

describe('saber si está encendido', () => {
  const reply = (body: unknown, ok = true) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body })),
    );

  it('lo lee de Supabase, lo recuerda unos minutos y ante un fallo conserva lo último', async () => {
    forgetPasskeysEnabled();
    reply({}, false);
    expect(await passkeysEnabled(0)).toBe(false);
    reply({ passkeys_enabled: true });
    expect(await passkeysEnabled(30_000)).toBe(false);
    expect(await passkeysEnabled(61_000)).toBe(true);
    reply({}, false);
    expect(await passkeysEnabled(400_000)).toBe(true);
    reply({ passkeys_enabled: false });
    expect(await passkeysEnabled(500_000)).toBe(false);
    vi.unstubAllGlobals();
  });
});
