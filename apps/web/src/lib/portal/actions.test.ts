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

const requestHeaders = new Headers({ 'x-real-ip': '203.0.113.9' });
vi.mock('next/headers', () => ({
  headers: vi.fn(() => Promise.resolve(requestHeaders)),
}));

const mockSupabase = {
  auth: {
    getUser: vi.fn(),
    signInWithOtp: vi.fn(),
    signOut: vi.fn(),
  },
};

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const profile = vi.fn();
const rpc = vi.fn();
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: profile }) }) }),
    rpc,
  }),
}));

const isRegisteredDebtorEmail = vi.fn();
vi.mock('@/lib/portal/debtor', () => ({
  isRegisteredDebtorEmail: (email: string) => isRegisteredDebtorEmail(email),
}));

const { deletePortalAccessAction, requestPortalAccessAction, portalSignOutAction } = await import('./actions');
const { resetPortalAccessLimits } = await import('./rate-limit');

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

function request(email: string) {
  return captureRedirect(() => requestPortalAccessAction(formData({ email })));
}

beforeEach(() => {
  vi.clearAllMocks();
  resetPortalAccessLimits();
  requestHeaders.set('x-real-ip', '203.0.113.9');
  isRegisteredDebtorEmail.mockResolvedValue(true);
  mockSupabase.auth.signInWithOtp.mockResolvedValue({ error: null });
});

describe('requestPortalAccessAction', () => {
  it('rechaza un correo inválido antes de consultar o llamar a Supabase', async () => {
    const url = await request('invalido');
    expect(url).toContain('/portal?error=');
    expect(isRegisteredDebtorEmail).not.toHaveBeenCalled();
    expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('a un deudor registrado le marca la sesión como portal_guest y envía el enlace', async () => {
    const url = await request('deudor@test.com');

    expect(isRegisteredDebtorEmail).toHaveBeenCalledWith('deudor@test.com');
    expect(mockSupabase.auth.signInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'deudor@test.com',
        options: expect.objectContaining({
          shouldCreateUser: true,
          data: { portal_guest: true },
          emailRedirectTo: expect.stringContaining('/auth/callback?next=/portal/dashboard'),
        }),
      }),
    );
    expect(url).toContain('/portal?message=');
  });

  it('normaliza el correo (mayúsculas y espacios) antes de buscarlo', async () => {
    await request('  Deudor@Test.COM ');
    expect(isRegisteredDebtorEmail).toHaveBeenCalledWith('deudor@test.com');
  });

  it('un correo que NO es deudor no recibe enlace ni se le crea cuenta', async () => {
    isRegisteredDebtorEmail.mockResolvedValue(false);

    await request('cualquiera@test.com');

    expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('responde exactamente igual para un deudor y para quien no lo es (sin enumeración)', async () => {
    isRegisteredDebtorEmail.mockResolvedValue(true);
    const forDebtor = await request('deudor@test.com');

    isRegisteredDebtorEmail.mockResolvedValue(false);
    const forStranger = await request('otro@test.com');

    expect(forStranger).toBe(forDebtor);
    expect(forDebtor).toContain('/portal?message=');
  });

  it('si Supabase falla al enviar, tampoco lo delata: mismo mensaje y queda en el registro', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockSupabase.auth.signInWithOtp.mockResolvedValue({ error: { message: 'rate limit' } });

    const failed = await request('deudor@test.com');
    isRegisteredDebtorEmail.mockResolvedValue(false);
    const notDebtor = await request('otro@test.com');

    expect(failed).toBe(notDebtor);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('[portal]'), 'rate limit');
    consoleError.mockRestore();
  });

  it('si no se puede comprobar si es deudor, avisa del error y no envía nada', async () => {
    isRegisteredDebtorEmail.mockResolvedValue(null);

    const url = await request('deudor@test.com');

    expect(url).toContain('/portal?error=');
    expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('limita a 3 intentos por hora para un mismo correo, sin consultar la base al excederlo', async () => {
    for (let i = 0; i < 3; i++) {
      expect(await request('deudor@test.com')).toContain('/portal?message=');
    }
    isRegisteredDebtorEmail.mockClear();
    mockSupabase.auth.signInWithOtp.mockClear();

    const url = await request('deudor@test.com');

    expect(url).toContain('/portal?error=');
    expect(isRegisteredDebtorEmail).not.toHaveBeenCalled();
    expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('el límite de un correo no afecta a otros', async () => {
    for (let i = 0; i < 3; i++) await request('uno@test.com');
    expect(await request('dos@test.com')).toContain('/portal?message=');
  });

  it('limita a 15 intentos por hora desde una misma IP, aunque cambien los correos', async () => {
    for (let i = 0; i < 15; i++) {
      expect(await request(`persona${i}@test.com`)).toContain('/portal?message=');
    }
    expect(await request('persona16@test.com')).toContain('/portal?error=');

    requestHeaders.set('x-real-ip', '198.51.100.7');
    expect(await request('persona17@test.com')).toContain('/portal?message=');
  });

  it('sin IP conocida solo aplica el límite por correo', async () => {
    requestHeaders.delete('x-real-ip');
    for (let i = 0; i < 20; i++) {
      expect(await request(`persona${i}@test.com`)).toContain('/portal?message=');
    }
  });
});

describe('portalSignOutAction', () => {
  it('cierra sesión y redirige a /portal', async () => {
    mockSupabase.auth.signOut.mockResolvedValue({ error: null });

    const url = await captureRedirect(() => portalSignOutAction());

    expect(mockSupabase.auth.signOut).toHaveBeenCalled();
    expect(url).toBe('/portal');
  });
});

describe('deletePortalAccessAction', () => {
  beforeEach(() => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'g1' } } });
    profile.mockResolvedValue({ data: null, error: null });
    rpc.mockResolvedValue({ error: null });
  });

  it('elimina el acceso de quien tiene la sesión y la cierra', async () => {
    expect(await captureRedirect(deletePortalAccessAction)).toContain('/portal?message=');
    expect(rpc).toHaveBeenCalledWith('delete_account', { p_user_id: 'g1' });
    expect(mockSupabase.auth.signOut).toHaveBeenCalled();
  });

  it('a quien también tiene cuenta en la app no le borra nada: lo lleva a donde se pide la contraseña', async () => {
    profile.mockResolvedValue({ data: { id: 'g1' }, error: null });
    expect(await captureRedirect(deletePortalAccessAction)).toBe('/app/configuracion/eliminar-cuenta');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('si no se sabe si tiene cuenta, no borra', async () => {
    profile.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect(await captureRedirect(deletePortalAccessAction)).toContain('/portal/dashboard?error=');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('sin sesión vuelve al portal, y si la base falla no cierra la sesión', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValue({ error: { message: 'x' } });
    expect(await captureRedirect(deletePortalAccessAction)).toContain('/portal/dashboard?error=');
    expect(mockSupabase.auth.signOut).not.toHaveBeenCalled();
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null } });
    expect(await captureRedirect(deletePortalAccessAction)).toBe('/portal');
    consoleError.mockRestore();
  });
});
