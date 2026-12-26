import type { PasskeyAnswer } from './passkey-actions';

/**
 * La parte del navegador: muestra la ventana de huella o rostro y convierte lo binario a texto y de vuelta. Se hace a mano
 * porque las funciones del navegador que lo hacen (`parseCreationOptionsFromJSON`, `toJSON`) faltan en iPhone y Android
 * de hace un par de años.
 */

export function toBytes(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export function toText(buffer: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

type Ids = { id: string; type?: string; transports?: string[] }[] | undefined;
const descriptors = (list: Ids) =>
  list?.map((item) => ({ ...item, type: 'public-key', id: toBytes(item.id) })) as
    PublicKeyCredentialDescriptor[] | undefined;

/** Las opciones de Supabase: el estándar, con lo binario en base64url. No usa extensiones. */
type CreationJson = Omit<PublicKeyCredentialCreationOptionsJSON, 'extensions'>;
type RequestJson = Omit<PublicKeyCredentialRequestOptionsJSON, 'extensions'>;

/** Siempre con huella, rostro o PIN (`required`), y guardada en el dispositivo para no tener que escribir el correo. */
export function creationOptions(json: CreationJson): PublicKeyCredentialCreationOptions {
  return {
    ...json,
    challenge: toBytes(json.challenge),
    user: { ...json.user, id: toBytes(json.user.id) },
    excludeCredentials: descriptors(json.excludeCredentials),
    authenticatorSelection: {
      ...json.authenticatorSelection,
      residentKey: 'required',
      requireResidentKey: true,
      userVerification: 'required',
    },
  } as PublicKeyCredentialCreationOptions;
}

export function requestOptions(json: RequestJson): PublicKeyCredentialRequestOptions {
  return {
    ...json,
    challenge: toBytes(json.challenge),
    allowCredentials: descriptors(json.allowCredentials),
    userVerification: 'required',
  } as PublicKeyCredentialRequestOptions;
}

export function serialize(credential: PublicKeyCredential): PasskeyAnswer['credential'] {
  const source = credential.response as AuthenticatorAttestationResponse &
    AuthenticatorAssertionResponse;
  const response: Record<string, unknown> = { clientDataJSON: toText(source.clientDataJSON) };
  if (source.attestationObject) {
    response.attestationObject = toText(source.attestationObject);
    response.transports = source.getTransports?.() ?? [];
  } else {
    response.authenticatorData = toText(source.authenticatorData);
    response.signature = toText(source.signature);
    if (source.userHandle) response.userHandle = toText(source.userHandle);
  }
  return {
    id: credential.id,
    rawId: toText(credential.rawId),
    type: 'public-key',
    response,
    clientExtensionResults: credential.getClientExtensionResults() as Record<string, unknown>,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
  };
}

/** El navegador no distingue entre cancelar, dejar pasar el tiempo y no tener ninguna guardada. */
export function explainBrowserError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'InvalidStateError') return 'Este dispositivo ya está agregado.';
  if (name === 'NotAllowedError' || name === 'AbortError') {
    return 'No se completó. Prueba otra vez o usa tu contraseña.';
  }
  return 'Este navegador o dispositivo no pudo usar la huella o el rostro. Usa tu contraseña.';
}

export const supportsPasskeys = () =>
  typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function';

export async function createPasskey(json: CreationJson) {
  const credential = await navigator.credentials.create({ publicKey: creationOptions(json) });
  return serialize(credential as PublicKeyCredential);
}

export async function askPasskey(json: RequestJson) {
  const credential = await navigator.credentials.get({ publicKey: requestOptions(json) });
  return serialize(credential as PublicKeyCredential);
}
