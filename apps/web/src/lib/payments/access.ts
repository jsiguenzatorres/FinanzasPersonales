import { legalInfo } from '@/lib/legal/info';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { configuredProviders, type ProviderId } from './config';

/** El interruptor `payments_open` de la base. */
export async function paymentsOpen(admin = createSupabaseAdminClient()): Promise<boolean> {
  const { data } = await admin.from('app_flags').select('enabled').eq('name', 'payments_open').maybeSingle();
  return data?.enabled === true;
}

/**
 * Con qué puede pagar esta persona. Un administrador prueba en cuanto hay un medio configurado; los demás solo con el
 * cobro abierto y los textos legales publicados con NIT, que la ley pide antes de vender por internet.
 */
export async function providersFor(isSuperadmin: boolean): Promise<ProviderId[]> {
  const providers = configuredProviders();
  if (providers.length === 0 || isSuperadmin) return providers;
  if (!legalInfo()?.nit) return [];
  return (await paymentsOpen()) ? providers : [];
}
