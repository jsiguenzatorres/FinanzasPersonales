'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Permite o impide enviar datos del usuario a la IA. Falso si no se pudo guardar. */
export async function setAiEnabledAction(enabled: boolean): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || typeof enabled !== 'boolean') return false;
  const { error } = await supabase
    .from('user_settings')
    .upsert({ user_id: user.id, ai_enabled: enabled }, { onConflict: 'user_id' });
  if (error) return false;
  revalidatePath('/app', 'layout');
  return true;
}
