/** Un error de la app reducido a lo que ayuda a arreglarlo, sin datos de nadie. */
export interface ErrorReport {
  key: string;
  subject: string;
  text: string;
}

export interface ErrorPlace {
  /** La ruta con sus parámetros sin resolver (`/app/prestamos/[id]`), nunca la dirección visitada. */
  route: string;
  method: string;
}

const MAX_MESSAGE = 300;

/** Los mensajes de error pueden traer lo que la persona escribió: fuera correos, textos entre comillas y números. */
export function withoutPersonalData(message: string): string {
  return message
    .replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, '[correo]')
    .replace(/(["'`«“])(?:(?!["'`»”]).)*(["'`»”])/g, '[texto]')
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '[id]')
    .replace(/\d[\d.,-]*/g, '[n]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MESSAGE);
}

/** Los archivos y líneas de la pila, sin la primera parte, que repite el mensaje. */
const placesInCode = (stack: string | undefined) =>
  (stack ?? '')
    .split('\n')
    .filter((line) => /^\s+at /.test(line))
    .slice(0, 6)
    .map((line) => line.trim().replace(/\?.*?(?=:\d)/, ''))
    .join('\n');

/** `null` para lo que Next lanza a propósito: una redirección o un «no encontrado». */
export function describeError(error: unknown, place: ErrorPlace): ErrorReport | null {
  const { name, message, stack, digest } = (error ?? {}) as Partial<Error> & { digest?: unknown };
  const code = typeof digest === 'string' ? digest : '';
  if (/^(NEXT_|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT)/.test(code)) return null;

  const kind = name || 'Error';
  const summary = withoutPersonalData(message || 'sin mensaje');
  return {
    key: `${place.route}|${kind}|${summary}`,
    subject: `Error en NovaCashtera: ${place.route}`,
    text: [
      `Pantalla: ${place.route} (${place.method})`,
      `Error: ${kind}: ${summary}`,
      ...(code ? [`Código en el registro: ${code}`] : []),
      '',
      placesInCode(stack) || 'Sin detalle del código.',
      '',
      'Los datos personales se quitan de este aviso. El mismo error no se repite durante 6 horas.',
    ].join('\n'),
  };
}

const QUIET_MS = 6 * 60 * 60 * 1000;
const MAX_PER_DAY = 20;

/** Decide si un aviso sale: uno por error cada 6 horas y 20 al día, para que una falla en cadena no llene el buzón. */
export function createAlertGate() {
  const lastSent = new Map<string, number>();
  return (key: string, now = Date.now()): boolean => {
    for (const [known, at] of lastSent) if (now - at >= 24 * 60 * 60 * 1000) lastSent.delete(known);
    if (now - (lastSent.get(key) ?? -Infinity) < QUIET_MS || lastSent.size >= MAX_PER_DAY)
      return false;
    lastSent.set(key, now);
    return true;
  };
}
