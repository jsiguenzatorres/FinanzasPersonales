import { beforeEach, describe, expect, it, vi } from 'vitest';

class RedirectSignal extends Error {
  constructor(public url: string) {
    super(`REDIRECT:${url}`);
  }
}

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new RedirectSignal(url);
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const generateGroundedItinerary = vi.fn();
vi.mock('@flowfinance/finn/client', () => ({
  createFinnClient: vi.fn(() => ({ generateGroundedItinerary })),
}));

const aiPermissionError = vi.fn();
vi.mock('@/lib/finn/permission', () => ({ aiPermissionError: () => aiPermissionError() }));

const takeQuota = vi.fn();
const returnUse = vi.fn();
vi.mock('@/lib/plans/usage', () => ({
  takeQuota: (...args: unknown[]) => takeQuota(...args),
  returnUse: (...args: unknown[]) => returnUse(...args),
}));

const resolveItems = vi.fn();
vi.mock('@/lib/catalogs/queries', () => ({
  resolveCatalogItems: (...args: unknown[]) => resolveItems(...args),
}));

const TRIP = {
  destination: 'Destino Ejemplo',
  start_date: '2027-03-01',
  end_date: '2027-03-03',
  travelers_count: 2,
  budget: 900,
  budget_currency: 'USD',
};
const tripSingle = vi.fn();
const updateEq = vi.fn();
const updateMock = vi.fn(() => ({ eq: updateEq }));
const mockSupabase = {
  auth: { getUser: vi.fn(() => Promise.resolve({ data: { user: { id: 'u1' } } })) },
  from: vi.fn(() => ({
    select: () => ({ eq: () => ({ single: tripSingle }) }),
    update: updateMock,
  })),
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { generateTripItineraryAction } = await import('./itinerary');

const TRIP_ID = '11111111-1111-4111-8111-111111111111';
const PREF_A = '22222222-2222-4222-8222-222222222222';
const PREF_B = '33333333-3333-4333-8333-333333333333';

function form(preferences: string[], tripId: string = TRIP_ID): FormData {
  const fd = new FormData();
  fd.set('trip_id', tripId);
  for (const p of preferences) fd.append('preferences', p);
  return fd;
}

async function redirectOf(fn: () => Promise<void>): Promise<string> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof RedirectSignal) return err.url;
    throw err;
  }
  throw new Error('no redirigió');
}

beforeEach(() => {
  vi.clearAllMocks();
  takeQuota.mockResolvedValue({ ok: true, useId: 'uso1' });
  process.env.GEMINI_API_KEY = 'clave-de-prueba';
  aiPermissionError.mockResolvedValue(null);
  tripSingle.mockResolvedValue({ data: TRIP });
  resolveItems.mockResolvedValue([
    { id: PREF_A, label: 'Playas', behavior: null },
    { id: PREF_B, label: 'Senderismo en volcanes', behavior: null },
  ]);
  generateGroundedItinerary.mockResolvedValue({ markdown: '## Día 1', sources: [] });
  updateEq.mockResolvedValue({ error: null });
});

describe('generateTripItineraryAction', () => {
  it('con la IA apagada no le envía nada al modelo', async () => {
    aiPermissionError.mockResolvedValue('apagada');
    const url = await redirectOf(() => generateTripItineraryAction(form([PREF_A])));
    expect(url).toContain('?error=apagada');
    expect(generateGroundedItinerary).not.toHaveBeenCalled();
  });

  it('sin preferencias marcadas avisa y no llama al modelo', async () => {
    const url = await redirectOf(() => generateTripItineraryAction(form([])));
    expect(url).toContain(`/app/viajes/${TRIP_ID}?error=`);
    expect(decodeURIComponent(url)).toContain('Elige al menos una preferencia');
    expect(generateGroundedItinerary).not.toHaveBeenCalled();
  });

  it('un valor que no es un id (el formulario de antes enviaba «playas») se rechaza', async () => {
    const url = await redirectOf(() => generateTripItineraryAction(form(['playas'])));
    expect(url).toContain('?error=');
    expect(generateGroundedItinerary).not.toHaveBeenCalled();
  });

  it('una preferencia que no es del usuario, está oculta o no existe se rechaza', async () => {
    resolveItems.mockResolvedValue(null);
    const url = await redirectOf(() => generateTripItineraryAction(form([PREF_A])));
    expect(decodeURIComponent(url)).toContain('Elige tus preferencias de la lista.');
    expect(generateGroundedItinerary).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('sin clave de Gemini avisa antes de tocar el catálogo', async () => {
    delete process.env.GEMINI_API_KEY;
    const url = await redirectOf(() => generateTripItineraryAction(form([PREF_A])));
    expect(decodeURIComponent(url)).toContain('GEMINI_API_KEY');
    expect(resolveItems).not.toHaveBeenCalled();
  });

  it('el modelo recibe los NOMBRES del catálogo, no lo que llegó del formulario', async () => {
    await redirectOf(() => generateTripItineraryAction(form([PREF_A, PREF_B])));
    expect(resolveItems).toHaveBeenCalledWith(mockSupabase, 'trip_preference', [PREF_A, PREF_B]);
    const prompt = generateGroundedItinerary.mock.calls[0]![0] as string;
    expect(prompt).toContain('Preferencias del viajero: playas, senderismo en volcanes.');
  });

  it('guarda el itinerario con los nombres y los ids con los que se pidió, y vuelve al viaje', async () => {
    const url = await redirectOf(() => generateTripItineraryAction(form([PREF_A, PREF_B])));
    expect(url).toBe(`/app/viajes/${TRIP_ID}`);
    expect(updateMock).toHaveBeenCalledWith({
      ai_itinerary: expect.objectContaining({
        preferences: ['Playas', 'Senderismo en volcanes'],
        preference_ids: [PREF_A, PREF_B],
        markdown: '## Día 1',
        sources: [],
      }),
    });
  });

  it('si el modelo falla no guarda nada y avisa', async () => {
    generateGroundedItinerary.mockRejectedValue(new Error('sin servicio'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const url = await redirectOf(() => generateTripItineraryAction(form([PREF_A])));
    expect(decodeURIComponent(url)).toContain('No se pudo generar el itinerario');
    expect(updateMock).not.toHaveBeenCalled();
    expect(returnUse).toHaveBeenCalledWith('uso1');
  });

  it('sin cupo del mes no llama al modelo', async () => {
    takeQuota.mockResolvedValue({ ok: false, error: 'Ya usaste tu cupo de este mes: 1 itinerario.' });
    const url = await redirectOf(() => generateTripItineraryAction(form([PREF_A])));
    expect(decodeURIComponent(url)).toContain('cupo de este mes');
    expect(generateGroundedItinerary).not.toHaveBeenCalled();
  });
});
