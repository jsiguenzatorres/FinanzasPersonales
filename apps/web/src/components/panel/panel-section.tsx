import { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadPanelData } from '@/lib/dashboard/panel/load';
import { loadSavedViews } from '@/lib/saved-views/load';
import { HomePanel } from './home-panel';

/** Carga desde enero del año pasado: alcanza para comparar cualquier período de este año con el anterior. */
export async function PanelSection({
  userId,
  currency,
  today,
  query,
}: {
  userId: string;
  currency: string;
  today: string;
  query: string;
}) {
  const supabase = await createSupabaseServerClient();
  const year = Number(today.slice(0, 4));
  const from = `${year - 1}-01-01`;
  let data;
  let views;
  try {
    [data, views] = await Promise.all([
      loadPanelData(supabase, userId, currency, { from, to: `${year}-12-31` }),
      loadSavedViews(supabase, userId, 'home'),
    ]);
  } catch {
    return (
      <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
        No se pudo cargar el panel de movimientos. Recarga la página para intentarlo de nuevo.
      </p>
    );
  }
  return (
    <HomePanel
      initialData={data}
      loadedFrom={from}
      currency={currency}
      today={today}
      initialQuery={query}
      views={views}
    />
  );
}

export function PanelSkeleton() {
  return (
    <div className="space-y-4" aria-label="Cargando el panel" role="status">
      <div className="h-11 animate-pulse rounded-xl bg-muted" />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
