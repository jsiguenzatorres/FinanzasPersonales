import { createSupabaseAdminClient } from '@/lib/supabase/admin';

/**
 * ¿Este correo figura como deudor de algún préstamo (familiar o de cartera)?
 *
 * Solo para el servidor: usa el cliente de servicio porque quien pide el enlace del
 * portal aún no tiene sesión. NUNCA debe exponerse su resultado tal cual al
 * visitante (ver requestPortalAccessAction): saberlo permitiría averiguar a quién le
 * han prestado dinero.
 *
 * Los correos de las tablas ya están normalizados (migración 20261223120000), así que
 * `email` debe llegar en minúsculas y sin espacios.
 *
 * Devuelve null si no se pudo comprobar (error de base de datos).
 */
export async function isRegisteredDebtorEmail(email: string): Promise<boolean | null> {
  const admin = createSupabaseAdminClient();

  const [family, portfolio] = await Promise.all([
    admin.from('family_loans').select('id').eq('person_email', email).limit(1),
    admin.from('loan_portfolio').select('id').eq('borrower_email', email).is('deleted_at', null).limit(1),
  ]);

  if (family.error || portfolio.error) return null;
  return (family.data?.length ?? 0) > 0 || (portfolio.data?.length ?? 0) > 0;
}
