import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';

export type ViewScreen = 'home' | 'expenses';

export interface SavedView {
  id: string;
  name: string;
  /** Lo mismo que va en la dirección de la página: período, agrupación y filtros. */
  query: string;
}

/** Las vistas guardadas de una pantalla. Si no se pueden leer, la pantalla sigue sirviendo sin ellas. */
export async function loadSavedViews(
  supabase: SupabaseClient<Database>,
  userId: string,
  screen: ViewScreen,
): Promise<SavedView[]> {
  const { data } = await supabase
    .from('saved_views')
    .select('id, name, query')
    .eq('user_id', userId)
    .eq('screen', screen)
    .order('created_at');
  return data ?? [];
}
