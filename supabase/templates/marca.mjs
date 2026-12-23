// Identidad de marca y diseño común de los correos de Supabase Auth.
//
// Aquí vive TODO lo que cambia si cambia la marca: nombre, eslogan, colores, logo y el armazón HTML. Las plantillas
// (plantillas.mjs) solo escriben el contenido. Después de tocar algo, regenerar los .html con:
//
//   node supabase/templates/build.mjs
//
// Fuentes de la marca: docs/marketing/logos (logo y eslogan) y la paleta "landing" de apps/web/tailwind.config.ts.
// El correo es HTML con tablas y estilos en línea porque Gmail/Outlook ignoran casi todo el CSS moderno.

export const MARCA = {
  nombre: 'NovaCashtera',
  empresa: 'por NovaTech',
  eslogan: ['Tu Dinero en Orden', 'Tu Progreso en Números Reales'],

  // Dominio público de la app. Fijo a propósito (no {{ .SiteURL }}): el Site URL puede cambiar de formato
  // (con o sin barra final) y romper los enlaces de los avisos de seguridad.
  urlApp: 'https://finanzaspersonales.ianovatechsystems.com',

  // PNG servido por la propia app (apps/web/public/email/logo-correo.png; generado con
  // apps/web/scripts/generate-email-assets.mjs). Se muestra a 300 px; el archivo mide 600 px (pantallas de alta densidad).
  logo: { url: 'https://finanzaspersonales.ianovatechsystems.com/email/logo-correo.png', ancho: 300, alto: 51 },

  // Debe coincidir con "Email OTP Expiration" de Supabase (Authentication → Sign In / Providers → Email). Hoy: 3600 s.
  caducidad: '1 hora',

  // Correo de soporte. Vacío = los avisos de seguridad no mencionan ninguno.
  soporte: '',

  colores: {
    crema: '#F7F0E3', // fondo de página (el mismo del ícono de la app)
    papel: '#EDE2CC',
    papelProfundo: '#E2D4B8', // bordes
    tinta: '#241D15', // texto principal
    tintaSuave: '#6E5E48', // texto secundario
    terracota: '#BD5A34', // color de marca (barra superior)
    terracotaProfundo: '#9A4526', // botones y enlaces: el de "Cashtera" en el logo; blanco sobre él da 6.4:1 de contraste
    bosque: '#3E5A45',
    oro: '#B08A4E', // avisos de seguridad
    blanco: '#FFFFFF',
  },
};

const C = MARCA.colores;
const FUENTE = `'DM Sans','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif`;

// ─── Piezas de contenido ─────────────────────────────────────────────────────

export const h1 = (texto) =>
  `<h1 style="margin:0 0 18px;font:700 26px/1.25 ${FUENTE};color:${C.tinta};">${texto}</h1>`;

export const p = (texto) =>
  `<p style="margin:0 0 16px;font:400 16px/1.6 ${FUENTE};color:${C.tinta};">${texto}</p>`;

export const nota = (texto) =>
  `<p style="margin:18px 0 0;font:400 13px/1.55 ${FUENTE};color:${C.tintaSuave};">${texto}</p>`;

export const boton = (texto, url) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 8px;"><tr>` +
  `<td class="boton" align="center" bgcolor="${C.terracotaProfundo}" style="background-color:${C.terracotaProfundo};border-radius:10px;">` +
  `<a href="${url}" target="_blank" style="display:inline-block;padding:15px 34px;font:700 16px/1.2 ${FUENTE};color:${C.blanco};text-decoration:none;border-radius:10px;">${texto}</a>` +
  `</td></tr></table>`;

export const enlaceAlterno = (url) =>
  `<p style="margin:14px 0 0;font:400 13px/1.55 ${FUENTE};color:${C.tintaSuave};word-break:break-all;">` +
  `¿El botón no funciona? Copia y pega este enlace en tu navegador:<br>` +
  `<a href="${url}" target="_blank" style="color:${C.terracotaProfundo};">${url}</a></p>`;

