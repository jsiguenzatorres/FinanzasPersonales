/**
 * Datos del responsable para la política de privacidad y los términos. Se leen del servidor (`.env.production`), no del
 * repositorio. Mientras falte alguno, las páginas no existen, no se muestran enlaces y no se pide aceptar nada.
 *
 * `LEGAL_PUBLISHED_ON` es la fecha de publicación: ponerla es la decisión de publicar, después de la revisión legal.
 */
export interface LegalInfo {
  name: string;
  address: string;
  email: string;
  phone: string;
  dpoName: string;
  dpoEmail: string;
  publishedOn: string;
  /** Aparte: las páginas se publican sin él, pero sin NIT no se ofrece pagar. */
  nit?: string;
}

const ENV: Record<Exclude<keyof LegalInfo, 'nit'>, string> = {
  name: 'LEGAL_NAME',
  address: 'LEGAL_ADDRESS',
  email: 'LEGAL_EMAIL',
  phone: 'LEGAL_PHONE',
  dpoName: 'LEGAL_DPO_NAME',
  dpoEmail: 'LEGAL_DPO_EMAIL',
  publishedOn: 'LEGAL_PUBLISHED_ON',
};

/**
 * Versión de los textos. Al cambiar algo importante en ellos, cambiarla: la app vuelve a pedir la aceptación.
 */
export const LEGAL_VERSION = '2026-12-26';

export const MINIMUM_AGE = 18;

/** `null` mientras falte algún dato. */
export function legalInfo(env: Record<string, string | undefined> = process.env): LegalInfo | null {
  const entries = Object.entries(ENV).map(([field, variable]) => [field, env[variable]?.trim() ?? '']);
  if (!entries.every(([, value]) => value)) return null;
  const nit = env.LEGAL_NIT?.trim();
  return { ...(Object.fromEntries(entries) as unknown as LegalInfo), ...(nit ? { nit } : {}) };
}

/** Dirección completa de la política, para los correos. `null` si todavía no está publicada. */
export function privacyUrl(): string | null {
  const base = process.env.NEXT_PUBLIC_APP_URL;
  return base && legalInfo() ? `${base.replace(/\/$/, '')}/privacidad` : null;
}
