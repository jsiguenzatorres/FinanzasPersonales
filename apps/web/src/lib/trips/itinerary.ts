'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createFinnClient } from '@flowfinance/finn/client';
import { buildTripItineraryPrompt } from '@flowfinance/finn/prompts/trip-itinerary';
import { generateItineraryInputSchema } from '@flowfinance/shared/schemas';
import { resolveCatalogItems } from '@/lib/catalogs/queries';
import { takeAiUse } from '@/lib/finn/daily-limit';
import { aiPermissionError } from '@/lib/finn/permission';
import { returnUse, takeQuota } from '@/lib/plans/usage';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function generateTripItineraryAction(formData: FormData) {
  const tripId = formData.get('trip_id');
  if (typeof tripId !== 'string') return;

  // Cada casilla marcada trae el id de una preferencia del catálogo del usuario.
  const preferenceIds = formData.getAll('preferences').map(String);
  const parsed = generateItineraryInputSchema.safeParse({
    trip_id: tripId,
    preference_ids: preferenceIds,
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Elige al menos una preferencia.';
    redirect(`/app/viajes/${tripId}?error=` + encodeURIComponent(message));
  }

  if (!process.env.GEMINI_API_KEY) {
    redirect(`/app/viajes/${tripId}?error=` + encodeURIComponent('El itinerario con Google Maps necesita GEMINI_API_KEY (no existe en OpenRouter).'));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // El nombre de cada preferencia es la frase que lee el modelo; se toma del catálogo, no de lo que llegó del formulario.
  const chosen = await resolveCatalogItems(supabase, 'trip_preference', parsed.data.preference_ids);
  if (!chosen || chosen.length === 0) {
    redirect(
      `/app/viajes/${tripId}?error=` + encodeURIComponent('Elige tus preferencias de la lista.'),
    );
  }
  const preferenceNames = chosen!.map((item) => item.label);

  const { data: trip } = await supabase
    .from('trips')
    .select('destination, start_date, end_date, travelers_count, budget, budget_currency')
    .eq('id', tripId)
    .single();

  if (!trip) {
    redirect('/app/viajes?error=' + encodeURIComponent('No se encontró el viaje.'));
  }

  const aiOff = await aiPermissionError(supabase, user!.id);
  if (aiOff) redirect(`/app/viajes/${tripId}?error=` + encodeURIComponent(aiOff));

  const limited = takeAiUse(user!.id, 'itinerary');
  if (limited) redirect(`/app/viajes/${tripId}?error=` + encodeURIComponent(limited));

  const { data: profile } = await supabase.from('users').select('plan, plus_until, is_superadmin').eq('id', user!.id).single();
  const quota = await takeQuota(supabase, profile, 'itinerary');
  if (!quota.ok) redirect(`/app/viajes/${tripId}?error=` + encodeURIComponent(quota.error));

  const client = createFinnClient({ apiKey: process.env.GEMINI_API_KEY });
  const prompt = buildTripItineraryPrompt({
    destination: trip!.destination,
    startDate: trip!.start_date,
    endDate: trip!.end_date,
    travelersCount: trip!.travelers_count,
    budget: trip!.budget,
    budgetCurrency: trip!.budget_currency,
    preferences: preferenceNames,
  });

  try {
    const result = await client.generateGroundedItinerary(prompt);

    await supabase
      .from('trips')
      .update({
        ai_itinerary: {
          generated_at: new Date().toISOString(),
          // Lo que se le pidió a MiCartera en ese momento: los nombres, aunque la preferencia se renombre después.
          preferences: preferenceNames,
          preference_ids: chosen!.map((item) => item.id),
          markdown: result.markdown,
          sources: result.sources,
        },
      })
      .eq('id', tripId);
  } catch (err) {
    console.error('[WanderFinance itinerary] error:', err);
    await returnUse(quota.useId);
    redirect(`/app/viajes/${tripId}?error=` + encodeURIComponent('No se pudo generar el itinerario. Intenta de nuevo.'));
  }

  revalidatePath(`/app/viajes/${tripId}`);
  redirect(`/app/viajes/${tripId}`);
}
