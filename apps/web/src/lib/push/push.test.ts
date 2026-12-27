import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { CalendarEvent } from '@/lib/calendar/aggregate';
import { sendDailyNotices } from './daily';
import { buildNotice } from './notice';
import { pushConfig, sendFirst, type SendPush } from './send';
import { deviceName, fromToken, readSubscription, toToken } from './subscription';

const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
const sub = (endpoint: string) => ({ endpoint, keys });
const FCM = 'https://fcm.googleapis.com/fcm/send/abc';

describe('suscripción', () => {
  it('acepta solo los servicios de avisos de los navegadores', () => {
    for (const url of [
      FCM,
      'https://web.push.apple.com/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://wns2-by3p.notify.windows.com/w/?token=abc',
    ])
      expect(readSubscription(sub(url)), url).not.toBeNull();
    for (const url of [
      'http://fcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x',
      'https://fcm.googleapis.com.ejemplo.com/x',
      'https://ejemplo.com/fcm.googleapis.com',
      'https://malapush.apple.com.ejemplo.com/x',
      'https://evilpush.apple.com/x',
      'https://127.0.0.1/x',
      'http://169.254.169.254/latest',
      `${FCM}${'x'.repeat(1500)}`,
      'no es una dirección',
    ])
      expect(readSubscription(sub(url)), url).toBeNull();
  });
  it('rechaza llaves que faltan o no tienen el formato', () => {
    expect(readSubscription(null)).toBeNull();
    expect(readSubscription({ endpoint: FCM })).toBeNull();
    expect(readSubscription({ endpoint: FCM, keys: { ...keys, auth: 'corta' } })).toBeNull();
    expect(readSubscription({ endpoint: FCM, keys: { ...keys, p256dh: 5 } })).toBeNull();
  });
  it('se guarda y se vuelve a leer igual, sin campos de más', () => {
    const token = toToken({ ...sub(FCM), expirationTime: null } as never);
    expect(fromToken(token)).toEqual(sub(FCM));
    expect(fromToken('{')).toBeNull();
    expect(fromToken('null')).toBeNull();
  });
  it('nombra el dispositivo', () => {
    expect(deviceName('Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile Safari/537')).toBe(
      'Android · Chrome',
    );
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Version/18 Safari/604')).toBe(
      'iPhone · Safari',
    );
    expect(deviceName('')).toBe('Otro dispositivo');
  });
});

describe('pushConfig', () => {
  beforeEach(() => vi.unstubAllEnvs());
  it('sin llaves, o con llaves mal copiadas, los avisos quedan apagados', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('VAPID_PUBLIC_KEY', '');
    vi.stubEnv('VAPID_PRIVATE_KEY', '');
    expect(pushConfig()).toBeNull();
    vi.stubEnv('VAPID_PUBLIC_KEY', 'B'.repeat(87));
    vi.stubEnv('VAPID_PRIVATE_KEY', 'corta');
    expect(pushConfig()).toBeNull();
    vi.stubEnv('VAPID_PRIVATE_KEY', 'p'.repeat(43));
    expect(pushConfig()).not.toBeNull();
  });
});

const TODAY = '2026-12-28';
const event = (type: CalendarEvent['type'], date: string, title: string): CalendarEvent => ({
  type,
  date,
  title,
  amount: 987.65,
  currency: 'USD',
  href: `/app/${type}`,
});

