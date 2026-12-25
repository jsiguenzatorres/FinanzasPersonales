import type { SupabaseClient } from '@supabase/supabase-js';
import { getPlanLimits } from '@flowfinance/shared/config';
import type { Database } from '@flowfinance/shared/types';

/**
 * Candados de los módulos Plus (MD/FLOWFINANCE-SPEC.md §6). Apagados mientras el servidor no tenga `PLUS_LOCKS=on`:
 * en el acceso anticipado todo está abierto. Con ellos puestos, Gratis no crea ni cambia nada de Plus, pero conserva y
 * ve lo registrado, puede borrarlo, y sigue anotando los abonos de un préstamo con interés.
 */
export const PLUS_ONLY = 'Esto es parte del plan Plus. Lo que ya registraste se conserva y lo puedes ver.';

export const locksOn = () => process.env.PLUS_LOCKS === 'on';

export function plusLocked(profile: { plan?: string | null; is_superadmin?: boolean | null } | null): boolean {
  return locksOn() && !profile?.is_superadmin && getPlanLimits(profile?.plan).displayName !== 'Plus';
}

/** Para la persona de la sesión. Si no se puede consultar el plan, no se cierra nada. */
export async function isPlusLocked(supabase: SupabaseClient<Database>): Promise<boolean> {
  if (!locksOn()) return false;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data, error } = await supabase.from('users').select('plan, is_superadmin').eq('id', user.id).maybeSingle();
  return !error && plusLocked(data);
}
