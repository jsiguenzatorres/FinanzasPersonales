import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import {
  isUnsubscribeKind,
  verifyUnsubscribeSignature,
  type UnsubscribeKind,
} from '@/lib/reminders/unsubscribe';

export const dynamic = 'force-dynamic';

/**
 * Baja de recordatorios de cobro, pensada para quien NO tiene cuenta (el deudor).
 *
 * - GET  → página con un botón de confirmar. No apaga nada por sí mismo: los
 *          escáneres de enlaces de los correos abren los GET, y eso no debe dar de
 *          baja a nadie sin querer.
 * - POST → apaga `reminders_enabled` del préstamo. También lo usa el botón
 *          "Cancelar suscripción" del cliente de correo (List-Unsubscribe-Post).
 *
 * La autorización es la firma HMAC del enlace (lib/reminders/unsubscribe.ts); el
 * único cambio posible es poner reminders_enabled = false en el préstamo firmado.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ParsedLink {
  kind: UnsubscribeKind;
  id: string;
  signature: string;
}

function parseLink(request: Request): ParsedLink | null {
  const params = new URL(request.url).searchParams;
  const kind = params.get('k');
  const id = params.get('id');
  const signature = params.get('s');

  if (!isUnsubscribeKind(kind) || !id || !UUID_RE.test(id) || !signature) return null;
  if (!verifyUnsubscribeSignature(kind, id, signature)) return null;
  return { kind, id, signature };
}

function page(title: string, message: string, extra = '', status = 200): Response {
  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex" />
  <title>${title} · NovaCashtera</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #fafafa; color: #171717; margin: 0; }
    main { max-width: 28rem; margin: 15vh auto 0; padding: 0 1.5rem; text-align: center; }
    h1 { font-size: 1.4rem; }
    p { color: #525252; line-height: 1.5; }
    button { background: #171717; color: #fff; border: 0; border-radius: .5rem; padding: .7rem 1.2rem; font-size: 1rem; cursor: pointer; }
  </style>
</head>
<body>
  <main>
    <h1>${title}</h1>
    <p>${message}</p>
    ${extra}
  </main>
</body>
</html>`;

  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}

function invalidLink(): Response {
  return page(
    'Enlace no válido',
    'Este enlace de baja no es válido o ya no está vigente. Si sigues recibiendo recordatorios que no quieres, responde a ese correo o escribe a quien te los envía.',
    '',
    400,
  );
}

export async function GET(request: Request) {
  const link = parseLink(request);
  if (!link) return invalidLink();

  // El enlace ya está validado: kind es uno de dos valores fijos, id es un UUID y la
  // firma es base64url, así que reutilizar la misma query en el formulario es seguro.
  const action = `/api/recordatorios/baja?k=${link.kind}&id=${link.id}&s=${encodeURIComponent(link.signature)}`;

  return page(
    'Dejar de recibir recordatorios',
    'Si confirmas, no volverás a recibir recordatorios automáticos de este préstamo. Quien te prestó seguirá viendo su registro.',
    `<form method="post" action="${action}"><button type="submit">Sí, dejar de recibirlos</button></form>`,
  );
}

export async function POST(request: Request) {
  const link = parseLink(request);
  if (!link) return invalidLink();

  const supabase = createSupabaseAdminClient();
  const table = link.kind === 'family_loan' ? 'family_loans' : 'loan_portfolio';

  const { error } = await supabase.from(table).update({ reminders_enabled: false }).eq('id', link.id);

  if (error) {
    return page(
      'No pudimos completar la baja',
      'Ocurrió un problema de nuestro lado. Inténtalo de nuevo en unos minutos.',
      '',
      500,
    );
  }

  // Misma respuesta exista o no el préstamo: la firma ya autorizó la acción y no
  // hay por qué confirmar a nadie si un id existe.
  return page('Listo, no recibirás más recordatorios', 'Apagamos los recordatorios automáticos de este préstamo.');
}
