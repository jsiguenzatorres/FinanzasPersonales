'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { lookFrom } from './look';

export async function saveAssistantLookAction(formData: FormData) {
  const look = lookFrom(formData.get('look'));
  const supabase = await createSupabaseServerClient();
  // «neutral» borra el dato: no se guarda nada de quien no lo quiere decir.
  const { error } = await supabase.auth.updateUser({ data: { gender: look === 'neutral' ? null : look } });
  if (error) redirect('/app/perfil?error=' + encodeURIComponent('No se pudo guardar. Intenta de nuevo.'));

  revalidatePath('/app', 'layout');
  redirect('/app/perfil?message=' + encodeURIComponent('Listo, así se verá MiCartera.'));
}