describe('buildNotice', () => {
  it('un solo pendiente va en el título y abre su página', () => {
    expect(
      buildNotice(TODAY, [event('card_payment', '2026-12-31', 'Pago de Banco Ejemplo')], []),
    ).toEqual({
      title: 'En 3 días: Pago de Banco Ejemplo',
      body: 'Toca para ver los detalles.',
      url: '/app/card_payment',
      tag: 'dia-2026-12-28',
    });
  });
  it('avisa solo los días que toca', () => {
    for (const [type, date, expected] of [
      ['debt', '2026-12-29', true],
      ['debt', '2026-12-30', false],
      ['debt', TODAY, false],
      ['subscription', '2026-12-29', true],
      ['subscription', '2026-12-31', false],
      ['family_loan', TODAY, true],
      ['family_loan', '2026-12-29', false],
      ['family_loan', '2026-12-27', false],
      ['goal_deadline', TODAY, false],
      ['recurring', TODAY, false],
    ] as const)
      expect(buildNotice(TODAY, [event(type, date, 'x')], []) !== null, `${type} ${date}`).toBe(
        expected,
      );
  });
  it('junta varios en uno, sin montos ni nombres de personas', () => {
    const notice = buildNotice(
      TODAY,
      [
        event('family_loan', TODAY, 'Persona Ejemplo te debe devolver'),
        event('loan_portfolio', TODAY, 'Cuota de Persona Ejemplo'),
        event('income', TODAY, 'Ingreso esperado: Empresa Ejemplo'),
        event('subscription', '2026-12-29', 'Música'),
        event('debt', '2026-12-31', 'Pago de Crédito'),
      ],
      ['Luz'],
    )!;
    expect(notice.title).toBe('Tienes 5 pendientes');
    expect(notice.body.split('\n')).toEqual([
      'Mañana se cobra Música',
      'En 3 días: Pago de Crédito',
      'Hoy toca anotar: Luz',
      'Hoy te toca cobrar 2 préstamos',
      'Y 1 más',
    ]);
    expect(JSON.stringify(notice)).not.toMatch(/Persona|Empresa|987/);
  });
});

type Row = Record<string, unknown>;

/** Base en memoria que anota por qué columnas filtró cada consulta. */
function fakeDb(initial: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = structuredClone(initial);
  const reads: { table: string; filters: string[] }[] = [];
  let next = 1;
  const clock = '2026-12-28T14:00:00Z';
  const from = (table: string) => {
    const rows = () => (tables[table] ??= []);
    const tests: ((row: Row) => boolean)[] = [];
    const filters: string[] = [];
    let act: (found: Row[]) => Row[] = (found) => found;
    let window: [number, number] | null = null;
    const add = (column: string, test: (row: Row) => boolean) => {
      filters.push(column);
      tests.push(test);
      return chain;
    };
    const run = () => {
      let found = rows().filter((row) => tests.every((test) => test(row)));
      if (window) found = found.slice(window[0], window[1] + 1);
      return act(found);
    };
    const chain = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      not: () => chain,
      range: (a: number, b: number) => ((window = [a, b]), chain),
      eq: (k: string, v: unknown) => add(k, (r) => r[k] === v),
      is: (k: string, v: unknown) => add(k, (r) => (r[k] ?? null) === v),
      in: (k: string, v: unknown[]) => add(k, (r) => v.includes(r[k])),
      lte: (k: string, v: string) => add(k, (r) => r[k] != null && String(r[k]) <= v),
      gte: (k: string, v: string) => add(k, (r) => r[k] != null && String(r[k]) >= v),
      contains: (k: string, v: Row) =>
        add(k, (r) => Object.entries(v).every(([key, value]) => (r[k] as Row)?.[key] === value)),
      insert: (row: Row) => {
        const saved = { id: `n${next++}`, created_at: clock, ...row };
        rows().push(saved);
        act = () => [saved];
        return chain;
      },
      update: (patch: Row) => ((act = (found) => found.map((r) => Object.assign(r, patch))), chain),
      delete: () => (
        (act = (found) => ((tables[table] = rows().filter((r) => !found.includes(r))), found)),
        chain
      ),
      single: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
      maybeSingle: () => {
        reads.push({ table, filters });
        return Promise.resolve({ data: run()[0] ?? null, error: null });
      },
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
        reads.push({ table, filters });
        return Promise.resolve({ data: run(), error: null }).then(resolve, reject);
      },
    };
    return chain;
  };
  return { client: { from } as unknown as SupabaseClient<Database>, tables, reads };
}

