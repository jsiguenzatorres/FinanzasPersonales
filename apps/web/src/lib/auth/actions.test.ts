import { describe, it, expect, vi, beforeEach } from 'vitest';

class RedirectSignal extends Error {
  constructor(public url: string) {
    super(`REDIRECT:${url}`);
  }
}

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new RedirectSignal(url);
  }),
}));

const mockSupabase = {
  auth: {
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
  },
};

const recordAcceptance = vi.fn(async (..._args: unknown[]) => true);
vi.mock('@/lib/legal/acceptance', () => ({ recordAcceptance: (...args: unknown[]) => recordAcceptance(...args) }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => ({}) }));

const isLeakedPassword = vi.fn(async (..._args: unknown[]) => false);
vi.mock('./leaked-password', () => ({
  LEAKED_PASSWORD: 'Contraseña filtrada',
  isLeakedPassword: (...args: unknown[]) => isLeakedPassword(...args),
}));

const legalInfo = vi.fn((): object | null => null);
vi.mock('@/lib/legal/info', () => ({ legalInfo: () => legalInfo() }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { signInAction, signUpAction, signOutAction, requestPasswordResetAction, updatePasswordAction } =
  await import('./actions');

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

async function captureRedirect(fn: () => Promise<void>): Promise<string> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof RedirectSignal) return err.url;
    throw err;
  }
  throw new Error('Se esperaba un redirect y no ocurrió');
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('signInAction', () => {
  it('rechaza credenciales con formato inválido antes de llamar a Supabase', async () => {
    const url = await captureRedirect(() =>
      signInAction(formData({ email: 'no-es-un-correo', password: '123' })),
    );
    expect(url).toContain('/login?error=');
    expect(mockSupabase.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('traduce el error de Supabase a un mensaje en español', async () => {
    mockSupabase.auth.signInWithPassword.mockResolvedValue({
      error: { message: 'Invalid login credentials' },
    });

    const url = await captureRedirect(() =>
      signInAction(formData({ email: 'user@test.com', password: 'password123' })),
    );

    expect(url).toContain('/login?error=');
    expect(decodeURIComponent(url)).toContain('Correo o contraseña incorrectos');
  });

  it('pide el código a quien activó la verificación en dos pasos', async () => {
    const access_token = `x.${Buffer.from(JSON.stringify({ aal: 'aal1' })).toString('base64url')}.x`;
    mockSupabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: { factors: [{ status: 'verified' }] }, session: { access_token } },
      error: null,
    });

    const url = await captureRedirect(() =>
      signInAction(formData({ email: 'user@test.com', password: 'password123' })),
    );

    expect(url).toBe('/verificar?next=/app');
  });

  it('redirige a /app cuando el login es exitoso', async () => {
    mockSupabase.auth.signInWithPassword.mockResolvedValue({ data: { user: {}, session: {} }, error: null });

    const url = await captureRedirect(() =>
      signInAction(formData({ email: 'user@test.com', password: 'password123' })),
    );

    expect(url).toBe('/app');
    expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'user@test.com',
      password: 'password123',
    });
  });
});

describe('signUpAction', () => {
  const signUpFields = { email: 'user@test.com', password: 'password123', displayName: 'Juan' };

  it('con los textos publicados, no crea la cuenta sin aceptarlos', async () => {
    legalInfo.mockReturnValueOnce({});
    const url = await captureRedirect(() => signUpAction(formData(signUpFields)));
    expect(decodeURIComponent(url)).toContain('acepta los términos');
    expect(mockSupabase.auth.signUp).not.toHaveBeenCalled();
  });

  it('guarda la aceptación y la elección sobre la IA', async () => {
    legalInfo.mockReturnValueOnce({});
    mockSupabase.auth.signUp.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    await captureRedirect(() => signUpAction(formData({ ...signUpFields, acceptLegal: 'on' })));
    expect(recordAcceptance).toHaveBeenCalledWith(expect.anything(), 'u1', false);
  });

  it('rechaza una contraseña demasiado corta antes de llamar a Supabase', async () => {
    const url = await captureRedirect(() =>
      signUpAction(formData({ email: 'user@test.com', password: '123', displayName: 'Juan' })),
    );
    expect(url).toContain('/signup?error=');
    expect(mockSupabase.auth.signUp).not.toHaveBeenCalled();
  });

  it('rechaza un correo con formato inválido antes de llamar a Supabase', async () => {
    const url = await captureRedirect(() =>
      signUpAction(formData({ email: 'invalido', password: 'password123', displayName: 'Juan' })),
    );
    expect(url).toContain('/signup?error=');
    expect(mockSupabase.auth.signUp).not.toHaveBeenCalled();
  });

  it('crea la cuenta con display_name y redirige a login con el mensaje de confirmación', async () => {
    mockSupabase.auth.signUp.mockResolvedValue({ error: null });

    const url = await captureRedirect(() =>
      signUpAction(formData({ email: 'user@test.com', password: 'password123', displayName: 'Juan Pérez' })),
    );

    expect(url).toBe('/login?registro=1');
    expect(mockSupabase.auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'user@test.com',
        password: 'password123',
        options: expect.objectContaining({ data: { display_name: 'Juan Pérez' } }),
      }),
    );
  });

  it('responde igual si el correo ya tenía cuenta: no revela quién está registrado', async () => {
    mockSupabase.auth.signUp.mockResolvedValue({
      data: { user: { id: 'falso', identities: [] }, session: null },
      error: null,
    });
    const url = await captureRedirect(() => signUpAction(formData(signUpFields)));
    expect(url).toBe('/login?registro=1');
  });
});

