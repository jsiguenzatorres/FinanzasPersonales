import { describe, expect, it } from 'vitest';
import { createAlertGate, describeError, withoutPersonalData } from './error-report';

const place = { route: '/app/prestamos/[id]', method: 'GET' };

describe('withoutPersonalData', () => {
  it('quita correos, textos escritos, identificadores y montos', () => {
    const raw =
      'invalid input "Préstamo de Persona Ejemplo" para persona@ejemplo.com, 1,250.75 en 3f2504e0-4f89-41d3-9a0c-0305e82c3301';
    const clean = withoutPersonalData(raw);
    for (const secret of ['Persona', 'persona@', '1,250', '3f2504e0'])
      expect(clean).not.toContain(secret);
    expect(clean).toContain('invalid input');
  });

  it('acorta los mensajes largos', () => {
    expect(withoutPersonalData('palabra '.repeat(200)).length).toBeLessThanOrEqual(300);
  });
});

describe('describeError', () => {
  it('dice la pantalla y el lugar del código, sin repetir el mensaje original de la pila', () => {
    const error = new TypeError('No existe "Persona Ejemplo"');
    const report = describeError(error, place)!;
    expect(report.text).toContain('/app/prestamos/[id] (GET)');
    expect(report.text).toMatch(/\n\s*at /);
    expect(report.subject + report.text + report.key).not.toContain('Persona Ejemplo');
  });

  it('ignora las redirecciones y los «no encontrado» de Next', () => {
    expect(
      describeError(
        Object.assign(new Error('x'), { digest: 'NEXT_REDIRECT;replace;/login;307;' }),
        place,
      ),
    ).toBeNull();
    expect(
      describeError(
        Object.assign(new Error('x'), { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }),
        place,
      ),
    ).toBeNull();
  });

  it('acepta cosas que no son un Error', () => {
    expect(describeError(null, place)).not.toBeNull();
    expect(describeError('falló', place)).not.toBeNull();
  });
});

describe('createAlertGate', () => {
  it('deja pasar un aviso por error cada 6 horas', () => {
    const gate = createAlertGate();
    const hour = 3_600_000;
    expect([gate('a', 0), gate('a', 5 * hour), gate('b', 5 * hour), gate('a', 6 * hour)]).toEqual([
      true,
      false,
      true,
      true,
    ]);
  });

  it('no pasa de 20 errores distintos al día y al día siguiente vuelve a avisar', () => {
    const gate = createAlertGate();
    const sent = Array.from({ length: 30 }, (_, i) => gate(`e${i}`, 0)).filter(Boolean).length;
    expect(sent).toBe(20);
    expect(gate('otro', 86_400_000)).toBe(true);
  });
});
