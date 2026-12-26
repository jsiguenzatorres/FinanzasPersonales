'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { portalAccessRequestSchema } from '@flowfinance/shared/schemas';
import { CAPTCHA_FAILED, captchaSiteKey, captchaToken } from '@/lib/captcha/config';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isRegisteredDebtorEmail } from '@/lib/portal/debtor';
import { clientIpFromHeaders, portalAccessLimits } from '@/lib/portal/rate-limit';

// Misma respuesta exista o no el correo como deudor, y también si el envío falla:
// cualquier diferencia permitiría averiguar a quién le han prestado dinero.
const NEUTRAL_MESSAGE =
  'Si este correo tiene préstamos registrados, te enviamos un enlace de acceso. Revisa tu correo (y la carpeta de spam).';

export async function requestPortalAccessAction(formData: FormData) {
  const parsed = portalAccessRequestSchema.safeParse({ email: formData.get('email') });

  if (!parsed.success) {
    redirect('/portal?error=' + encodeURIComponent('Ingresa un correo válido.'));
  }

  const email = parsed.data.email;

  // Se pide a todos por igual: si solo fallara el envío a los deudores, el mensaje neutro escondería que no salió.
  const token = captchaToken(formData);
  if (captchaSiteKey() && !token) {
    redirect('/portal?error=' + encodeURIComponent(CAPTCHA_FAILED));
  }

  // Límite de intentos por correo y por IP. Ambos cuentan siempre, haya o no préstamos.
  const ip = clientIpFromHeaders(await headers());
  const byEmail = portalAccessLimits.perEmail.hit(email);
  const byIp = ip ? portalAccessLimits.perIp.hit(ip) : { allowed: true };
  if (!byEmail.allowed || !byIp.allowed) {
    redirect('/portal?error=' + encodeURIComponent('Demasiados intentos. Espera un rato e inténtalo de nuevo.'));
  }

  // Solo se envía el enlace (y solo se crea la cuenta de invitado) si el correo figura
  // como deudor. Así el formulario no sirve para mandar correo ni crear usuarios para
  // direcciones cualquiera.
  const isDebtor = await isRegisteredDebtorEmail(email);
  if (isDebtor === null) {
    redirect('/portal?error=' + encodeURIComponent('No pudimos procesar tu solicitud. Intenta de nuevo.'));
  }

  if (isDebtor) {
    const supabase = await createSupabaseServerClient();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: true,
        data: { portal_guest: true },
        emailRedirectTo: `${appUrl}/auth/callback?next=/portal/dashboard`,
        ...(token && { captchaToken: token }),
      },
    });

    // No se avisa al visitante: un error solo para deudores (por ejemplo, el límite de
    // 60 s de Supabase) delataría cuáles correos tienen préstamos. Queda en el registro.
    if (error) {
      console.error('[portal] signInWithOtp falló:', error.message);
    }
  }

  redirect('/portal?message=' + encodeURIComponent(NEUTRAL_MESSAGE));
}

export async function portalSignOutAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/portal');
}

/**
 * Elimina el acceso de quien solo usa el portal: su correo y su sesión. Los préstamos son de quien los registró y se
 * quedan. Quien además tiene cuenta en la app la elimina desde Configuración, donde se le pide la contraseña.
 */
export async function deletePortalAccessAction() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/portal');

  const failed = '/portal/dashboard?error=' + encodeURIComponent('No se pudo eliminar tu acceso. Inténtalo de nuevo.');
  const admin = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await admin.from('users').select('id').eq('id', user.id).maybeSingle();
  if (profileError) redirect(failed);
  if (profile) redirect('/app/configuracion/eliminar-cuenta');

  const { error } = await admin.rpc('delete_account', { p_user_id: user.id });
  if (error) {
    console.error('[portal] no se pudo eliminar el acceso:', error.message);
    redirect(failed);
  }
  await supabase.auth.signOut({ scope: 'local' });
  redirect('/portal?message=' + encodeURIComponent('Eliminamos tu acceso.'));
}
