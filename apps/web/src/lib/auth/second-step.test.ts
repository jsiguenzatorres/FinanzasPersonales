import { describe, expect, it } from 'vitest';
import { needsSecondStep, sessionDetour, sessionLevel } from './second-step';

const token = (claims: object) =>
  `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`;
const enrolled = { factors: [{ id: '1', factor_type: 'totp', status: 'verified' }] } as never;
const started = { factors: [{ id: '1', factor_type: 'totp', status: 'unverified' }] } as never;
const plain = {} as never;

describe('verificación en dos pasos', () => {
  it('lee el nivel de la sesión del token, también con ñ y tildes', () => {
    expect(sessionLevel(token({ aal: 'aal2', nombre: 'Peña' }))).toBe('aal2');
    for (const broken of [undefined, '', 'a.b', 'a.###.c', token({}), token({ aal: 2 })])
      expect(sessionLevel(broken)).toBeNull();
  });

  it('solo se pide a quien la activó y todavía no escribe el código', () => {
    expect(needsSecondStep(enrolled, token({ aal: 'aal1' }))).toBe(true);
    expect(needsSecondStep(enrolled, undefined)).toBe(true);
    expect(needsSecondStep(enrolled, token({ aal: 'aal2' }))).toBe(false);
    expect(needsSecondStep(started, token({ aal: 'aal1' }))).toBe(false);
    expect(needsSecondStep(plain, token({ aal: 'aal1' }))).toBe(false);
  });

  it('con la sesión a medias no se abre nada de la app, ni el cambio de contraseña ni el portal', () => {
    const half = token({ aal: 'aal1' });
    for (const path of [
      '/app',
      '/app/cuentas',
      '/reset-password',
      '/portal/dashboard',
      '/cualquier-otra',
    ]) {
      expect(sessionDetour(path, '', enrolled, half)).toBe(
        `/verificar?next=${encodeURIComponent(path)}`,
      );
    }
    expect(sessionDetour('/app/gastos', '?mes=1', enrolled, half)).toBe(
      '/verificar?next=%2Fapp%2Fgastos%3Fmes%3D1',
    );
    for (const path of ['/', '/login', '/verificar', '/auth/callback', '/api/health']) {
      expect(sessionDetour(path, '', enrolled, half)).toBeNull();
    }
  });

  it('sin sesión la app manda a iniciarla y lo público se abre', () => {
    expect(sessionDetour('/app/cuentas', '', null, undefined)).toBe('/login');
    expect(sessionDetour('/application', '', null, undefined)).toBeNull();
    expect(sessionDetour('/portal/dashboard', '', null, undefined)).toBeNull();
    expect(sessionDetour('/reset-password', '', null, undefined)).toBeNull();
  });

  it('una sesión normal no cambia nada', () => {
    expect(sessionDetour('/app', '', plain, token({ aal: 'aal1' }))).toBeNull();
    expect(sessionDetour('/app', '', enrolled, token({ aal: 'aal2' }))).toBeNull();
  });
});
