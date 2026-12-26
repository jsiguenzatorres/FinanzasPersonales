import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';

type Client = SupabaseClient<Database>;
type NetWorth = Database['public']['Views']['v_net_worth_current']['Row'];

const EVERY_DAYS = 7;

/** Toca guardar si no hay ninguno o si el último tiene una semana o más. Las fechas son AAAA-MM-DD. */
export function snapshotDue(last: string | null, today: string): boolean {
  return !last || Date.parse(today) - Date.parse(last) >= EVERY_DAYS * 86_400_000;
}

export function snapshotRow(userId: string, netWorth: NetWorth, today: string, source: 'auto' | 'manual') {
  return {
    user_id: userId,
    snapshot_date: today,
    total_assets: netWorth.total_assets ?? 0,
    total_liabilities: netWorth.total_liabilities ?? 0,
    currency: netWorth.currency ?? 'USD',
    assets_breakdown: netWorth.assets_breakdown ?? {},
    liabilities_breakdown: netWorth.liabilities_breakdown ?? {},
    source,
  };
}

/**
 * Guarda el patrimonio de hoy si el último guardado tiene una semana o más; así el historial se llena al usar la app.
 * No interrumpe la pantalla: si algo falla, se intenta en la siguiente visita.
 */
export async function ensureWeeklySnapshot(supabase: Client, userId: string, today: string): Promise<void> {
  const { data: last, error } = await supabase
    .from('net_worth_snapshots')
    .select('snapshot_date')
    .eq('user_id', userId)
    .order('snapshot_date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !snapshotDue(last?.snapshot_date ?? null, today)) return;

  const { data: netWorth } = await supabase.from('v_net_worth_current').select('*').single();
  // Una cuenta sin nada registrado no deja un punto en cero en su historial.
  if (!netWorth || (!netWorth.total_assets && !netWorth.total_liabilities)) return;

  await supabase.from('net_worth_snapshots').insert(snapshotRow(userId, netWorth, today, 'auto'));
}
