import { describe, expect, it } from 'vitest';
import {
  creationOptions,
  explainBrowserError,
  requestOptions,
  serialize,
  supportsPasskeys,
  toBytes,
  toText,
} from './webauthn';

const bytes = (...values: number[]) => new Uint8Array(values).buffer;

describe('huella o rostro, parte del navegador', () => {
  it('convierte de ida y vuelta, también los bytes que cambian en base64url', () => {
    for (const values of [[], [0], [251, 255, 191], [1, 2, 3, 4], [255, 254, 253, 252, 251]]) {
      const text = toText(bytes(...values));
      expect(text).not.toMatch(/[+/=]/);
      expect([...toBytes(text)]).toEqual(values);
    }
  });

  it('al agregar exige huella, rostro o PIN aunque el servidor pida menos', () => {
    const options = creationOptions({
      rp: { name: 'NovaCashtera', id: 'app.ejemplo.com' },
      challenge: toText(bytes(1, 2)),
      user: { id: toText(bytes(9)), name: 'persona@ejemplo.com', displayName: 'Persona' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      excludeCredentials: [{ id: toText(bytes(7)), type: 'public-key' }],
      authenticatorSelection: { userVerification: 'preferred', residentKey: 'preferred' },
    });
    expect([...(options.challenge as Uint8Array)]).toEqual([1, 2]);
    expect([...(options.user.id as Uint8Array)]).toEqual([9]);
    expect([...(options.excludeCredentials![0]!.id as Uint8Array)]).toEqual([7]);
    expect(options.rp.id).toBe('app.ejemplo.com');
    expect(options.authenticatorSelection).toMatchObject({
      userVerification: 'required',
      residentKey: 'required',
    });
  });

  it('al entrar exige lo mismo y no necesita saber de qué cuenta se trata', () => {
    const options = requestOptions({
      challenge: toText(bytes(5)),
      userVerification: 'discouraged',
    });
    expect([...(options.challenge as Uint8Array)]).toEqual([5]);
    expect(options.userVerification).toBe('required');
    expect(options.allowCredentials).toBeUndefined();
  });

  it('manda lo que Supabase necesita para comprobar cada caso', () => {
    const base = {
      id: 'BQ',
      rawId: bytes(5),
      authenticatorAttachment: null,
      getClientExtensionResults: () => ({}),
    };
    const created = serialize({
      ...base,
      response: { clientDataJSON: bytes(1), attestationObject: bytes(2) },
    } as unknown as PublicKeyCredential);
    expect(created).toEqual({
      id: 'BQ',
      rawId: 'BQ',
      type: 'public-key',
      response: { clientDataJSON: 'AQ', attestationObject: 'Ag', transports: [] },
      clientExtensionResults: {},
      authenticatorAttachment: undefined,
    });
    const used = serialize({
      ...base,
      response: {
        clientDataJSON: bytes(1),
        authenticatorData: bytes(3),
        signature: bytes(4),
        userHandle: bytes(6),
      },
    } as unknown as PublicKeyCredential);
    expect(used.response).toEqual({
      clientDataJSON: 'AQ',
      authenticatorData: 'Aw',
      signature: 'BA',
      userHandle: 'Bg',
    });
  });

  it('explica en palabras simples lo que falla', () => {
    const named = (name: string) => Object.assign(new Error('x'), { name });
    expect(explainBrowserError(named('NotAllowedError'))).toContain('No se completó');
    expect(explainBrowserError(named('InvalidStateError'))).toContain('ya está agregado');
    expect(explainBrowserError(named('SecurityError'))).toContain('Usa tu contraseña');
    expect(supportsPasskeys()).toBe(false);
  });
});
