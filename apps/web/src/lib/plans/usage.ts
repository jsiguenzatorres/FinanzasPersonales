import type { SupabaseClient } from '@supabase/supabase-js';
import type { PlanHolder } from '@flowfinance/shared/config';
import type { Database } from '@flowfinance/shared/types';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { startOfMonth } from './month';
import { quotaError, quotaFor, type QuotaFeature } from './quota';

export type QuotaTake = { ok: true; useId: string | null } | { ok: false; error: string };

/**
 * Aparta un uso del cupo del mes antes de pedirle algo al modelo. Llamar con la sesión ya comprobada. Si el modelo no
 * responde, devolverlo con `returnUse`. Las cuentas de administrador no gastan cupo.
 */
export async function takeQuota(
  supabase: SupabaseClient<Database>,
  profile: (PlanHolder & { is_superadmin?: boolean | null }) | null,
  feature: QuotaFeature,
): Promise<QuotaTake> {
  if (profile?.is_superadmin) return { ok: true, useId: null };

  const { month, day } = quotaFor(profile, feature);
  const { data, error } = await supabase.rpc('take_ai_use', {
    p_feature: feature,
    p_max_month: month,
    ...(day === null ? {} : { p_max_day: day }),
  });
  const result = data as { id?: string; reached?: 'month' | 'day' } | null;

  // Sin poder contar no se gasta: se avisa y no se llama al modelo.
  if (error || !result || (!result.id && !result.reached)) {
    console.error('[cupos] take_ai_use:', error?.message);
    return { ok: false, error: 'No se pudo comprobar tu cupo. Intenta de nuevo en un momento.' };
  }
  if (result.reached) return { ok: false, error: quotaError(profile, feature, result.reached) };
  return { ok: true, useId: result.id! };
}

/** `takeQuota` de las ayudas con IA, para las acciones que aún no han leído el perfil. */
export async function takeAssist(supabase: SupabaseClient<Database>, userId: string): Promise<QuotaTake> {
  const { data: profile } = await supabase
    .from('users')
    .select('plan, plus_until, is_superadmin')
    .eq('id', userId)
    .maybeSingle();
  return takeQuota(supabase, profile, 'assist');
}

/** Devuelve un uso que no dio resultado. Con `service_role`: el usuario no puede borrar sus usos. */
export async function returnUse(useId: string | null): Promise<void> {
  if (!useId) return;
  const { error } = await createSupabaseAdminClient().from('ai_usage').delete().eq('id', useId);
  if (error) console.error('[cupos] no se pudo devolver el uso:', error.message);
}

/** Cuánto lleva usado este mes de cada función. */
export async function readMonthUsage(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Record<QuotaFeature, number>> {
  const since = startOfMonth().toISOString();
  const count = async (feature: QuotaFeature) => {
    const { count: used } = await supabase
      .from('ai_usage')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('feature', feature)
      .gte('created_at', since);
    return used ?? 0;
  };
  const [message, receipt, itinerary, assist] = await Promise.all([
    count('message'),
    count('receipt'),
    count('itinerary'),
    count('assist'),
  ]);
  return { message, receipt, itinerary, assist };
}
