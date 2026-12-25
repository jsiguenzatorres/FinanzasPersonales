'use server';

import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { recordAcceptance } from './acceptance';

const back = (message: string) => `/aceptar?error=${encodeURIComponent(message)}`;

/** Aceptación de una cuenta que ya existía. */
export async function acceptLegalAction(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  if (formData.get('acceptLegal') !== 'on') redirect(back('Marca la primera casilla para continuar.'));
  if (!(await recordAcceptance(supabase, user.id, formData.get('aiConsent') === 'on'))) {
    redirect(back('No se pudo guardar. Intenta de nuevo.'));
  }
  redirect('/app');
}
