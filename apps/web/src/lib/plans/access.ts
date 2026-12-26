import type { SupabaseClient } from '@supabase/supabase-js';
import { hasPlus, type PlanHolder } from '@flowfinance/shared/config';
import type { Database } from '@flowfinance/shared/types';

/**
 * Candados de los módulos Plus (MD/FLOWFINANCE-SPEC.md §6). El interruptor está en la base (`app_flags.plus_locks`),
 * apagado en el acceso anticipado. Encendido, Gratis no crea ni cambia nada de Plus, pero conserva y ve lo registrado,
 * puede borrarlo, y sigue anotando los abonos de un préstamo con interés. La base también rechaza las altas.
 */
export const PLUS_ONLY = 'Esto es parte del plan Plus. Lo que ya registraste se conserva y lo puedes ver.';

/** Si no se puede consultar, no se cierra nada. */
export async function locksOn(supabase: SupabaseClient<Database>): Promise<boolean> {
  const { data, error } = await supabase.rpc('plus_locks_on');
  return !error && data === true;
}

export function plusLocked(
  profile: (PlanHolder & { is_superadmin?: boolean | null }) | null,
  locks: boolean,
): boolean {
  return locks && !profile?.is_superadmin && !hasPlus(profile);
}

/** Para la persona de la sesión. Si no se puede consultar el plan, no se cierra nada. */
export async function isPlusLocked(supabase: SupabaseClient<Database>): Promise<boolean> {
  if (!(await locksOn(supabase))) return false;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data, error } = await supabase
    .from('users')
    .select('plan, plus_until, is_superadmin')
    .eq('id', user.id)
    .maybeSingle();
  return !error && plusLocked(data, true);
}
