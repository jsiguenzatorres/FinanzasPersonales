import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button, Card, CardContent, Input, Label } from '@flowfinance/ui';
import { TRIP_EXPENSE_BEHAVIOR_LABELS } from '@flowfinance/shared/schemas';
import { CatalogChecklist } from '@/components/catalog-checklist';
import { CatalogSelect } from '@/components/catalog-select';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchCatalogLabels, typeLabel } from '@/lib/catalogs/labels';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { deleteTripAction, createTripExpenseAction, deleteTripExpenseAction } from '@/lib/trips/actions';
import { fetchTripWeatherAction } from '@/lib/trips/weather-action';
import { generateTripItineraryAction } from '@/lib/trips/itinerary';
import { selectedPreferenceIds } from '@/lib/trips/preferences';
import type { WeatherEstimate } from '@/lib/trips/weather';
import { todayIn } from '@flowfinance/shared/utils';

const STATUS_LABELS: Record<string, string> = {
  planning: 'Planeando',
  active: 'En curso',
  completed: 'Completado',
  cancelled: 'Cancelado',
};

/** Render muy simple de markdown — encabezados ## y listas, sin dependencia nueva. */
function renderItineraryMarkdown(markdown: string) {
  const lines = markdown.split('\n').filter((l) => l.trim());
  return (
    <div className="space-y-1.5 text-sm">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('##')) {
          return (
            <p key={i} className="pt-2 font-display text-base text-landing-terracotta first:pt-0">
              {trimmed.replace(/^#+\s*/, '')}
            </p>
          );
        }
        if (trimmed.startsWith('-') || trimmed.startsWith('*')) {
          return (
            <p key={i} className="pl-3 text-muted-foreground">
              • {trimmed.replace(/^[-*]\s*/, '')}
            </p>
          );
        }
        return (
          <p key={i} className="text-muted-foreground">
            {trimmed}
          </p>
        );
      })}
    </div>
  );
}

