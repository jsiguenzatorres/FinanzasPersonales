import { describe, expect, it } from 'vitest';
import { startOfToday, todayIn } from './local-date';

describe('todayIn', () => {
  const evening = new Date('2027-01-01T03:00:00Z'); // 31 de diciembre, 9 p. m. en El Salvador

  it('usa el día del usuario, no el de UTC', () => {
    expect(todayIn('America/El_Salvador', evening)).toBe('2026-12-31');
    expect(todayIn('Europe/Madrid', evening)).toBe('2027-01-01');
  });

  it('sin zona usa la de la app', () => {
    expect(todayIn(null, evening)).toBe('2026-12-31');
    expect(todayIn(null, new Date('2027-01-01T06:00:00Z'))).toBe('2027-01-01');
  });

  it('el día empieza a la medianoche de El Salvador', () => {
    expect(startOfToday(evening).toISOString()).toBe('2026-12-31T06:00:00.000Z');
  });

  it('una zona desconocida no rompe nada', () => {
    expect(todayIn('Marte/Olimpo', evening)).toBe('2026-12-31');
  });
});
