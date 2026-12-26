import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type Row } from './fake-db';
import type { MonthlyMail, SendResult } from './mail';
import { sendOwnReports } from './own-reports';
import { monthToSend } from './period';
import type { MonthlyRun } from './run';
import { sendDebtorStatements } from './statements';

const ANA = 'a0a00000-0000-4000-8000-000000000001';
const BETO = 'b0b00000-0000-4000-8000-000000000002';

const user = (id: string, name: string): Row => ({
  id,
  email: `${name.toLowerCase()}@ejemplo.com`,
  display_name: name,
  timezone: 'America/El_Salvador',
  currency_default: 'USD',
  deleted_at: null,
});
const loan = (id: string, owner: string, extra: Row = {}): Row => ({
  id,
  user_id: owner,
  person_name: 'Persona Ejemplo',
  person_email: 'persona@ejemplo.com',
  reminders_enabled: true,
  balance: 80,
  original_amount: 100,
  linked_amount: null,
  currency: 'USD',
  delivery_method: 'cash',
  delivery_date: '2026-11-10',
  agreed_payment_date: null,
  category: null,
  transaction_id: null,
  funded_by_debt_id: null,
  status: 'active',
  ...extra,
});

function setup(extra: Record<string, Row[]> = {}) {
  const db = fakeDb({
    users: [user(ANA, 'Ana'), user(BETO, 'Beto')],
    user_settings: [ANA, BETO].map((user_id) => ({
      user_id,
      send_debtor_statements: true,
      send_monthly_report: true,
      monthly_report_period: null,
    })),
    family_loans: [loan('l1', ANA)],
    family_loan_payments: [
      { id: 'p1', user_id: ANA, loan_id: 'l1', amount: 20, paid_at: '2026-12-05' },
    ],
    ...extra,
  });
  const mails: MonthlyMail[] = [];
  let answer: SendResult = { ok: true };
  const run: MonthlyRun = {
    admin: db.client,
    // 1 de enero a mediodía en El Salvador.
    now: new Date('2027-01-01T18:00:00Z'),
    send: async (mail) => {
      mails.push(mail);
      return answer;
    },
    hasTime: () => true,
    pause: async () => {},
  };
  return { ...db, mails, run, answerWith: (result: SendResult) => (answer = result) };
}

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'secreto-de-prueba');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.ejemplo.com');
});
afterEach(() => vi.unstubAllEnvs());

