import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';

export const AI_SETTINGS_PATH = '/app/configuracion/inteligencia-artificial';

export const AI_OFF_MESSAGE = 'Apagaste la inteligencia artificial. Puedes encenderla en Configuración.';

/** Si el usuario permite enviar datos a la IA. `null` si no se pudo saber. */
export async function readAiEnabled(
  supabase: Pick<SupabaseClient<Database>, 'from'>,
  userId: string,
): Promise<boolean | null> {
  const { data, error } = await supabase
    .from('user_settings')
    .select('ai_enabled')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return null;
  return data?.ai_enabled ?? true;
}

/**
 * `null` si se le puede enviar algo a la IA, o el mensaje para el usuario. Llamar antes de cada envío a un proveedor de
 * IA; `permission.test.ts` falla si un archivo nuevo no lo hace. Si no se puede saber, no se envía.
 */
export async function aiPermissionError(
  supabase: Pick<SupabaseClient<Database>, 'from'>,
  userId: string,
): Promise<string | null> {
  const enabled = await readAiEnabled(supabase, userId);
  if (enabled === null) return 'MiCartera no está disponible ahora. Inténtalo de nuevo.';
  return enabled ? null : AI_OFF_MESSAGE;
}