export const aviso = (html) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;"><tr>` +
  `<td bgcolor="${C.crema}" style="background-color:${C.crema};border-left:4px solid ${C.oro};border-radius:0 8px 8px 0;padding:14px 16px;font:400 14px/1.55 ${FUENTE};color:${C.tinta};">${html}</td>` +
  `</tr></table>`;

export const codigo = (valor) =>
  `<div style="margin:22px 0 6px;padding:18px 12px;background-color:${C.crema};border:1px dashed ${C.oro};border-radius:10px;` +
  `text-align:center;font:700 34px/1 'Courier New',Courier,monospace;letter-spacing:10px;color:${C.tinta};">${valor}</div>`;

/** Línea de contacto para los avisos de seguridad (solo si MARCA.soporte tiene un correo). */
export const lineaSoporte = () =>
  MARCA.soporte
    ? `<br>Si necesitas ayuda, escríbenos a <a href="mailto:${MARCA.soporte}" style="color:${C.terracotaProfundo};">${MARCA.soporte}</a>.`
    : '';

/** Contenido distinto para invitados del portal del deudor (user_metadata.portal_guest) y para el resto. */
export const segunPortal = (paraPortal, paraResto) =>
  `{{ if .Data.portal_guest }}${paraPortal}{{ else }}${paraResto}{{ end }}`;

// ─── Armazón común ───────────────────────────────────────────────────────────

export function layout({ preheader, contenido }) {
  // Relleno invisible para que el cliente no muestre texto del cuerpo junto al preencabezado.
  const relleno = '&nbsp;&zwnj;'.repeat(40);
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${MARCA.nombre}</title>
<style>
  @media only screen and (max-width: 620px) {
    .contenedor { width: 100% !important; }
    .tarjeta { padding: 28px 22px 26px !important; }
    .boton a { display: block !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:${C.crema};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.crema};mso-hide:all;">${preheader}${relleno}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.crema}" style="background-color:${C.crema};">
<tr><td align="center" style="padding:28px 12px 36px;">
<table role="presentation" class="contenedor" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;">
<tr><td align="center" bgcolor="${C.crema}" style="padding:0 0 22px;background-color:${C.crema};">
<a href="${MARCA.urlApp}" target="_blank" style="text-decoration:none;"><img src="${MARCA.logo.url}" width="${MARCA.logo.ancho}" height="${MARCA.logo.alto}" alt="${MARCA.nombre}" style="display:block;border:0;outline:none;width:${MARCA.logo.ancho}px;max-width:100%;height:auto;font:700 24px ${FUENTE};color:${C.tinta};"></a>
</td></tr>
<tr><td bgcolor="${C.terracota}" style="background-color:${C.terracota};height:5px;line-height:5px;font-size:0;border-radius:14px 14px 0 0;">&nbsp;</td></tr>
<tr><td class="tarjeta" bgcolor="${C.blanco}" style="background-color:${C.blanco};padding:36px 40px 34px;border-left:1px solid ${C.papelProfundo};border-right:1px solid ${C.papelProfundo};border-bottom:1px solid ${C.papelProfundo};border-radius:0 0 14px 14px;">
${contenido}
</td></tr>
<tr><td align="center" style="padding:26px 16px 0;">
<p style="margin:0 0 6px;font:italic 400 14px/1.5 ${FUENTE};color:${C.tintaSuave};">${MARCA.eslogan.join(' · ')}</p>
<p style="margin:0 0 14px;font:700 13px/1.4 ${FUENTE};color:${C.tinta};">${MARCA.nombre} <span style="font-weight:400;color:${C.tintaSuave};">${MARCA.empresa}</span></p>
<p style="margin:0;font:400 12px/1.6 ${FUENTE};color:${C.tintaSuave};">Enviamos este correo a {{ .Email }}. Es un mensaje automático: por favor no respondas a esta dirección.</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}
