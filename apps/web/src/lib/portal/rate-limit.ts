/**
 * Límite de intentos en memoria, para el formulario público del portal del deudor.
 *
 * El formulario no exige sesión, así que cualquiera puede escribir cualquier correo
 * y provocar un envío. Estos límites frenan el uso abusivo (bombardear una bandeja
 * ajena o gastar el cupo de correo) sin depender de un servicio externo.
 *
 * Alcance: la app corre en UN solo proceso (un contenedor), así que el conteo en
 * memoria es exacto mientras el proceso viva; al reiniciar se pierde, y con varias
 * réplicas cada una contaría por separado. Es una capa más: Supabase Auth aplica sus
 * propios límites de envío por correo, y un CAPTCHA (Turnstile/hCaptcha) sería el
 * siguiente paso si hiciera falta.
 */

export interface RateLimitResult {
  allowed: boolean;
  /** Milisegundos hasta que se libera el siguiente intento (0 si se permitió). */
  retryAfterMs: number;
}

export interface RateLimiter {
  /** Registra un intento para la clave y dice si cabe dentro del límite. */
  hit(key: string): RateLimitResult;
  reset(): void;
}

const MAX_TRACKED_KEYS = 10_000;

export function createRateLimiter(options: {
  max: number;
  windowMs: number;
  now?: () => number;
}): RateLimiter {
  const { max, windowMs } = options;
  const now = options.now ?? Date.now;
  const attempts = new Map<string, number[]>();

  function sweep(t: number) {
    for (const [key, times] of attempts) {
      if (times.every((ts) => t - ts >= windowMs)) attempts.delete(key);
    }
  }

  return {
    hit(key) {
      const t = now();
      const recent = (attempts.get(key) ?? []).filter((ts) => t - ts < windowMs);

      if (recent.length >= max) {
        attempts.set(key, recent);
        return { allowed: false, retryAfterMs: windowMs - (t - recent[0]!) };
      }

      recent.push(t);
      attempts.set(key, recent);
      if (attempts.size > MAX_TRACKED_KEYS) sweep(t);
      return { allowed: true, retryAfterMs: 0 };
    },
    reset() {
      attempts.clear();
    },
  };
}

const HOUR_MS = 60 * 60 * 1000;

export const portalAccessLimits = {
  /** Pedir el enlace para un mismo correo: 3 por hora. */
  perEmail: createRateLimiter({ max: 3, windowMs: HOUR_MS }),
  /** Pedir enlaces desde una misma dirección IP, para cualquier correo: 15 por hora. */
  perIp: createRateLimiter({ max: 15, windowMs: HOUR_MS }),
};

export function resetPortalAccessLimits() {
  portalAccessLimits.perEmail.reset();
  portalAccessLimits.perIp.reset();
}

/**
 * IP del cliente detrás del nginx del servidor. Se prefiere X-Real-IP (nginx lo
 * fija con la dirección real y descarta lo que mande el cliente). X-Forwarded-For
 * se usa solo como respaldo y se toma su ÚLTIMA entrada, la que añadió nuestro
 * proxy: la primera la puede escribir el propio cliente. null si no hay ninguna.
 */
export function clientIpFromHeaders(headers: Pick<Headers, 'get'>): string | null {
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const last = forwarded.split(',').pop()?.trim();
    if (last) return last;
  }
  return null;
}
