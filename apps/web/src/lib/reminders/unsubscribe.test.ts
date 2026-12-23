import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildUnsubscribeUrl,
  isUnsubscribeKind,
  verifyUnsubscribeSignature,
} from './unsubscribe';

const ID = '3f2b8a1e-5c4d-4e6f-8a9b-0c1d2e3f4a5b';
const OTHER_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

function parts(url: string) {
  const params = new URL(url).searchParams;
  return { kind: params.get('k')!, id: params.get('id')!, sig: params.get('s')! };
}

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'secreto-de-prueba');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.test');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('buildUnsubscribeUrl', () => {
  it('arma una URL absoluta hacia la ruta de baja con préstamo y firma', () => {
    const url = buildUnsubscribeUrl('family_loan', ID)!;
    expect(url.startsWith('https://app.test/api/recordatorios/baja?')).toBe(true);
    const { kind, id, sig } = parts(url);
    expect(kind).toBe('family_loan');
    expect(id).toBe(ID);
    expect(sig).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('sin CRON_SECRET no se puede firmar', () => {
    vi.stubEnv('CRON_SECRET', '');
    expect(buildUnsubscribeUrl('family_loan', ID)).toBeNull();
  });

  it('sin URL pública de la app no hay enlace', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    expect(buildUnsubscribeUrl('family_loan', ID)).toBeNull();
  });

  it('la firma es estable y distinta por préstamo y por tipo', () => {
    const a = parts(buildUnsubscribeUrl('family_loan', ID)!).sig;
    expect(parts(buildUnsubscribeUrl('family_loan', ID)!).sig).toBe(a);
    expect(parts(buildUnsubscribeUrl('family_loan', OTHER_ID)!).sig).not.toBe(a);
    expect(parts(buildUnsubscribeUrl('loan_portfolio', ID)!).sig).not.toBe(a);
  });
});

describe('verifyUnsubscribeSignature', () => {
  it('acepta la firma que generó buildUnsubscribeUrl', () => {
    const { kind, id, sig } = parts(buildUnsubscribeUrl('loan_portfolio', ID)!);
    expect(verifyUnsubscribeSignature(kind as 'loan_portfolio', id, sig)).toBe(true);
  });

  it('rechaza la firma de un préstamo usada en otro', () => {
    const { sig } = parts(buildUnsubscribeUrl('family_loan', ID)!);
    expect(verifyUnsubscribeSignature('family_loan', OTHER_ID, sig)).toBe(false);
  });

  it('rechaza la firma de un tipo usada en el otro tipo', () => {
    const { sig } = parts(buildUnsubscribeUrl('family_loan', ID)!);
    expect(verifyUnsubscribeSignature('loan_portfolio', ID, sig)).toBe(false);
  });

  it('rechaza firmas alteradas, vacías o de otro largo sin lanzar error', () => {
    const { sig } = parts(buildUnsubscribeUrl('family_loan', ID)!);
    const tampered = `${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`;
    expect(verifyUnsubscribeSignature('family_loan', ID, tampered)).toBe(false);
    expect(verifyUnsubscribeSignature('family_loan', ID, '')).toBe(false);
    expect(verifyUnsubscribeSignature('family_loan', ID, 'corta')).toBe(false);
    expect(verifyUnsubscribeSignature('family_loan', ID, `${sig}extra`)).toBe(false);
  });

  it('una firma hecha con otro CRON_SECRET deja de valer', () => {
    const { sig } = parts(buildUnsubscribeUrl('family_loan', ID)!);
    vi.stubEnv('CRON_SECRET', 'otro-secreto');
    expect(verifyUnsubscribeSignature('family_loan', ID, sig)).toBe(false);
  });

  it('sin CRON_SECRET nada valida, ni siquiera una firma "vacía"', () => {
    vi.stubEnv('CRON_SECRET', '');
    expect(verifyUnsubscribeSignature('family_loan', ID, '')).toBe(false);
  });

  it('la firma no es el propio CRON_SECRET ni lo deja deducir', () => {
    const { sig } = parts(buildUnsubscribeUrl('family_loan', ID)!);
    expect(sig).not.toContain('secreto-de-prueba');
  });
});

describe('isUnsubscribeKind', () => {
  it('solo acepta los dos tipos de préstamo', () => {
    expect(isUnsubscribeKind('family_loan')).toBe(true);
    expect(isUnsubscribeKind('loan_portfolio')).toBe(true);
    expect(isUnsubscribeKind('users')).toBe(false);
    expect(isUnsubscribeKind(null)).toBe(false);
    expect(isUnsubscribeKind(undefined)).toBe(false);
  });
});
