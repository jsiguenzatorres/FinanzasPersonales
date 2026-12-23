import { describe, expect, it } from 'vitest';
import { portalUrlLabel } from './portal-url';

describe('portalUrlLabel', () => {
  it('muestra el dominio de la app sin protocolo ni barra final', () => {
    expect(portalUrlLabel('https://finanzaspersonales.ianovatechsystems.com')).toBe(
      'finanzaspersonales.ianovatechsystems.com/portal',
    );
    expect(portalUrlLabel('https://finanzaspersonales.ianovatechsystems.com/')).toBe(
      'finanzaspersonales.ianovatechsystems.com/portal',
    );
  });

  it('conserva el puerto si lo hay', () => {
    expect(portalUrlLabel('http://localhost:3000')).toBe('localhost:3000/portal');
  });

  it('usa la dirección de desarrollo si no hay URL o no es válida', () => {
    expect(portalUrlLabel(undefined)).toBe('localhost:3000/portal');
    expect(portalUrlLabel('')).toBe('localhost:3000/portal');
    expect(portalUrlLabel('no es una url')).toBe('localhost:3000/portal');
  });
});
