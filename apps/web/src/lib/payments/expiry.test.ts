import { describe, expect, it, vi } from 'vitest';
import { sendExpiryNotices } from './expiry';
import { settleOrder } from './settle';

const NOW = new Date('2027-01-01T12:00:00Z');
const inDays = (days: number) => new Date(NOW.getTime() + days * 86_400_000).toISOString();

function fakeAdmin(until: string, last: { id: string; months: number; reminded_at: string | null } | null) {
  const update = vi.fn(() => ({ eq: async () => ({ error: null }) }));
  const client = {
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        gt: () => query,
        lte: () => query,
        limit: () => query,
        order: () => query,
        maybeSingle: async () => ({ data: last }),
        update,
        then: (resolve: (value: unknown) => void) =>
          resolve({
            data: table === 'users' ? [{ id: 'u', email: 'persona@ejemplo.com', display_name: 'Ana', plus_until: until }] : [],
          }),
      };
      return query;
    },
  };
  return { client: client as never, update };
}

describe('aviso de vencimiento', () => {
  it('avisa un mes 7 días antes y un año 30 días antes', async () => {
    for (const [months, days, sent] of [
      [1, 6, 1],
      [1, 20, 0],
      [12, 20, 1],
    ] as const) {
      const send = vi.fn(async () => true);
      const { client } = fakeAdmin(inDays(days), { id: 'p', months, reminded_at: null });
      expect(await sendExpiryNotices(client, NOW, send)).toEqual({ sent, failed: 0 });
    }
  });

  it('no repite, y si el correo falla lo deja para mañana', async () => {
    const send = vi.fn(async () => true);
    const done = fakeAdmin(inDays(3), { id: 'p', months: 1, reminded_at: inDays(-1) });
    expect(await sendExpiryNotices(done.client, NOW, send)).toEqual({ sent: 0, failed: 0 });
    expect(send).not.toHaveBeenCalled();

    const broken = fakeAdmin(inDays(3), { id: 'p', months: 1, reminded_at: null });
    expect(await sendExpiryNotices(broken.client, NOW, async () => false)).toEqual({ sent: 0, failed: 1 });
    expect(broken.update).not.toHaveBeenCalled();
  });
});

describe('abonar un pedido', () => {
  const admin = (until: string | null, error: { code: string } | null = null) => {
    const query = {
      select: () => query,
      eq: () => query,
      single: async () => ({ data: { user_id: 'u', provider: 'wompi', months: 1, amount: 4.99, email: 'persona@ejemplo.com', display_name: 'Ana' } }),
    };
    return { rpc: async () => ({ data: until, error }), from: () => query } as never;
  };

  it('envía el comprobante solo cuando de verdad sumó', async () => {
    const send = vi.fn(async (_mail: { html: string }) => true);
    expect(await settleOrder(admin(inDays(31)), 'o', 'tx-1', send)).toEqual({ ok: true, credited: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0].html).toContain('No se renueva solo');

    expect(await settleOrder(admin(null), 'o', 'tx-1', send)).toEqual({ ok: true, credited: false });
    expect(await settleOrder(admin(null, { code: '23505' }), 'o', 'tx-1', send)).toEqual({ ok: false, code: '23505' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('un correo que falla no deshace el pago', async () => {
    const result = await settleOrder(admin(inDays(31)), 'o', 'tx-1', async () => {
      throw new Error('sin red');
    });
    expect(result).toEqual({ ok: true, credited: true });
  });
});
