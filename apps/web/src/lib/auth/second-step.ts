import type { User } from '@supabase/supabase-js';

/** Páginas que se pueden abrir sin sesión, o con la sesión a medias: contraseña correcta y sin el código. */
const OPEN_PAGES = [
  '/',
  '/login',
  '/signup',
  '/forgot-password',
  '/portal',
  '/privacidad',
  '/terminos',
  '/verificar',
  '/manifest.webmanifest',
  '/sw.js',
  '/offline.html',
];
const OPEN_FOLDERS = ['/api/', '/auth/', '/brand/', '/icons/', '/email/'];

const isOpen = (path: string) =>
  OPEN_PAGES.includes(path) || OPEN_FOLDERS.some((folder) => path.startsWith(folder));

/**
 * Nivel de la sesión según su token: `aal2` si ya escribió el código. Solo lee el token, no comprueba su firma: usarlo
 * después de `auth.getUser()`, que sí lo valida con Supabase.
 */
export function sessionLevel(accessToken: string | undefined): string | null {
  try {
    const payload = accessToken!.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const { aal } = JSON.parse(atob(payload)) as { aal?: unknown };
    return typeof aal === 'string' ? aal : null;
  } catch {
    return null;
  }
}

/** `user` debe venir de `auth.getUser()`: el de la cookie lo puede cambiar quien tenga el navegador. */
export function needsSecondStep(
  user: Pick<User, 'factors'>,
  accessToken: string | undefined,
): boolean {
  const enrolled = user.factors?.some((factor) => factor.status === 'verified') ?? false;
  return enrolled && sessionLevel(accessToken) !== 'aal2';
}

/** A dónde mandar a quien pide `path`, o `null` si puede seguir. */
export function sessionDetour(
  path: string,
  search: string,
  user: Pick<User, 'factors'> | null,
  accessToken: string | undefined,
): string | null {
  if (isOpen(path)) return null;
  if (!user) return path === '/app' || path.startsWith('/app/') ? '/login' : null;
  return needsSecondStep(user, accessToken)
    ? `/verificar?next=${encodeURIComponent(path + search)}`
    : null;
}
