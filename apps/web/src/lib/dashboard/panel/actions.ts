'use server';

import { isIsoDate } from '@flowfinance/shared/utils';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { PanelData } from './facts';
import { loadPanelData } from './load';

/** Movimientos de años anteriores, cuando el usuario navega más atrás de lo que ya tiene cargado. */
export async function loadPanelDataAction(from: string, to: string): Promise<PanelData | null> {
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) return null;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from('users')
    .select('currency_default')
    .eq('id', user.id)
    .single();
  try {
    return await loadPanelData(supabase, user.id, profile?.currency_default ?? 'USD', { from, to });
  } catch {
    return null;
  }
}
