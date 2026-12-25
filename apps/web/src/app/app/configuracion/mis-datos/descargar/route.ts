import { NextResponse } from 'next/server';
import { todayIn } from '@flowfinance/shared/utils';
import { collectMyData, FILE_LINK_HOURS, tableReader } from '@/lib/my-data/export';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const back = (error: string) =>
  NextResponse.redirect(
    new URL(
      `/app/configuracion/mis-datos?error=${encodeURIComponent(error)}`,
      process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
    ),
    303,
  );

/** Descarga en un solo archivo todo lo que el usuario tiene en la app. */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return back('Tu sesión terminó. Entra de nuevo.');

  try {
    const data = await collectMyData(tableReader(supabase, user.id));
    const paths = (data.attachments ?? []).map((a) => String(a.storage_path));
    const { data: links, error } =
      paths.length > 0
        ? await supabase.storage.from('attachments').createSignedUrls(paths, FILE_LINK_HOURS * 3600)
        : { data: [], error: null };
    if (error) throw error;

    const body = {
      aplicacion: 'NovaCashtera',
      generado: new Date().toISOString(),
      cuenta: { correo: user.email, creada: user.created_at, genero: user.user_metadata?.gender },
      ...(paths.length > 0
        ? {
            archivos_adjuntos: {
              nota: `Estos enlaces funcionan ${FILE_LINK_HOURS} horas. Descarga lo que quieras conservar.`,
              enlaces: (links ?? []).map((l) => ({ archivo: l.path, enlace: l.signedUrl })),
            },
          }
        : {}),
      datos: data,
    };
    return new NextResponse(JSON.stringify(body, null, 2), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': `attachment; filename="novacashtera-mis-datos-${todayIn(null)}.json"`,
        'cache-control': 'private, no-store',
      },
    });
  } catch (error) {
    console.error(
      '[mis-datos] no se pudo armar la descarga',
      error instanceof Error ? error.message : '',
    );
    return back('No se pudo preparar la descarga completa. Intenta de nuevo en unos minutos.');
  }
}
