import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { LEGAL_VERSION } from './info';

type Client = SupabaseClient<Database>;

/** `null` si no se pudo consultar: un fallo momentáneo no debe cerrar la app. */
export async function hasAccepted(supabase: Client, userId: string): Promise<boolean | null> {
  const { data, error } = await supabase
    .from('legal_acceptances')
    .select('id')
    .eq('user_id', userId)
    .eq('version', LEGAL_VERSION)
    .maybeSingle();
  return error ? null : Boolean(data);
}

/** Guarda la aceptación de la versión vigente y deja la IA según lo que la persona autorizó. */
export async function recordAcceptance(supabase: Client, userId: string, aiConsent: boolean): Promise<boolean> {
  const { error } = await supabase
    .from('legal_acceptances')
    .insert({ user_id: userId, version: LEGAL_VERSION, ai_consent: aiConsent });
  // Ya la había aceptado (dos envíos del mismo formulario): su elección sobre la IA no se toca.
  if (error) return error.code === '23505';
  const { error: settingsError } = await supabase
    .from('user_settings')
    .upsert({ user_id: userId, ai_enabled: aiConsent }, { onConflict: 'user_id' });
  return !settingsError;
}