export default async function TripDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const { data: trip } = await supabase.from('trips').select('*').eq('id', id).single();
  if (!trip) notFound();

  const [{ data: expenses }, categoryOptions, categoryLabels, preferenceOptions] = await Promise.all([
    supabase
      .from('trip_expenses')
      .select('*')
      .eq('trip_id', id)
      .order('expense_date', { ascending: false }),
    fetchCatalogOptions(supabase, 'trip_expense_category'),
    fetchCatalogLabels(supabase, 'trip_expense_category'),
    fetchCatalogOptions(supabase, 'trip_preference'),
  ]);

  const fmt = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency: trip.budget_currency }).format(n);
  const spentPct = trip.budget > 0 ? (trip.actual_spent / trip.budget) * 100 : 0;
  const today = todayIn(null);

  const destinationInfo = trip.destination_info as { weather?: WeatherEstimate } | null;
  const weather = destinationInfo?.weather;
  const itinerary = trip.ai_itinerary as {
    generated_at: string;
    /** Nombres con los que se pidió (los itinerarios anteriores al catálogo guardaron códigos como «playas»). */
    preferences: string[];
    /** Ids de las preferencias del catálogo; no existe en los itinerarios anteriores. */
    preference_ids?: string[];
    markdown: string;
    sources: Array<{ title: string; uri: string }>;
  } | null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href="/app/viajes" className="text-sm text-muted-foreground hover:underline">
        ← Viajes
      </Link>

      <Card>
        <CardContent className="space-y-3 py-5">
          <div>
            <p className="font-display text-xl">{trip.destination}</p>
            <p className="text-sm text-muted-foreground">
              {trip.start_date} → {trip.end_date} · {trip.travelers_count} viajero
              {trip.travelers_count === 1 ? '' : 's'} · {STATUS_LABELS[trip.status] ?? trip.status}
            </p>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full ${spentPct > 100 ? 'bg-ff-red' : 'bg-ff-green'}`}
              style={{ width: `${Math.min(spentPct, 100)}%` }}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {fmt(trip.actual_spent)} gastado de {fmt(trip.budget)} ({spentPct.toFixed(0)}%)
          </p>

          {trip.notes && <p className="text-sm text-muted-foreground">{trip.notes}</p>}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/viajes/${id}/editar`}>Editar</Link>
            </Button>
            <form action={deleteTripAction}>
              <input type="hidden" name="trip_id" value={id} />
              <Button type="submit" variant="ghost" size="sm" className="text-ff-red">
                Eliminar
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>

      {/* ── Clima ──────────────────────────────────────────────────── */}
      <Card>
        <CardContent className="space-y-3 py-5">
          <p className="text-sm font-medium">Clima</p>
          {weather ? (
            <>
              <p className="text-sm text-muted-foreground">
                {weather.is_forecast ? 'Pronóstico real' : 'Promedio histórico de esta época del año'}
              </p>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="font-mono text-lg text-ff-red">{weather.avg_high_c}°C</p>
                  <p className="text-xs text-muted-foreground">Máxima</p>
                </div>
                <div>
                  <p className="font-mono text-lg text-ff-blue">{weather.avg_low_c}°C</p>
                  <p className="text-xs text-muted-foreground">Mínima</p>
                </div>
                <div>
                  <p className="font-mono text-lg text-ff-yellow">{weather.avg_precipitation_mm}mm</p>
                  <p className="text-xs text-muted-foreground">Lluvia/día</p>
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">Aún no has consultado el clima de este viaje.</p>
          )}
          <form action={fetchTripWeatherAction}>
            <input type="hidden" name="trip_id" value={id} />
            <Button type="submit" variant="outline" size="sm">
              {weather ? 'Actualizar clima' : 'Consultar clima'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* ── Itinerario ─────────────────────────────────────────────── */}
      <Card>
        <CardContent className="space-y-3 py-5">
          <p className="text-sm font-medium">Itinerario sugerido</p>

          {itinerary ? (
            <>
              {renderItineraryMarkdown(itinerary.markdown)}
              {itinerary.sources.length > 0 && (
                <div className="border-t border-border pt-3">
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    Lugares verificados en Google Maps:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {itinerary.sources.map((s, i) => (
                      <a
                        key={i}
                        href={s.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-full border border-border px-2.5 py-1 text-xs text-primary hover:underline"
                      >
                        {s.title} ↗
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              Elige tus preferencias y MiCartera arma un itinerario día por día con lugares reales (datos de
              Google Maps, no inventados).
            </p>
          )}

          <form action={generateTripItineraryAction} className="space-y-3 border-t border-border pt-3">
            <input type="hidden" name="trip_id" value={id} />
            <CatalogChecklist
              kind="trip_preference"
              name="preferences"
              label="¿Qué te gustaría hacer?"
              options={preferenceOptions}
              defaultSelected={selectedPreferenceIds(itinerary, preferenceOptions)}
            />
            <Button type="submit" size="sm">
              {itinerary ? 'Regenerar itinerario' : 'Generar itinerario'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* ── Gastos del viaje ───────────────────────────────────────── */}
      <Card>
        <CardContent className="space-y-3 py-5">
          <p className="text-sm font-medium">Registrar gasto</p>
          <form action={createTripExpenseAction} className="grid grid-cols-2 gap-3">
            <input type="hidden" name="trip_id" value={id} />
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="description">Descripción</Label>
              <Input id="description" name="description" required placeholder="Cena en el centro" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="amount_local">Monto</Label>
              <Input id="amount_local" name="amount_local" type="number" step="0.01" min="0.01" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="currency_local">Moneda</Label>
              <Input id="currency_local" name="currency_local" required maxLength={3} defaultValue={trip.budget_currency} />
            </div>
            <div className="col-span-2">
              <CatalogSelect
                kind="trip_expense_category"
                name="category_id"
                label="Categoría"
                options={categoryOptions}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="expense_date">Fecha</Label>
              <Input id="expense_date" name="expense_date" type="date" required defaultValue={today} />
            </div>
            <Button type="submit" size="sm" className="col-span-2">
              Agregar gasto
            </Button>
          </form>

          {expenses && expenses.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              {expenses.map((exp) => (
                <div key={exp.id} className="flex items-center justify-between text-sm">
                  <div>
                    <p>{exp.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {typeLabel(categoryLabels, exp.category_id, exp.category, TRIP_EXPENSE_BEHAVIOR_LABELS)} ·{' '}
                      {exp.expense_date}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-ff-red">
                      {new Intl.NumberFormat('es-SV', { style: 'currency', currency: exp.currency_local }).format(
                        exp.amount_local,
                      )}
                    </span>
                    <form action={deleteTripExpenseAction}>
                      <input type="hidden" name="expense_id" value={exp.id} />
                      <input type="hidden" name="trip_id" value={id} />
                      <button
                        type="submit"
                        className="text-xs text-muted-foreground transition-all duration-150 hover:text-ff-red active:scale-90"
                      >
                        ✕
                      </button>
                    </form>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Button asChild variant="outline" className="w-full">
        <Link href="/app/viajes">Volver</Link>
      </Button>
    </div>
  );
}
