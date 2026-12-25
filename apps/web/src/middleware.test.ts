import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const auth = vi.hoisted(() => ({ getUser: vi.fn(), getSession: vi.fn() }));
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth }) }));

import { middleware } from './middleware';

const token = (aal: string) => `x.${Buffer.from(JSON.stringify({ aal })).toString('base64url')}.x`;
const signedIn = (aal: string, factors: object[] = [{ status: 'verified' }]) => {
  auth.getUser.mockResolvedValue({ data: { user: { id: '1', factors } } });
  auth.getSession.mockResolvedValue({ data: { session: { access_token: token(aal) } } });
};
const visit = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
  middleware(new NextRequest(`http://localhost:3000${path}`, { method, headers }));

beforeEach(() => {
  auth.getUser.mockResolvedValue({ data: { user: null } });
  auth.getSession.mockResolvedValue({ data: { session: null } });
});

describe('middleware', () => {
  it('con la contraseña y sin el código, manda a escribirlo', async () => {
    signedIn('aal1');
    const response = await visit('/app/cuentas');
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('http://localhost:3000/verificar?next=%2Fapp%2Fcuentas');
  });

  it('tampoco deja pasar la acción de un formulario, y la desvía cambiando la dirección', async () => {
    signedIn('aal1');
    const response = await visit('/app/cuentas', { 'next-action': 'abc' }, 'POST');
    expect(response.headers.get('x-middleware-next')).toBeNull();
    expect(response.headers.get('x-action-redirect')).toBe('/verificar?next=%2Fapp%2Fcuentas;push');
  });

  it('con el código escrito, o sin haberlo activado, todo sigue igual', async () => {
    signedIn('aal2');
    expect((await visit('/app/cuentas')).headers.get('x-middleware-next')).toBe('1');
    signedIn('aal1', []);
    expect((await visit('/app/cuentas')).headers.get('x-middleware-next')).toBe('1');
  });

  it('sin sesión, la app manda a iniciarla y las acciones lo deciden solas', async () => {
    expect((await visit('/app')).headers.get('location')).toBe('http://localhost:3000/login');
    expect((await visit('/app', { 'next-action': 'abc' }, 'POST')).headers.get('x-middleware-next')).toBe('1');
    expect((await visit('/login')).headers.get('x-middleware-next')).toBe('1');
  });
});
