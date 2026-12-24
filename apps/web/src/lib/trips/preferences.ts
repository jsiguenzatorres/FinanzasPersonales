import { LEGACY_TRIP_PREFERENCE_LABELS, type CatalogOption } from '@flowfinance/shared/schemas';

/**
 * Qué casillas se marcan al volver a la pantalla del viaje: las preferencias con las que se generó el último
 * itinerario. Los itinerarios nuevos guardan los ids del catálogo; los anteriores (antes de que las preferencias fueran
 * editables) guardaron códigos como «playas» y se reconocen por el nombre con el que se siembran hoy. Solo cuentan las
 * que siguen disponibles (no ocultas ni borradas).
 */
export function selectedPreferenceIds(
  itinerary: { preferences?: string[]; preference_ids?: string[] } | null,
  options: CatalogOption[],
): string[] {
  if (!itinerary) return [];
  const available = new Set(options.map((o) => o.id));
  if (itinerary.preference_ids && itinerary.preference_ids.length > 0) {
    return itinerary.preference_ids.filter((id) => available.has(id));
  }
  const names = new Set(
    (itinerary.preferences ?? []).map((value) => LEGACY_TRIP_PREFERENCE_LABELS[value] ?? value),
  );
  return options.filter((o) => names.has(o.label)).map((o) => o.id);
}
