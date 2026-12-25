'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Oculta para siempre los primeros pasos del inicio. */
export async function hideWelcomeGuideAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase
    .from('users')
    .update({ onboarding_done: true })
    .eq('id', user.id);
  if (error) console.error('[bienvenida] no se pudo ocultar:', error.message);
  revalidatePath('/app');
}
