/** Wompi El Salvador (https://docs.wompi.sv): enlace de pago de un solo uso y comprobación de sus avisos. */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { WompiConfig } from './config';

const TOKEN_URL = 'https://id.wompi.sv/connect/token';
const LINK_URL = 'https://api.wompi.sv/EnlacePago';

async function accessToken(config: WompiConfig, fetcher: typeof fetch): Promise<string> {
  const response = await fetcher(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      audience: 'wompi_api',
      client_id: config.appId,
      client_secret: config.apiSecret,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Wompi no dio acceso: HTTP ${response.status}`);
  const { access_token: token } = (await response.json()) as { access_token?: string };
  if (!token) throw new Error('Wompi no dio acceso: respuesta sin token');
  return token;
}

export interface LinkInput {
  orderId: string;
  amount: number;
  productName: string;
  returnUrl: string;
  webhookUrl: string;
}

/** Crea el enlace donde la persona paga. `identificadorEnlaceComercio` es nuestro pedido y vuelve en el aviso. */
export async function createPaymentLink(config: WompiConfig, input: LinkInput, fetcher: typeof fetch = fetch): Promise<string> {
  const token = await accessToken(config, fetcher);
  const response = await fetcher(LINK_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({
      identificadorEnlaceComercio: input.orderId,
      monto: input.amount,
      nombreProducto: input.productName,
      formaPago: { permitirTarjetaCreditoDebido: true, permitirPagoEnBitcoin: config.allowBitcoin },
      configuracion: {
        urlRedirect: input.returnUrl,
        urlRetorno: input.returnUrl,
        urlWebhook: input.webhookUrl,
        esMontoEditable: false,
        esCantidadEditable: false,
        notificarTransaccionCliente: true,
      },
      limitesDeUso: { cantidadMaximaPagosExitosos: 1, cantidadMaximaPagosFallidos: 5 },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Wompi no creó el enlace: HTTP ${response.status}`);
  const { urlEnlace } = (await response.json()) as { urlEnlace?: string };
  if (!urlEnlace?.startsWith('https://')) throw new Error('Wompi no creó el enlace: respuesta sin dirección');
  return urlEnlace;
}

/** La cabecera `wompi_hash` es el HMAC-SHA256, en hexadecimal, del cuerpo tal como llegó. */
export function validSignature(rawBody: Buffer, signature: string | null, apiSecret: string): boolean {
  const given = signature?.trim().toLowerCase();
  if (!given || !/^[0-9a-f]{64}$/.test(given)) return false;
  const expected = createHmac('sha256', apiSecret).update(rawBody).digest();
  return timingSafeEqual(Buffer.from(given, 'hex'), expected);
}

export interface WompiNotice {
  orderId: string;
  transactionId: string;
  amount: number;
  approved: boolean;
  /** Falso en el modo de desarrollo: no hubo dinero de verdad. */
  live: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `null` si el aviso no es de un pedido nuestro. */
export function parseNotice(body: unknown): WompiNotice | null {
  const data = body as {
    IdTransaccion?: unknown;
    Monto?: unknown;
    ResultadoTransaccion?: unknown;
    EsProductiva?: unknown;
    EnlacePago?: { IdentificadorEnlaceComercio?: unknown } | null;
  } | null;
  const orderId = data?.EnlacePago?.IdentificadorEnlaceComercio;
  const transactionId = data?.IdTransaccion;
  const amount = Number(data?.Monto);
  if (typeof orderId !== 'string' || !UUID.test(orderId)) return null;
  if (typeof transactionId !== 'string' || !transactionId || transactionId.length > 200) return null;
  if (!Number.isFinite(amount)) return null;
  return {
    orderId,
    transactionId,
    amount,
    approved: data?.ResultadoTransaccion === 'ExitosaAprobada',
    live: data?.EsProductiva === true,
  };
}
