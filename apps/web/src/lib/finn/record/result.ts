const BASE = '/app/finn?modo=registrar';
const GENERIC = 'No se pudo guardar. Revisa los datos e inténtalo de nuevo.';

export type SaveOutcome =
  { type: 'saved' } | { type: 'login'; path: string } | { type: 'error'; error: string };

/**
 * Qué pasó según a dónde quiso ir la acción de la pantalla: con `?error=` falló, sin él se guardó. Sin redirección no
 * hubo guardado. El paso a iniciar sesión se respeta.
 */
export function saveOutcome(target: string | null): SaveOutcome {
  if (!target) return { type: 'error', error: GENERIC };
  if (target.startsWith('/login')) return { type: 'login', path: target };
  const error = new URL(target, 'http://local').searchParams.get('error');
  return error ? { type: 'error', error } : { type: 'saved' };
}

/** `round` numera cada registro guardado, para que la pantalla empiece limpia en el siguiente. */
export function savedPath(kind: string, round: number): string {
  return `${BASE}&hecho=${kind}&n=${round}`;
}
