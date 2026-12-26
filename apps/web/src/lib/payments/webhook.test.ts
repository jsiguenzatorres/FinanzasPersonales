import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/pagos/wompi/route';

const ORDER = '0d000000-0000-4000-8000-000000000001';
const state = vi.hoisted(() => ({
  order: null as { id: string; user_id: string; provider: string; amount: number } | null,
  superadmin: false,
  settle: vi.fn(),
}));

vi.mock('@/lib/payments/settle', () => ({ settleOrder: state.settle }));
vi.mock('@/lib/payments/mail', () => ({ alertPayments: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({
          data: table === 'plan_orders' ? state.order : { is_superadmin: state.superadmin },
          error: null,
        }),
      };
      return query;
    },
  }),
}));

const notice = (changes: Record<string, unknown> = {}) => ({
  IdTransaccion: 'tx-1',
  Monto: 4.99,
  ResultadoTransaccion: 'ExitosaAprobada',
  EsProductiva: true,
  EnlacePago: { IdentificadorEnlaceComercio: ORDER },
  ...changes,
});

function send(body: unknown, secret = 'secreto-de-prueba') {
  const raw = JSON.stringify(body);
  const hash = createHmac('sha256', secret).update(raw).digest('hex');
  return POST(new Request('https://app.test/api/pagos/wompi', { method: 'POST', body: raw, headers: { wompi_hash: hash } }));
}

describe('aviso de Wompi', () => {
  beforeEach(() => {
    vi.stubEnv('WOMPI_APP_ID', 'app-ejemplo');
    vi.stubEnv('WOMPI_API_SECRET', 'secreto-de-prueba');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    state.order = { id: ORDER, user_id: 'u', provider: 'wompi', amount: 4.99 };
    state.superadmin = false;
    state.settle.mockReset().mockResolvedValue({ ok: true, credited: true });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('abona un pago aprobado con su firma', async () => {
    expect((await send(notice())).status).toBe(200);
    expect(state.settle).toHaveBeenCalledWith(expect.anything(), ORDER, 'tx-1');
  });

  it('avisa si el pedido ya estaba pagado, sin pedir reintento', async () => {
    state.settle.mockResolvedValue({ ok: false, code: '55000' });
    expect((await send(notice())).status).toBe(200);
  });

  it('sin la cabecera lo dice, para revisar nginx', async () => {
    const response = await POST(new Request('https://app.test/api/pagos/wompi', { method: 'POST', body: '{}' }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Falta la cabecera' });
  });

  it('sin la firma correcta no hace nada', async () => {
    expect((await send(notice(), 'otro')).status).toBe(401);
    expect(state.settle).not.toHaveBeenCalled();
  });

  it.each([
    ['rechazado', { ResultadoTransaccion: 'Rechazada' }],
    ['con otro monto', { Monto: 0.01 }],
    ['de prueba, de un usuario normal', { EsProductiva: false }],
  ])('no abona un pago %s', async (_name, changes) => {
    expect((await send(notice(changes))).status).toBe(200);
    expect(state.settle).not.toHaveBeenCalled();
  });

  it('no abona un pedido que no existe', async () => {
    state.order = null;
    expect((await send(notice())).status).toBe(200);
    expect(state.settle).not.toHaveBeenCalled();
  });

  it('una prueba de un administrador sí se abona', async () => {
    state.superadmin = true;
    await send(notice({ EsProductiva: false }));
    expect(state.settle).toHaveBeenCalled();
  });

  it('si la base falla, pide que lo reintenten', async () => {
    state.settle.mockResolvedValue({ ok: false, code: '57014' });
    expect((await send(notice())).status).toBe(500);
  });

  it('sin Wompi configurado la ruta no existe', async () => {
    vi.stubEnv('WOMPI_API_SECRET', '');
    expect((await send(notice())).status).toBe(404);
  });
});
