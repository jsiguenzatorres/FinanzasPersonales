'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadSavedViews, type SavedView, type ViewScreen } from './load';

/** Más que esto ya no se encuentra de un vistazo. */
const MAX_VIEWS = 20;
const FAILED = 'No se pudo guardar. Inténtalo de nuevo.';

export type ViewsResult = { views: SavedView[] } | { error: string };

async function session() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? { supabase, userId: user.id } : null;
}

const isScreen = (value: unknown): value is ViewScreen => value === 'home' || value === 'expenses';

/** Guarda lo que se está viendo. Con un nombre que ya existe, lo reemplaza. */
export async function saveViewAction(
  screen: ViewScreen,
  name: string,
  query: string,
): Promise<ViewsResult> {
  const clean = String(name).trim().replace(/\s+/g, ' ');
  if (!isScreen(screen) || typeof query !== 'string') return { error: FAILED };
  if (!clean || clean.length > 40) return { error: 'Escribe un nombre de hasta 40 letras.' };
  if (query.length > 4000) return { error: 'Son demasiados filtros para guardarlos juntos.' };

  const current = await session();
  if (!current) return { error: 'Vuelve a iniciar sesión.' };
  const { supabase, userId } = current;

  const views = await loadSavedViews(supabase, userId, screen);
  const same = views.find((view) => view.name.toLowerCase() === clean.toLowerCase());
  if (!same && views.length >= MAX_VIEWS) {
    return { error: `Puedes guardar hasta ${MAX_VIEWS} vistas. Borra una para guardar otra.` };
  }
  const { error } = same
    ? await supabase
        .from('saved_views')
        .update({ name: clean, query })
        .eq('id', same.id)
        .eq('user_id', userId)
    : await supabase.from('saved_views').insert({ user_id: userId, screen, name: clean, query });
  if (error) return { error: FAILED };
  return { views: await loadSavedViews(supabase, userId, screen) };
}

export async function deleteViewAction(screen: ViewScreen, id: string): Promise<ViewsResult> {
  const current = await session();
  if (!current || !isScreen(screen)) return { error: FAILED };
  const { supabase, userId } = current;
  const { error } = await supabase
    .from('saved_views')
    .delete()
    .eq('id', String(id))
    .eq('user_id', userId);
  if (error) return { error: 'No se pudo borrar. Inténtalo de nuevo.' };
  return { views: await loadSavedViews(supabase, userId, screen) };
}
