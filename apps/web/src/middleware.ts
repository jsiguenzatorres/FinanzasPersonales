import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { sessionDetour } from '@/lib/auth/second-step';

/**
 * Middleware Next.js — refresca la sesión Supabase en cada request.
 * Permite que las cookies queden frescas y el server pueda leer auth.uid().
 *
 * También es la puerta de la verificación en dos pasos: con la contraseña correcta y sin el código, ninguna página ni
 * acción de la app responde.
 */
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Forzar refresh del JWT si está cerca de expirar
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const { pathname, search } = request.nextUrl;
  const detour = sessionDetour(pathname, search, user, session?.access_token);
  // Las acciones de un formulario sin sesión pasan: cada una manda al inicio de sesión por su cuenta.
  const isAction = request.headers.has('next-action');
  if (!detour || (isAction && !user)) return response;

  // Detrás de nginx, `request.url` trae la dirección interna del contenedor.
  const base = (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_APP_URL) || request.nextUrl.origin;
  // 303: el envío de un formulario llega a la otra página como una visita normal, sin repetir el envío.
  // Una acción se desvía con la cabecera que espera Next; con una redirección común, el navegador mostraría la otra
  // página sin cambiar de dirección y el siguiente envío rebotaría.
  const redirect = isAction
    ? new NextResponse(null, { status: 303, headers: { 'x-action-redirect': `${detour};push` } })
    : NextResponse.redirect(new URL(detour, base), 303);
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

export const config = {
  matcher: [
    /*
     * Aplica a todas las rutas EXCEPTO:
     * - _next/static, _next/image, favicon
     * - archivos públicos (imágenes, fonts)
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