const device = (id: string, user: string, endpoint = `${FCM}-${id}`) => ({
  id,
  user_id: user,
  platform: 'web',
  push_enabled: true,
  device_token: toToken(sub(endpoint)),
});
const debt = (user: string, name: string) => ({
  id: `d-${name}`,
  user_id: user,
  name,
  status: 'active',
  next_payment_date: '2026-12-29',
  next_payment_amount: 50,
  currency: 'USD',
  current_balance: 100,
  original_amount: 100,
});
const config = { publicKey: 'x', privateKey: 'y' };
const now = new Date('2026-12-28T14:00:00Z');

describe('sendDailyNotices', () => {
  beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));

  it('manda a cada quien solo lo suyo, y una segunda vez no repite', async () => {
    const db = fakeDb({
      devices: [
        device('1', 'ana'),
        device('2', 'beto'),
        device('3', 'beto'),
        device('4', 'sin-nada'),
        { ...device('5', 'ana'), push_enabled: false },
      ],
      debts: [debt('ana', 'Crédito A'), debt('beto', 'Crédito B')],
    });
    const send = vi.fn<SendPush>(async () => 'sent');
    expect(await sendDailyNotices(db.client, { now, send, config })).toEqual({
      sent: 2,
      failed: 0,
      nothing: 1,
      pending: 0,
    });
    const got = send.mock.calls
      .map(([, to, notice]) => [to.endpoint.slice(-1), notice.title])
      .sort();
    expect(got).toEqual([
      ['1', 'Mañana: Pago de Crédito A'],
      ['2', 'Mañana: Pago de Crédito B'],
      ['3', 'Mañana: Pago de Crédito B'],
    ]);
    expect(db.tables.notifications).toHaveLength(2);
    expect(db.tables.notifications![0]).toMatchObject({ channel: 'push', status: 'sent' });

    await sendDailyNotices(db.client, { now, send, config });
    expect(send).toHaveBeenCalledTimes(3);
    await sendDailyNotices(db.client, { now: new Date('2026-12-26T14:00:00Z'), send, config });
    expect(send).toHaveBeenCalledTimes(6);
  });

  it('con la llave de servicio, ninguna lectura de datos queda sin filtrar por usuario', async () => {
    const db = fakeDb({
      devices: [device('1', 'ana')],
      loan_portfolio: [
        {
          id: 'l1',
          user_id: 'ana',
          borrower_name: 'Persona Ejemplo',
          status: 'active',
          currency: 'USD',
          amortization: [
            { scheduled_date: TODAY, payment: 10 },
            { scheduled_date: '2027-01-28', payment: 10 },
          ],
        },
      ],
    });
    const send = vi.fn<SendPush>(async () => 'sent');
    await sendDailyNotices(db.client, { now, send, config });
    expect(send.mock.calls[0]![2].title).toBe('Hoy te toca cobrar un préstamo');
    const open = db.reads.filter(
      ({ table, filters }) =>
        !filters.includes('user_id') && !['devices', 'notifications'].includes(table),
    );
    // Los pagos se buscan por los préstamos de esa persona.
    expect(open).toEqual([{ table: 'loan_payments', filters: ['loan_id'] }]);
    expect(db.reads.length).toBeGreaterThan(9);
  });

  it('avisa una sola vez cada nivel de una categoría del presupuesto', async () => {
    const category = (id: string, status: string, name: string) => ({
      id,
      budget_id: 'b1',
      status,
      categories: { name },
    });
    const db = fakeDb({
      devices: [device('1', 'ana')],
      budgets: [{ id: 'b1', user_id: 'ana', period_start: '2026-12-01', period_end: '2026-12-31' }],
      budget_categories: [
        category('c1', 'warning', 'Transporte'),
        category('c2', 'on_track', 'Hogar'),
      ],
    });
    const send = vi.fn<SendPush>(async () => 'sent');
    const run = (day: number) =>
      sendDailyNotices(db.client, { now: new Date(`2026-12-${day}T14:00:00Z`), send, config });
    await run(28);
    expect(send.mock.calls[0]![2]).toMatchObject({
      title: 'Vas cerca del límite de Transporte',
      url: '/app/presupuesto',
    });
    await run(29);
    expect(send).toHaveBeenCalledTimes(1);

    db.tables.budget_categories![0]!.status = 'over';
    await run(30);
    expect(send.mock.calls[1]![2].title).toBe('Ya gastaste todo el presupuesto de Transporte');
    // Si baja de nivel no se vuelve a avisar.
    db.tables.budget_categories![0]!.status = 'warning';
    await run(31);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('no avisa lo que la persona apagó, y sí lo de los demás', async () => {
    const db = fakeDb({
      devices: [device('1', 'ana'), device('2', 'beto')],
      debts: [debt('ana', 'Crédito A'), debt('beto', 'Crédito B')],
      user_settings: [{ user_id: 'ana', notif_channels: { push_muted: ['cards'] } }],
    });
    const send = vi.fn<SendPush>(async () => 'sent');
    expect(await sendDailyNotices(db.client, { now, send, config })).toMatchObject({
      sent: 1,
      nothing: 1,
    });
    expect(send.mock.calls[0]![2].title).toBe('Mañana: Pago de Crédito B');
  });

  it('una cuota ya pagada por adelantado no se avisa', async () => {
    const db = fakeDb({
      devices: [device('1', 'ana')],
      loan_portfolio: [
        {
          id: 'l1',
          user_id: 'ana',
          borrower_name: 'x',
          status: 'active',
          currency: 'USD',
          amortization: [{ scheduled_date: TODAY, payment: 10 }],
        },
      ],
      loan_payments: [{ loan_id: 'l1' }],
    });
    const send = vi.fn<SendPush>(async () => 'sent');
    await sendDailyNotices(db.client, { now, send, config });
    expect(send).not.toHaveBeenCalled();
  });

  it('olvida el teléfono que ya no recibe y la dirección que no es de un navegador', async () => {
    const db = fakeDb({
      devices: [
        device('1', 'ana'),
        device('2', 'ana'),
        { ...device('3', 'ana'), device_token: '{"endpoint":"http://127.0.0.1/"}' },
      ],
      debts: [debt('ana', 'Crédito A')],
    });
    const send = vi.fn<SendPush>(async (_, to) => (to.endpoint.endsWith('2') ? 'gone' : 'sent'));
    expect(await sendDailyNotices(db.client, { now, send, config })).toMatchObject({ sent: 1 });
    expect(send).toHaveBeenCalledTimes(2);
    expect(db.tables.devices!.map((d) => d.id)).toEqual(['1']);
  });

  it('el fallo de una persona no deja a las demás sin aviso, y sin llaves no hace nada', async () => {
    const db = fakeDb({
      devices: [device('1', 'ana'), device('2', 'beto')],
      debts: [debt('ana', 'Crédito A'), debt('beto', 'Crédito B')],
    });
    const send = vi.fn<SendPush>(async (_, to) => {
      if (to.endpoint.endsWith('1')) throw new Error('red');
      return 'sent';
    });
    expect(await sendDailyNotices(db.client, { now, send, config: null })).toMatchObject({
      sent: 0,
    });
    expect(db.reads).toHaveLength(0);
    expect(await sendDailyNotices(db.client, { now, send, config })).toMatchObject({
      sent: 1,
      failed: 1,
    });
  });
});

describe('sendFirst', () => {
  const notice = { title: 't', body: 'b', url: '/app', tag: 'x' };
  it('insiste mientras el servicio todavía no reconoce el alta, y para en cuanto sale', async () => {
    const answers = ['gone', 'failed', 'sent', 'sent'] as const;
    let call = 0;
    const send = vi.fn<SendPush>(async () => answers[call++]!);
    expect(await sendFirst(config, sub(FCM), notice, send, [0, 1, 1, 1])).toBe(true);
    expect(send).toHaveBeenCalledTimes(3);
  });
  it('se rinde al final', async () => {
    const send = vi.fn<SendPush>(async () => 'gone');
    expect(await sendFirst(config, sub(FCM), notice, send, [0, 1])).toBe(false);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
