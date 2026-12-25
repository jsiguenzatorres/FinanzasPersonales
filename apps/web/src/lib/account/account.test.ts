import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteUserFiles } from './files';
import { purgeAuditLog } from './retention';

const state = vi.hoisted(() => ({
  user: null as null | { id: string; email: string; factors?: { status: string }[] },
  aal: 'aal1',
  passwordOk: true,
  superadmin: false,
  rpcError: null as null | { message: string },
  files: {} as Record<string, string[]>,
  removeFails: false,
  log: [] as string[],
}));

const token = () => `x.${btoa(JSON.stringify({ aal: state.aal }))}.x`;
const storage = {
  from: (bucket: string) => ({
    list: async (_folder: string, { limit }: { limit: number }) => ({
      data: (state.files[bucket] ?? []).slice(0, limit).map((name) => ({ name })),
      error: null,
    }),
    remove: async (paths: string[]) => {
      if (state.removeFails) return { data: [], error: null };
      const names = paths.map((p) => p.split('/')[1]!);
      state.files[bucket] = state.files[bucket]!.filter((n) => !names.includes(n));
      state.log.push(`archivos:${bucket}:${paths.length}`);
      return { data: names, error: null };
    },
  }),
};

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`→ ${decodeURIComponent(url)}`);
  },
}));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { signInWithPassword: async () => ({ error: state.passwordOk ? null : { message: 'no' } }) },
  }),
}));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: state.user } }),
      getSession: async () => ({ data: { session: { access_token: token() } } }),
      signOut: async () => void state.log.push('salir'),
    },
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => ({
    storage,
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: { is_superadmin: state.superadmin }, error: null }) }) }),
    }),
    rpc: async (name: string, args: { p_user_id: string }) => {
      state.log.push(`${name}:${args.p_user_id}`);
      return { error: state.rpcError };
    },
  }),
}));

const { deleteAccountAction } = await import('./delete');
const submit = (confirm = 'eliminar') => {
  const form = new FormData();
  form.set('confirm', confirm);
  form.set('password', 'clave-de-prueba');
  return deleteAccountAction(form);
};

beforeEach(() => {
  Object.assign(state, {
    user: { id: 'u1', email: 'persona@ejemplo.com' },
    aal: 'aal1',
    passwordOk: true,
    superadmin: false,
    rpcError: null,
    files: { receipts: ['a.jpg'], attachments: [] },
    removeFails: false,
    log: [],
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('deleteAccountAction', () => {
  it('borra primero los archivos, luego la cuenta, y cierra la sesión', async () => {
    await expect(submit()).rejects.toThrow('/login?message=Tu cuenta y tus datos se eliminaron.');
    expect(state.log).toEqual(['archivos:receipts:1', 'delete_account:u1', 'salir']);
  });

  it.each([
    ['sin sesión', () => (state.user = null), '/login'],
    ['sin escribir la palabra', () => {}, 'Escribe ELIMINAR', 'sí'],
    ['con otra contraseña', () => (state.passwordOk = false), 'La contraseña no es correcta'],
    ['sin el segundo paso', () => (state.user!.factors = [{ status: 'verified' }]), '/verificar'],
    ['si es administrador', () => (state.superadmin = true), 'administrador'],
  ])('%s no borra nada', async (_name, arrange, target, word?: string) => {
    arrange();
    await expect(submit(word)).rejects.toThrow(target);
    expect(state.log).toEqual([]);
  });

  it('si un archivo no se puede borrar, la cuenta sigue', async () => {
    state.removeFails = true;
    await expect(submit()).rejects.toThrow('No se pudo eliminar por completo');
    expect(state.log).toEqual([]);
  });

  it('si la base falla, avisa y no cierra la sesión', async () => {
    state.rpcError = { message: 'x' };
    await expect(submit()).rejects.toThrow('No se pudo eliminar por completo');
    expect(state.log).not.toContain('salir');
  });
});

it('deleteUserFiles recorre todas las páginas', async () => {
  state.files = { receipts: Array.from({ length: 250 }, (_, i) => `${i}.jpg`), attachments: ['b.pdf'] };
  await deleteUserFiles({ storage } as never, 'u1');
  expect(state.files).toEqual({ receipts: [], attachments: [] });
});

it('el registro de borrados conserva doce meses', async () => {
  const lt = vi.fn(async () => ({ count: 3, error: null }));
  const admin = { from: () => ({ delete: () => ({ lt }) }) } as never;
  expect(await purgeAuditLog(admin, new Date('2026-12-25T10:00:00Z'))).toBe(3);
  expect(lt).toHaveBeenCalledWith('created_at', '2025-12-25T10:00:00.000Z');
});
