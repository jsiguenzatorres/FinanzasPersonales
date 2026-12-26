import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { configuredProviders, normalizeReference, transferConfig, wompiConfig } from './config';
import { createPaymentLink, parseNotice, validSignature } from './wompi';

const CONFIG = { appId: 'app-ejemplo', apiSecret: 'secreto-de-prueba', allowBitcoin: false };
const ORDER = '0d000000-0000-4000-8000-000000000001';

describe('configuración', () => {
  it('sin variables no hay medios de pago', () => {
    expect(configuredProviders({})).toEqual([]);
    expect(wompiConfig({ WOMPI_APP_ID: 'a' })).toBeNull();
    expect(transferConfig({ TRANSFER_BANK: 'Banco Ejemplo', TRANSFER_ACCOUNT: '000' })).toBeNull();
  });

  it('con ellas completas sí', () => {
    const env = {
      WOMPI_APP_ID: 'a',
      WOMPI_API_SECRET: 'b',
      TRANSFER_BANK: 'Banco Ejemplo',
      TRANSFER_ACCOUNT: '000',
      TRANSFER_HOLDER: 'Persona Ejemplo',
    };
    expect(configuredProviders(env)).toEqual(['wompi', 'transfer']);
  });

  it('el comprobante se guarda igual como se escriba, y sin símbolos raros', () => {
    expect(normalizeReference('  abc   123 ')).toBe('ABC123');
    expect(normalizeReference('#ABC-12.3')).toBe('ABC123');
    expect(normalizeReference('ab')).toBeNull();
    expect(normalizeReference('<script>')).toBeNull();
  });
});

describe('enlace de pago', () => {
  it('pide acceso y crea un enlace de un solo pago con nuestro pedido', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 't' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ urlEnlace: 'https://lk.wompi.sv/x' })));
    const url = await createPaymentLink(
      CONFIG,
      { orderId: ORDER, amount: 4.99, productName: 'Plus', returnUrl: 'https://app.test/g', webhookUrl: 'https://app.test/w' },
      fetcher,
    );
    expect(url).toBe('https://lk.wompi.sv/x');
    expect(fetcher.mock.calls[0]![0]).toBe('https://id.wompi.sv/connect/token');
    expect(String(fetcher.mock.calls[0]![1].body)).toContain('audience=wompi_api');
    const link = JSON.parse(fetcher.mock.calls[1]![1].body);
    expect(link).toMatchObject({
      identificadorEnlaceComercio: ORDER,
      monto: 4.99,
      configuracion: { urlWebhook: 'https://app.test/w', esMontoEditable: false },
      limitesDeUso: { cantidadMaximaPagosExitosos: 1 },
    });
    expect(fetcher.mock.calls[1]![1].headers.authorization).toBe('Bearer t');
  });

  it('falla si Wompi no responde bien', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('no', { status: 401 }));
    await expect(
      createPaymentLink(CONFIG, { orderId: ORDER, amount: 1, productName: 'p', returnUrl: 'r', webhookUrl: 'w' }, fetcher),
    ).rejects.toThrow('401');
  });
});

describe('aviso', () => {
  const body = Buffer.from('{"Monto":4.99}');
  const signature = createHmac('sha256', CONFIG.apiSecret).update(body).digest('hex');

  it('acepta solo la firma del cuerpo exacto', () => {
    expect(validSignature(body, signature, CONFIG.apiSecret)).toBe(true);
    expect(validSignature(body, signature.toUpperCase(), CONFIG.apiSecret)).toBe(true);
    expect(validSignature(Buffer.from('{"Monto":49.9}'), signature, CONFIG.apiSecret)).toBe(false);
    expect(validSignature(body, signature, 'otro')).toBe(false);
    expect(validSignature(body, null, CONFIG.apiSecret)).toBe(false);
    expect(validSignature(body, 'é'.repeat(64), CONFIG.apiSecret)).toBe(false);
  });

  it('lee el pedido, y distingue pruebas y rechazos', () => {
    const notice = {
      IdTransaccion: 'tx-1',
      Monto: 4.99,
      ResultadoTransaccion: 'ExitosaAprobada',
      EsProductiva: false,
      EnlacePago: { IdentificadorEnlaceComercio: ORDER },
    };
    expect(parseNotice(notice)).toEqual({ orderId: ORDER, transactionId: 'tx-1', amount: 4.99, approved: true, live: false });
    expect(parseNotice({ ...notice, ResultadoTransaccion: 'Rechazada' })?.approved).toBe(false);
    expect(parseNotice({ ...notice, EnlacePago: { IdentificadorEnlaceComercio: 'OC1234' } })).toBeNull();
    expect(parseNotice(null)).toBeNull();
  });
});
