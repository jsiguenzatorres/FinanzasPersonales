/**
 * Entrar con huella o rostro (llaves de acceso, WebAuthn). Las guarda y las comprueba Supabase; la app solo pasa
 * mensajes entre el navegador y Supabase. Se enciende en Supabase → Authentication → Passkeys, y la app lo nota sola.
 */

const REMEMBER_MS = 5 * 60_000;
const RETRY_MS = 60_000;
let known: { value: boolean; until: number } | null = null;

/** Si Supabase las tiene encendidas. Es un dato público; ante la duda, no se ofrecen y queda la contraseña. */
export async function passkeysEnabled(now = Date.now()): Promise<boolean> {
  if (known && now < known.until) return known.value;
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) throw new Error(String(response.status));
    const settings = (await response.json()) as { passkeys_enabled?: unknown };
    known = { value: settings.passkeys_enabled === true, until: now + REMEMBER_MS };
  } catch {
    known = { value: known?.value ?? false, until: now + RETRY_MS };
  }
  return known.value;
}

/** Solo para las pruebas. */
export function forgetPasskeysEnabled() {
  known = null;
}

const MESSAGES: Record<string, string> = {
  passkey_disabled: 'Entrar con huella o rostro no está disponible por ahora. Usa tu contraseña.',
  too_many_passkeys: 'Llegaste al máximo de dispositivos. Quita uno que ya no uses.',
  webauthn_credential_exists: 'Este dispositivo ya está agregado.',
  webauthn_credential_not_found:
    'Ese dispositivo ya no está agregado a ninguna cuenta. Entra con tu contraseña.',
  webauthn_challenge_not_found: 'Pasó demasiado tiempo. Prueba otra vez.',
  webauthn_challenge_expired: 'Pasó demasiado tiempo. Prueba otra vez.',
  webauthn_verification_failed:
    'No se pudo comprobar tu dispositivo. Prueba otra vez o usa tu contraseña.',
  email_not_confirmed: 'Confirma tu correo antes de iniciar sesión.',
  user_banned: 'Esta cuenta está suspendida.',
  over_request_rate_limit: 'Demasiados intentos. Espera un minuto y prueba otra vez.',
};

export function explainPasskeyError(error: { code?: string }): string {
  return MESSAGES[error.code ?? ''] ?? 'No se pudo completar. Prueba otra vez en un momento.';
}