describe('monthToSend', () => {
  it('los primeros cinco días toca el mes anterior completo', () => {
    expect(monthToSend('2027-01-01')).toEqual({
      period: '2026-12',
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(monthToSend('2027-03-05')?.to).toBe('2027-02-28');
    expect(monthToSend('2027-01-06')).toBeNull();
  });
});

describe('sendDebtorStatements', () => {
  it('envía el PDF a la persona, con copia oculta a quien prestó y forma de darse de baja', async () => {
    const { run, mails, tables } = setup();
    expect(await sendDebtorStatements(run)).toEqual({ sent: 1, failed: 0, pending: false });
    const [mail] = mails;
    expect(mail).toMatchObject({ to: 'persona@ejemplo.com', bcc: 'ana@ejemplo.com' });
    expect(mail!.subject).toBe('Tu estado de cuenta de diciembre 2026 con Ana');
    expect(mail!.html).toContain('$80.00');
    expect(mail!.attachment.filename).toMatch(/\.pdf$/);
    expect(mail!.attachment.content.subarray(0, 5).toString()).toBe('%PDF-');
    // La dirección de baja no lleva el correo de nadie.
    expect(mail!.unsubscribeUrl).toContain('k=statement');
    expect(mail!.unsubscribeUrl).not.toContain('persona');
    expect(tables.notifications).toMatchObject([
      { user_id: ANA, status: 'sent', related_entity_type: 'debtor_statement' },
    ]);
  });

  it('una sola vez al mes, aunque la tarea corra de nuevo', async () => {
    const { run, mails } = setup();
    await sendDebtorStatements(run);
    await sendDebtorStatements({ ...run, now: new Date('2027-01-02T18:00:00Z') });
    expect(mails).toHaveLength(1);
    await sendDebtorStatements({ ...run, now: new Date('2027-02-01T18:00:00Z') });
    expect(mails).toHaveLength(2);
  });

  it('si no sale, se intenta al día siguiente', async () => {
    const { run, mails, tables, answerWith } = setup();
    answerWith({ ok: false, reason: 'sin conexión' });
    expect(await sendDebtorStatements(run)).toMatchObject({ sent: 0, failed: 1 });
    expect(tables.notifications).toMatchObject([
      { status: 'failed', failed_reason: 'sin conexión' },
    ]);
    answerWith({ ok: true });
    await sendDebtorStatements({ ...run, now: new Date('2027-01-02T18:00:00Z') });
    expect(mails).toHaveLength(2);
  });

  it('respeta la baja de la persona y lo que apagó el usuario', async () => {
    const recipient = {
      id: 'r1',
      user_id: ANA,
      email: 'persona@ejemplo.com',
      last_sent_period: null,
    };
    const off = setup({
      statement_recipients: [{ ...recipient, enabled: true, unsubscribed_at: '2026-12-20' }],
    });
    await sendDebtorStatements(off.run);
    const disabled = setup({
      statement_recipients: [{ ...recipient, enabled: false, unsubscribed_at: null }],
    });
    await sendDebtorStatements(disabled.run);
    const all = setup({ user_settings: [{ user_id: ANA, send_debtor_statements: false }] });
    await sendDebtorStatements(all.run);
    const reminders = setup({ family_loans: [loan('l1', ANA, { reminders_enabled: false })] });
    await sendDebtorStatements(reminders.run);
    expect([off, disabled, all, reminders].flatMap((s) => s.mails)).toEqual([]);
  });

  it('no mezcla a dos usuarios que le prestaron a la misma persona', async () => {
    const { run, mails } = setup({
      family_loans: [loan('l1', ANA), loan('l2', BETO, { balance: 500, original_amount: 500 })],
    });
    await sendDebtorStatements(run);
    const byLender = new Map(mails.map((mail) => [mail.bcc, mail.html]));
    expect(byLender.get('ana@ejemplo.com')).not.toContain('$500.00');
    expect(byLender.get('beto@ejemplo.com')).toContain('$500.00');
    expect(byLender.get('beto@ejemplo.com')).not.toContain('$80.00');
  });

  it('no incluye un préstamo sin correo ni escribe a quien no debe nada', async () => {
    const { run, mails } = setup({
      family_loans: [
        loan('l1', ANA),
        loan('l2', ANA, { person_email: null, balance: 999, original_amount: 999 }),
        loan('l3', ANA, { person_email: 'pagado@ejemplo.com', balance: 0, status: 'paid' }),
        loan('l4', ANA, { person_email: 'Ana@ejemplo.com' }),
      ],
    });
    await sendDebtorStatements(run);
    expect(mails.map((mail) => mail.to)).toEqual(['persona@ejemplo.com']);
    // El importe con decimales: «999» a secas puede salir al azar en un identificador del enlace de baja.
    expect(mails[0]!.html).not.toContain('999.00');
  });

  it('los nombres no pueden meter código en el correo', async () => {
    const { run, mails } = setup({
      family_loans: [loan('l1', ANA, { person_name: '<a href="x">Ganaste</a>' })],
      users: [{ ...user(ANA, 'Ana'), display_name: 'Ana\n<b>Banco</b>' }],
    });
    await sendDebtorStatements(run);
    expect(mails[0]!.html).not.toMatch(/<a href="x"|<b>/);
    expect(mails[0]!.subject).not.toContain('\n');
  });

  it('se detiene cuando se acaba el tiempo y lo dice', async () => {
    const { run, mails } = setup();
    expect(await sendDebtorStatements({ ...run, hasTime: () => false })).toMatchObject({
      pending: true,
    });
    expect(mails).toEqual([]);
  });
});

describe('sendOwnReports', () => {
  const expense = (id: string, owner: string, amount: number, date: string): Row => ({
    id,
    user_id: owner,
    kind: 'expense',
    amount,
    currency: 'USD',
    fx_rate: null,
    transaction_date: date,
    status: 'cleared',
    category_id: null,
    account_id: null,
    card_id: null,
    collab_space_id: null,
    merchant_name: 'Tienda Ejemplo',
    description: null,
    money_class_override: null,
    deleted_at: null,
  });

  it('envía a cada quien solo lo suyo, y nada a quien no tuvo movimientos', async () => {
    const { run, mails, tables } = setup({
      transactions: [
        expense('t1', ANA, 120, '2026-12-10'),
        expense('t2', ANA, 100, '2026-11-10'),
        expense('t3', BETO, 777, '2026-11-10'),
      ],
    });
    expect(await sendOwnReports(run)).toEqual({ sent: 1, failed: 0, pending: false });
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({
      to: 'ana@ejemplo.com',
      subject: 'Tu reporte de diciembre 2026',
    });
    expect(mails[0]!.bcc).toBeUndefined();
    expect(mails[0]!.html).toContain('20 % más');
    expect(mails[0]!.html).toContain('$120.00');
    expect(mails[0]!.html).not.toContain('777');
    expect(tables.user_settings!.map((row) => row.monthly_report_period)).toEqual([
      '2026-12',
      null,
    ]);

    await sendOwnReports({ ...run, now: new Date('2027-01-02T18:00:00Z') });
    expect(mails).toHaveLength(1);
  });

  it('en marzo y abril recuerda la declaración solo a quien le toca', async () => {
    const { run, mails } = setup({
      transactions: [expense('t1', ANA, 120, '2027-03-10'), expense('t2', BETO, 50, '2027-03-10')],
      income_entries: [
        { id: 'i1', user_id: ANA, income_date: '2026-06-30', is_collected: true, deleted_at: null, amount: 1, net_amount: 1, currency: 'USD' },
      ],
    });
    await sendOwnReports({ ...run, now: new Date('2027-04-01T18:00:00Z') });
    const mailTo = (name: string) => mails.find((mail) => mail.to.startsWith(name))!.html;
    expect(mailTo('ana')).toContain('La declaración de renta de 2026 vence el 30 de abril');
    expect(mailTo('beto')).not.toContain('declaración');
  });

  it('si no sale, queda para el día siguiente', async () => {
    const { run, tables, answerWith } = setup({
      transactions: [expense('t1', ANA, 120, '2026-12-10')],
    });
    answerWith({ ok: false, reason: 'x' });
    expect(await sendOwnReports(run)).toMatchObject({ sent: 0, failed: 1 });
    expect(tables.user_settings![0]!.monthly_report_period).toBeNull();
  });
});
