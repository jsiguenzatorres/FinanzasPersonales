// Lógica pura (sin DOM) de la invitación a instalar la PWA. Probada en install.test.ts.
// El contexto con el DOM vive en components/pwa/install-provider.tsx.

/**
 * iPhone y iPad. Los iPad modernos se identifican como "Macintosh" pero tienen pantalla táctil,
 * así que se distinguen de un Mac por `maxTouchPoints`.
 */
export function isIOS(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

export interface InstallEnvironment {
  /** La app ya está instalada y abierta como aplicación (no en una pestaña del navegador). */
  installed: boolean;
  ios: boolean;
  /** Chrome/Edge/Samsung ya avisó que se puede instalar (evento `beforeinstallprompt`). */
  hasNativePrompt: boolean;
  /** La persona cerró la invitación hace poco. */
  dismissedRecently: boolean;
  /** Ya usó la app varias veces: es un momento de interés, no uno de estorbo. */
  engaged: boolean;
}

/** `none`: no ofrecer · `native`: botón que abre el aviso del navegador · `ios`: pasos de "Compartir". */
export type InstallPlan = 'none' | 'native' | 'ios';

/**
 * Qué ofrecer en la invitación (banner). Nunca si ya está instalada, si la cerraron hace poco o
 * si todavía no hay interés. En iPhone/iPad no existe el aviso automático: se muestran los pasos.
 */
export function planInstall(env: InstallEnvironment): InstallPlan {
  if (env.installed || env.dismissedRecently || !env.engaged) return 'none';
  if (env.ios) return 'ios';
  return env.hasNativePrompt ? 'native' : 'none';
}

/** Visitas (sesiones) mínimas antes de invitar: la primera vez la persona solo está conociendo la app. */
export const MIN_VISITS_BEFORE_PROMPT = 2;

export function isEngaged(visits: number): boolean {
  return visits >= MIN_VISITS_BEFORE_PROMPT;
}

/** Lee el contador guardado tolerando basura (texto, negativos, NaN). */
export function readVisits(raw: string | null): number {
  if (!raw) return 0;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export const DAYS_WITHOUT_INSISTING = 14;

/** `dismissedAt`: marca de tiempo (ms) de cuando se cerró la invitación, o null. */
export function isDismissedRecently(
  dismissedAt: number | null,
  now: number,
  days = DAYS_WITHOUT_INSISTING,
): boolean {
  return (
    dismissedAt !== null &&
    Number.isFinite(dismissedAt) &&
    now >= dismissedAt &&
    now - dismissedAt < days * 24 * 3600 * 1000
  );
}

/** Lee la marca de descarte tolerando basura y valores no positivos. */
export function readDismissal(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Claves de localStorage / sessionStorage. */
export const STORAGE_KEYS = {
  dismissedAt: 'ff:pwa:dismissed-at',
  visits: 'ff:pwa:visits',
  sessionCounted: 'ff:pwa:session-counted',
} as const;
