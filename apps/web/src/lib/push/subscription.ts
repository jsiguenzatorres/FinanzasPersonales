/** Lo que entrega el navegador al aceptar los avisos: a dónde enviarlos y con qué cifrarlos. */
export interface PushSubscriptionData {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/**
 * Los servicios de avisos de Chrome, Firefox, Safari y Edge. El servidor manda peticiones a la dirección que da el
 * navegador, y esa dirección la puede escribir cualquiera: sin esta lista se podría usar para alcanzar la red interna.
 */
const HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];
const MAX_ENDPOINT = 1500;
const P256DH = /^[A-Za-z0-9_-]{87}=?$/;
const AUTH = /^[A-Za-z0-9_-]{22}(==)?$/;

function validEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > MAX_ENDPOINT) return false;
  if (!URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    !url.username &&
    !url.password &&
    HOSTS.some((host) => host.test(url.hostname))
  );
}

export function readSubscription(value: unknown): PushSubscriptionData | null {
  const { endpoint, keys } = (value ?? {}) as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown } | null;
  };
  if (!validEndpoint(endpoint)) return null;
  const { p256dh, auth } = keys ?? {};
  if (typeof p256dh !== 'string' || !P256DH.test(p256dh)) return null;
  if (typeof auth !== 'string' || !AUTH.test(auth)) return null;
  return { endpoint, keys: { p256dh, auth } };
}

/** Así se guarda en `devices.device_token`. Siempre en el mismo orden, para que el teléfono no se repita. */
export function toToken({ endpoint, keys }: PushSubscriptionData): string {
  return JSON.stringify({ endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } });
}

/** Se vuelve a validar: cada usuario puede escribir sus propias filas sin pasar por la app. */
export function fromToken(token: string): PushSubscriptionData | null {
  try {
    return readSubscription(JSON.parse(token));
  } catch {
    return null;
  }
}

/** Nombre para reconocer el dispositivo en la lista. */
export function deviceName(userAgent: string): string {
  const system = /iPhone/.test(userAgent)
    ? 'iPhone'
    : /iPad/.test(userAgent)
      ? 'iPad'
      : /Android/.test(userAgent)
        ? 'Android'
        : /Windows/.test(userAgent)
          ? 'Windows'
          : /Macintosh/.test(userAgent)
            ? 'Mac'
            : /Linux/.test(userAgent)
              ? 'Linux'
              : 'Otro dispositivo';
  const browser = /Edg/.test(userAgent)
    ? 'Edge'
    : /SamsungBrowser/.test(userAgent)
      ? 'Samsung Internet'
      : /Firefox|FxiOS/.test(userAgent)
        ? 'Firefox'
        : /Chrome|CriOS/.test(userAgent)
          ? 'Chrome'
          : /Safari/.test(userAgent)
            ? 'Safari'
            : null;
  return browser ? `${system} · ${browser}` : system;
}
