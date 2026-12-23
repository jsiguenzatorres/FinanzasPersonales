import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendMock = vi.fn();
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: sendMock };
  },
}));

const { buildLoanReminderEmail, escapeHtml, sanitizeForSubject, sendLoanReminderEmail } = await import('./email');
type Input = Parameters<typeof buildLoanReminderEmail>[0];

const UNSUB = 'https://app.test/api/recordatorios/baja?k=family_loan&id=abc&s=firma';

function input(overrides: Partial<Input> = {}): Input {
  return {
    to: 'deudor@test.com',
    bcc: 'titular@test.com',
    lenderName: 'Juan Pérez',
    personName: 'María',
    amount: 125.5,
    currency: 'USD',
    dueDate: '2026-12-31',
    trigger: 'preventive_3d',
    sourceLabel: 'préstamo',
    unsubscribeUrl: UNSUB,
    ...overrides,
  };
}

describe('escapeHtml', () => {
  it('escapa los caracteres que permiten inyectar HTML', () => {
    expect(escapeHtml(`<script>alert("x")</script> & 'y'`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;',
    );
  });

  it('deja intacto el texto normal, con tildes y emojis', () => {
    expect(escapeHtml('José Ñandú 💛')).toBe('José Ñandú 💛');
  });
});

describe('sanitizeForSubject', () => {
  it('quita saltos de línea y caracteres de control', () => {
    expect(sanitizeForSubject('Juan\r\nBcc: otro@x.com\u0000')).toBe('Juan Bcc: otro@x.com');
  });

  it('recorta los nombres larguísimos', () => {
    const out = sanitizeForSubject('x'.repeat(500));
    expect(out.length).toBeLessThanOrEqual(60);
    expect(out.endsWith('…')).toBe(true);
  });
});

describe('buildLoanReminderEmail', () => {
  const variants: Array<[string, Partial<Input>]> = [
    ['familiar preventivo 3d', { sourceLabel: 'préstamo', trigger: 'preventive_3d' }],
    ['familiar preventivo 2d', { sourceLabel: 'préstamo', trigger: 'preventive_2d' }],
    ['familiar vencido', { sourceLabel: 'préstamo', trigger: 'overdue' }],
    ['cuota preventiva 3d', { sourceLabel: 'cuota', trigger: 'preventive_3d' }],
    ['cuota preventiva 2d', { sourceLabel: 'cuota', trigger: 'preventive_2d' }],
    ['cuota vencida', { sourceLabel: 'cuota', trigger: 'overdue' }],
  ];

  it.each(variants)('%s: incluye el enlace de baja', (_name, overrides) => {
    const { html } = buildLoanReminderEmail(input(overrides));
    // En un atributo HTML el & debe ir como &amp;
    expect(html).toContain(`href="${UNSUB.replace(/&/g, '&amp;')}"`);
    expect(html).toContain('deja de recibirlos aquí');
  });

  it.each(variants)('%s: nombres con HTML no se convierten en etiquetas', (_name, overrides) => {
    const { html, subject } = buildLoanReminderEmail(
      input({
        ...overrides,
        personName: '<img src=x onerror=alert(1)>',
        lenderName: '<a href="https://phishing.test">Banco</a>',
      }),
    );
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<a href="https://phishing.test"');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    // El asunto es texto plano: sin saltos de línea ni escapes HTML
    expect(subject).not.toMatch(/[\r\n]/);
  });

  it('un nombre con saltos de línea no rompe el asunto', () => {
    const { subject } = buildLoanReminderEmail(input({ lenderName: 'Juan\r\nBcc: victima@x.com' }));
    expect(subject).not.toMatch(/[\r\n]/);
  });

  it('muestra el monto y la fecha', () => {
    const { html } = buildLoanReminderEmail(input({ amount: 125.5, dueDate: '2026-12-31' }));
    expect(html).toContain('2026-12-31');
    expect(html).toMatch(/125[.,]50/);
  });
});

describe('sendLoanReminderEmail', () => {
  beforeEach(() => {
    sendMock.mockReset();
    vi.stubEnv('RESEND_API_KEY', 're_test_key');
    vi.stubEnv('EMAIL_FROM', 'NovaCashtera <recordatorios@test.com>');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('envía con los encabezados de baja con un clic (RFC 8058) y copia oculta al titular', async () => {
    sendMock.mockResolvedValue({ error: null });

    const result = await sendLoanReminderEmail(input());

    expect(result).toEqual({ ok: true });
    expect(sendMock).toHaveBeenCalledOnce();
    expect(sendMock.mock.calls[0]![0]).toMatchObject({
      to: 'deudor@test.com',
      bcc: 'titular@test.com',
      headers: {
        'List-Unsubscribe': `<${UNSUB}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
  });

  it('devuelve el motivo si Resend responde con error', async () => {
    sendMock.mockResolvedValue({ error: { message: 'dominio no verificado' } });
    expect(await sendLoanReminderEmail(input())).toEqual({ ok: false, reason: 'dominio no verificado' });
  });

  it('no intenta enviar si faltan las variables de Resend', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    const result = await sendLoanReminderEmail(input());
    expect(result.ok).toBe(false);
    expect(sendMock).not.toHaveBeenCalled();
  });
});
