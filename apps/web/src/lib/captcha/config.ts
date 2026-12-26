/**
 * CAPTCHA (Cloudflare Turnstile) en los formularios que piden la contraseña o envían un correo. Está apagado mientras no
 * haya `TURNSTILE_SITE_KEY`. La app solo muestra la casilla y reenvía su respuesta: quien la comprueba es Supabase, con
 * la clave secreta que se guarda allá. El orden para encenderlo está en `docs/seguridad.md`.
 */

/** Nombre del campo oculto que Turnstile añade al formulario. */
export const CAPTCHA_FIELD = 'cf-turnstile-response';

export const CAPTCHA_FAILED = 'No pudimos comprobar que no eres un robot. Espera a que la casilla se marque y vuelve a intentarlo.';

/** La clave del sitio es pública; se lee en el servidor para poder encenderlo sin volver a compilar. */
export function captchaSiteKey(): string | null {
  return process.env.TURNSTILE_SITE_KEY?.trim() || null;
}

export function captchaToken(formData: FormData): string | undefined {
  const value = formData.get(CAPTCHA_FIELD);
  return typeof value === 'string' && value ? value : undefined;
}

/** Supabase responde «captcha protection: request disallowed (…)» cuando falta la respuesta o no es válida. */
export function isCaptchaError(message: string): boolean {
  return /captcha/i.test(message);
}
