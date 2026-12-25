import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';

/** Cuánto se guarda la copia de lo que un usuario borró (`audit_log`). */
export const AUDIT_LOG_MONTHS = 12;

/** Borra del registro de borrados lo que ya venció. Devuelve cuántas filas, o `null` si falló. */
export async function purgeAuditLog(
  admin: SupabaseClient<Database>,
  now: Date = new Date(),
): Promise<number | null> {
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() - AUDIT_LOG_MONTHS);
  const { count, error } = await admin
    .from('audit_log')
    .delete({ count: 'exact' })
    .lt('created_at', limit.toISOString());
  if (error) {
    console.error('[registro de borrados] no se pudo limpiar:', error.message);
    return null;
  }
  return count ?? 0;
}
