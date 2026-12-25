import { NextResponse } from 'next/server';
import { safePath } from '@/lib/auth/safe-path';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Recibe los enlaces de los correos de Supabase Auth (confirmar cuenta, restablecer contraseña, portal del deudor),
 * intercambia el code por una sesión y redirige a la app.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  // En el servidor, detrás de nginx, `request.url` trae la dirección interna del contenedor (0.0.0.0:3000).
  const base = process.env.NEXT_PUBLIC_APP_URL || url.origin;
  const code = url.searchParams.get('code');

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(safePath(url.searchParams.get('next')), base));
    }
  }

  return NextResponse.redirect(
    new URL('/login?error=' + encodeURIComponent('El enlace venció o ya se usó. Solicita uno nuevo.'), base),
  );
}
