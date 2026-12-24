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

const mockInsertSelect = { single: vi.fn() };
const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn(),
  rpc: vi.fn(),
};

type CatalogItem = { id: string; label: string; behavior: string | null } | null;
const resolveCatalogItemMock = vi.fn<(...args: unknown[]) => Promise<CatalogItem>>();
vi.mock('@/lib/catalogs/queries', () => ({
  resolveCatalogItem: (...args: unknown[]) => resolveCatalogItemMock(...args),
}));

const KIND_ID = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { createSpaceAction, inviteMemberAction, acceptInviteAction, leaveSpaceAction } = await import(
  './actions'
);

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
  mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
  resolveCatalogItemMock.mockResolvedValue({ id: KIND_ID, label: 'Familia', behavior: 'family' });
});

describe('createSpaceAction', () => {
  it('rechaza un nombre vacío antes de llamar a Supabase', async () => {
    const url = await captureRedirect(() =>
      createSpaceAction(formData({ name: '', kind_id: KIND_ID })),
    );
    expect(url).toContain('/app/espacios/nuevo?error=');
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  it('un tipo que no existe, es de otro o es de otra lista vuelve al formulario sin guardar', async () => {
    resolveCatalogItemMock.mockResolvedValue(null);
    const url = await captureRedirect(() =>
      createSpaceAction(formData({ name: 'Familia Pérez', kind_id: KIND_ID })),
    );
    expect(url).toContain('/app/espacios/nuevo?error=');
    expect(decodeURIComponent(url)).toContain('tipo de espacio');
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  it('sin elegir tipo no se guarda ni se consulta el catálogo', async () => {
    const url = await captureRedirect(() => createSpaceAction(formData({ name: 'Familia Pérez' })));
    expect(url).toContain('/app/espacios/nuevo?error=');
    expect(resolveCatalogItemMock).not.toHaveBeenCalled();
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  it('crea el espacio y une al creador como owner activo', async () => {
    mockInsertSelect.single.mockResolvedValue({ data: { id: 'space-1' }, error: null });
    const insertMembers = vi.fn().mockResolvedValue({ error: null });
    const insertSpace = vi.fn(() => ({ select: () => mockInsertSelect }));
    mockSupabase.from.mockImplementation((table: string) => {
      if (table === 'collab_spaces') {
        return { insert: insertSpace };
      }
      return { insert: insertMembers };
    });

    const url = await captureRedirect(() =>
      createSpaceAction(formData({ name: 'Familia Pérez', kind_id: KIND_ID })),
    );

    expect(resolveCatalogItemMock).toHaveBeenCalledWith(mockSupabase, 'space_kind', KIND_ID);
    expect(insertSpace).toHaveBeenCalledWith({
      owner_id: 'u1',
      name: 'Familia Pérez',
      kind: 'family',
      kind_id: KIND_ID,
    });
    expect(insertMembers).toHaveBeenCalledWith(
      expect.objectContaining({ space_id: 'space-1', user_id: 'u1', role: 'owner', status: 'active' }),
    );
    expect(url).toContain('/app/espacios/space-1?message=');
  });
});

describe('createSpaceAction: el tipo del catálogo manda', () => {
  it('un valor interno escrito a mano en el formulario no cuenta', async () => {
    mockInsertSelect.single.mockResolvedValue({ data: { id: 'space-2' }, error: null });
    const insertSpace = vi.fn(() => ({ select: () => mockInsertSelect }));
    mockSupabase.from.mockImplementation((table: string) =>
      table === 'collab_spaces' ? { insert: insertSpace } : { insert: vi.fn().mockResolvedValue({ error: null }) },
    );
    await captureRedirect(() =>
      createSpaceAction(formData({ name: 'Familia Pérez', kind_id: KIND_ID, kind: 'business' })),
    );
    expect(insertSpace).toHaveBeenCalledWith(expect.objectContaining({ kind: 'family', kind_id: KIND_ID }));
  });
});

describe('inviteMemberAction', () => {
  it('rechaza un correo inválido antes de llamar a Supabase', async () => {
    const url = await captureRedirect(() =>
      inviteMemberAction(formData({ spaceId: '11111111-1111-1111-1111-111111111111', email: 'invalido' })),
    );
    expect(url).toContain('?error=');
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  it('traduce el error de invitación duplicada', async () => {
    mockSupabase.from.mockReturnValue({
      insert: vi.fn().mockResolvedValue({
        error: { message: 'duplicate key value violates unique constraint "collab_members_space_id_invited_email_key"' },
      }),
    });

    const url = await captureRedirect(() =>
      inviteMemberAction(
        formData({ spaceId: '11111111-1111-1111-1111-111111111111', email: 'amigo@test.com' }),
      ),
    );

    expect(decodeURIComponent(url)).toContain('Ya invitaste a esa persona a este espacio.');
  });

  it('invita exitosamente y redirige al detalle del espacio', async () => {
    mockSupabase.from.mockReturnValue({ insert: vi.fn().mockResolvedValue({ error: null }) });

    const url = await captureRedirect(() =>
      inviteMemberAction(
        formData({ spaceId: '11111111-1111-1111-1111-111111111111', email: 'amigo@test.com' }),
      ),
    );

    expect(url).toContain('/app/espacios/11111111-1111-1111-1111-111111111111?message=');
  });
});

describe('acceptInviteAction', () => {
  it('llama al RPC accept_collab_invite y redirige a /app/espacios', async () => {
    mockSupabase.rpc.mockResolvedValue({ error: null });

    const url = await captureRedirect(() => acceptInviteAction(formData({ memberId: 'member-1' })));

    expect(mockSupabase.rpc).toHaveBeenCalledWith('accept_collab_invite', { p_member_id: 'member-1' });
    expect(url).toContain('/app/espacios?message=');
  });

  it('redirige con el error si el RPC falla', async () => {
    mockSupabase.rpc.mockResolvedValue({ error: { message: 'Invitación no encontrada o ya no es válida.' } });

    const url = await captureRedirect(() => acceptInviteAction(formData({ memberId: 'member-1' })));

    expect(url).toContain('/app/espacios?error=');
  });
});

describe('leaveSpaceAction', () => {
  it('llama al RPC leave_collab_space con el espacio correcto', async () => {
    mockSupabase.rpc.mockResolvedValue({ error: null });

    const url = await captureRedirect(() => leaveSpaceAction(formData({ spaceId: 'space-1' })));

    expect(mockSupabase.rpc).toHaveBeenCalledWith('leave_collab_space', { p_space_id: 'space-1' });
    expect(url).toContain('/app/espacios?message=');
  });
});
