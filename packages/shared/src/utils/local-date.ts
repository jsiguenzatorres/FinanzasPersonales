/** Zona horaria de la app. Es la que trae cada usuario al registrarse. */
export const DEFAULT_TIMEZONE = 'America/El_Salvador';

/** Momento en que empezó el día de hoy en la zona de la app. El Salvador no cambia de hora: siempre es UTC−6. */
export function startOfToday(now: Date = new Date()): Date {
  return new Date(`${todayIn(null, now)}T00:00:00-06:00`);
}

/**
 * La fecha de hoy (`AAAA-MM-DD`) donde vive el usuario. Usar esto y no `new Date().toISOString().slice(0, 10)`: en
 * El Salvador, desde las 6 p. m. en UTC ya es mañana, y el movimiento de esa noche quedaba en el día (o mes) siguiente.
 * Con `null` usa la zona de la app; da lo mismo en el servidor que en el navegador.
 */
export function todayIn(timezone: string | null | undefined, now: Date = new Date()): string {
  const format = (timeZone: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  try {
    return format(timezone || DEFAULT_TIMEZONE);
  } catch {
    return format(DEFAULT_TIMEZONE);
  }
}