describe('signOutAction', () => {
  it('cierra la sesión en Supabase y redirige a /login', async () => {
    mockSupabase.auth.signOut.mockResolvedValue({ error: null });

    const url = await captureRedirect(() => signOutAction());

    expect(mockSupabase.auth.signOut).toHaveBeenCalled();
    expect(url).toBe('/login');
  });
});

describe('requestPasswordResetAction', () => {
  it('rechaza un correo con formato inválido antes de llamar a Supabase', async () => {
    const url = await captureRedirect(() => requestPasswordResetAction(formData({ email: 'invalido' })));
    expect(url).toContain('/forgot-password?error=');
    expect(mockSupabase.auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('siempre redirige al mismo mensaje, exista o no la cuenta', async () => {
    mockSupabase.auth.resetPasswordForEmail.mockResolvedValue({ error: null });

    const url = await captureRedirect(() =>
      requestPasswordResetAction(formData({ email: 'user@test.com' })),
    );

    expect(url).toContain('/forgot-password?message=');
    expect(mockSupabase.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      'user@test.com',
      expect.objectContaining({ redirectTo: expect.stringContaining('/auth/callback?next=/reset-password') }),
    );
  });
});

describe('updatePasswordAction', () => {
  it('rechaza contraseñas que no coinciden antes de llamar a Supabase', async () => {
    const url = await captureRedirect(() =>
      updatePasswordAction(formData({ password: 'password123', confirmPassword: 'otraClave123' })),
    );
    expect(url).toContain('/reset-password?error=');
    expect(mockSupabase.auth.updateUser).not.toHaveBeenCalled();
  });

  it('no guarda una contraseña filtrada, ni al cambiarla ni al registrarse', async () => {
    isLeakedPassword.mockResolvedValue(true);
    mockSupabase.auth.updateUser.mockClear();
    mockSupabase.auth.signUp.mockClear();

    const change = await captureRedirect(() =>
      updatePasswordAction(formData({ password: 'password123', confirmPassword: 'password123' })),
    );
    const signup = await captureRedirect(() =>
      signUpAction(formData({ email: 'persona@ejemplo.com', password: 'password123', displayName: 'Persona' })),
    );
    isLeakedPassword.mockResolvedValue(false);

    expect(decodeURIComponent(change)).toBe('/reset-password?error=Contraseña filtrada');
    expect(decodeURIComponent(signup)).toBe('/signup?error=Contraseña filtrada');
    expect(mockSupabase.auth.updateUser).not.toHaveBeenCalled();
    expect(mockSupabase.auth.signUp).not.toHaveBeenCalled();
  });

  it('actualiza la contraseña y redirige a /app por defecto', async () => {
    mockSupabase.auth.updateUser.mockResolvedValue({ error: null });

    const url = await captureRedirect(() =>
      updatePasswordAction(formData({ password: 'password123', confirmPassword: 'password123' })),
    );

    expect(mockSupabase.auth.updateUser).toHaveBeenCalledWith({ password: 'password123' });
    expect(url).toContain('/app?message=');
  });

  it('respeta redirect_to=/app/perfil cuando se cambia la contraseña desde el perfil', async () => {
    mockSupabase.auth.updateUser.mockResolvedValue({ error: null });

    const url = await captureRedirect(() =>
      updatePasswordAction(
        formData({ password: 'password123', confirmPassword: 'password123', redirect_to: '/app/perfil' }),
      ),
    );

    expect(url).toContain('/app/perfil?message=');
  });
});
