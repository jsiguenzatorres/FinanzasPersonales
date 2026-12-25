import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const eqMock = vi.fn();
const updateMock = vi.fn(() => ({ eq: eqMock }));
const fromMock = vi.fn(() => ({ update: updateMock }));

vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: vi.fn(() => ({ from: fromMock })),
}));

const { GET, POST } = await import('@/app/api/recordatorios/baja/route');
const { buildUnsubscribeUrl } = await import('./unsubscribe');

const ID = '3f2b8a1e-5c4d-4e6f-8a9b-0c1d2e3f4a5b';

beforeEach(() => {
  vi.clearAllMocks();
  eqMock.mockResolvedValue({ error: null });
  vi.stubEnv('CRON_SECRET', 'secreto-de-prueba');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.test');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function validUrl(kind: 'family_loan' | 'loan_portfolio' = 'family_loan') {
  return buildUnsubscribeUrl(kind, ID)!;
}

describe('GET /api/recordatorios/baja', () => {
  it('con un enlace válido muestra la confirmación y NO apaga nada todavía', async () => {
    const res = await GET(new Request(validUrl()));
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(html).toContain('<form method="post"');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('con una firma alterada responde 400 y no muestra el formulario', async () => {
    const res = await GET(new Request(validUrl().replace(/s=.{5}/, 's=XXXXX')));
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain('<form');
  });

  it('sin parámetros responde 400', async () => {
    expect((await GET(new Request('https://app.test/api/recordatorios/baja'))).status).toBe(400);
  });
});

describe('POST /api/recordatorios/baja', () => {
  it('apaga los recordatorios del préstamo familiar firmado', async () => {
    const res = await POST(new Request(validUrl('family_loan'), { method: 'POST' }));

    expect(res.status).toBe(200);
    expect(fromMock).toHaveBeenCalledWith('family_loans');
    expect(updateMock).toHaveBeenCalledWith({ reminders_enabled: false });
    expect(eqMock).toHaveBeenCalledWith('id', ID);
  });

  it('apaga los recordatorios del préstamo de cartera firmado', async () => {
    await POST(new Request(validUrl('loan_portfolio'), { method: 'POST' }));
    expect(fromMock).toHaveBeenCalledWith('loan_portfolio');
    expect(eqMock).toHaveBeenCalledWith('id', ID);
  });

  it('la baja del estado de cuenta queda anotada para esa persona', async () => {
    const res = await POST(new Request(buildUnsubscribeUrl('statement', ID)!, { method: 'POST' }));
    expect(res.status).toBe(200);
    expect(fromMock).toHaveBeenCalledWith('statement_recipients');
    expect(updateMock).toHaveBeenCalledWith({ unsubscribed_at: expect.any(String) });
    expect(eqMock).toHaveBeenCalledWith('id', ID);
  });

  it('la del reporte mensual solo apaga ese reporte', async () => {
    await POST(new Request(buildUnsubscribeUrl('monthly_report', ID)!, { method: 'POST' }));
    expect(fromMock).toHaveBeenCalledWith('user_settings');
    expect(updateMock).toHaveBeenCalledWith({ send_monthly_report: false });
    expect(eqMock).toHaveBeenCalledWith('user_id', ID);
  });

  it('una firma no sirve para apagar otra cosa', async () => {
    const url = buildUnsubscribeUrl('statement', ID)!.replace('k=statement', 'k=monthly_report');
    expect((await POST(new Request(url, { method: 'POST' }))).status).toBe(400);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('acepta el POST de un clic que mandan los clientes de correo (RFC 8058)', async () => {
    const res = await POST(
      new Request(validUrl(), {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'List-Unsubscribe=One-Click',
      }),
    );
    expect(res.status).toBe(200);
    expect(updateMock).toHaveBeenCalledOnce();
  });

  it('no toca la base si la firma no corresponde al préstamo', async () => {
    const other = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
    const res = await POST(new Request(validUrl().replace(ID, other), { method: 'POST' }));
    expect(res.status).toBe(400);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('no toca la base con un tipo que no sea de préstamo, aunque traiga firma', async () => {
    const res = await POST(new Request(validUrl().replace('family_loan', 'users'), { method: 'POST' }));
    expect(res.status).toBe(400);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('no toca la base si el id no es un UUID', async () => {
    const res = await POST(new Request(validUrl().replace(ID, '1 or 1=1'), { method: 'POST' }));
    expect(res.status).toBe(400);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('responde 500 (no un falso "listo") si la base falla', async () => {
    eqMock.mockResolvedValue({ error: { message: 'boom' } });
    const res = await POST(new Request(validUrl(), { method: 'POST' }));
    expect(res.status).toBe(500);
  });
});
