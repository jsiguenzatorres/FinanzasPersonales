'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { portalAccessRequestSchema } from '@flowfinance/shared/schemas';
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
