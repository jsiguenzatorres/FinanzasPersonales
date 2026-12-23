// Genera los correos de Supabase Auth a partir de marca.mjs + plantillas.mjs.
//
//   node supabase/templates/build.mjs            escribe los .html y la vista previa
//   node supabase/templates/build.mjs --revisar  no escribe nada: falla si los .html del repo no coinciden con lo que
//                                                generarían marca.mjs + plantillas.mjs (útil en CI o antes de aplicar)
//
// Qué comprueba: que cada plantilla solo use variables que Supabase le entrega a ese correo, que los bloques
// {{ if }} / {{ else }} / {{ end }} estén balanceados y que no queden restos de JavaScript (undefined, ${...}).
// La vista previa (supabase/templates/vista-previa/, ignorada por git) rellena las variables con datos de ejemplo
// para abrirla en el navegador; no es el motor real de plantillas (para eso, ver docs/correos-auth.md).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MARCA } from './marca.mjs';
import { PLANTILLAS } from './plantillas.mjs';

const aqui = (ruta) => fileURLToPath(new URL(ruta, import.meta.url));
const SOLO_REVISAR = process.argv.includes('--revisar');

// Variables que Supabase entrega a todos los correos; las demás dependen del correo (ver `variables` en plantillas.mjs).
const EJEMPLO = {
  Email: 'maria@ejemplo.com',
  NewEmail: 'maria.nueva@ejemplo.com',
  OldEmail: 'maria@ejemplo.com',
  OldPhone: '+503 7000 0000',
  Phone: '+503 7111 1111',
  Provider: 'Google',
  FactorType: 'TOTP',
  Token: '482915',
  ConfirmationURL: 'https://proyecto.supabase.co/auth/v1/verify?token=ejemplo&type=signup&redirect_to=https://finanzaspersonales.ianovatechsystems.com/auth/callback',
};

function revisar(t) {
  const errores = [];
  const textos = { asunto: t.asunto, html: t.html };
  for (const [donde, texto] of Object.entries(textos)) {
    let abiertos = 0;
    for (const [, cuerpo] of texto.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)) {
      if (cuerpo === 'if .Data.portal_guest') abiertos++;
      else if (cuerpo === 'else') continue;
      else if (cuerpo === 'end') abiertos--;
      else if (/^\.[A-Za-z]+(\.[A-Za-z_]+)?$/.test(cuerpo)) {
        if (!t.variables.includes(cuerpo.slice(1))) errores.push(`${donde}: {{ ${cuerpo} }} no está en variables de ${t.id}`);
      } else errores.push(`${donde}: expresión no permitida {{ ${cuerpo} }}`);
      if (abiertos < 0) errores.push(`${donde}: {{ end }} de más`);
    }
    if (abiertos !== 0) errores.push(`${donde}: {{ if }} sin cerrar`);
    if (/undefined|\$\{|\[object/.test(texto)) errores.push(`${donde}: quedaron restos de JavaScript`);
  }
  return errores;
}

/** Evalúa el único condicional que usamos y rellena variables de ejemplo. */
function vistaPrevia(texto, { portal }) {
  const sinCondicional = texto.replace(
    /\{\{\s*if \.Data\.portal_guest\s*\}\}([\s\S]*?)\{\{\s*else\s*\}\}([\s\S]*?)\{\{\s*end\s*\}\}/g,
    (_, siPortal, resto) => (portal ? siPortal : resto),
  );
  return sinCondicional.replace(/\{\{\s*\.([A-Za-z]+)\s*\}\}/g, (_, k) => EJEMPLO[k] ?? `[${k}]`);
}

let fallos = 0;
for (const t of PLANTILLAS) {
  const errores = revisar(t);
  if (errores.length) {
    fallos++;
    console.error(`✗ ${t.archivo}\n  - ${errores.join('\n  - ')}`);
  }
}
if (fallos) process.exit(1);

if (SOLO_REVISAR) {
  const desfasadas = PLANTILLAS.filter((t) => {
    const ruta = aqui(t.archivo);
    return !existsSync(ruta) || readFileSync(ruta, 'utf8').replace(/\r\n/g, '\n') !== t.html;
  });
  if (desfasadas.length) {
    console.error(`Los .html del repo no coinciden con marca.mjs + plantillas.mjs: ${desfasadas.map((t) => t.archivo).join(', ')}.\nCorre: node supabase/templates/build.mjs`);
    process.exit(1);
  }
  console.log(`OK: ${PLANTILLAS.length} plantillas al día.`);
  process.exit(0);
}

const PREVIA = aqui('vista-previa/');
mkdirSync(PREVIA, { recursive: true });
// En la vista previa el logo va incrustado (base64): así se ve sin depender de que la app ya esté desplegada.
const logoLocal = `data:image/png;base64,${readFileSync(aqui('../../apps/web/public/email/logo-correo.png')).toString('base64')}`;
const filas = [];

for (const t of PLANTILLAS) {
  writeFileSync(aqui(t.archivo), t.html);

  const variantes = t.html.includes('.Data.portal_guest') ? [{ portal: false, sufijo: '' }, { portal: true, sufijo: '-portal' }] : [{ portal: false, sufijo: '' }];
  for (const v of variantes) {
    const nombre = `${t.id}${v.sufijo}.html`;
    writeFileSync(PREVIA + nombre, vistaPrevia(t.html, v).replace(MARCA.logo.url, logoLocal));
    filas.push({
      nombre,
      id: t.id + v.sufijo,
      asunto: vistaPrevia(t.asunto, v),
      descripcion: t.descripcion + (v.portal ? ' — variante portal del deudor' : ''),
    });
  }
}

writeFileSync(
  PREVIA + 'index.html',
  `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Vista previa de correos · ${MARCA.nombre}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:32px;color:#241D15;background:#F7F0E3}table{border-collapse:collapse;width:100%;background:#fff}
td,th{border:1px solid #E2D4B8;padding:8px 12px;text-align:left;vertical-align:top}th{background:#EDE2CC}a{color:#9A4526;font-weight:600}</style></head><body>
<h1>Vista previa de correos · ${MARCA.nombre}</h1><p>Datos de ejemplo. El asunto es lo que verá el usuario en su bandeja.</p>
<table><tr><th>Correo</th><th>Asunto</th><th>Cuándo se envía</th></tr>
${filas.map((f) => `<tr><td><a href="${f.nombre}">${f.id}</a></td><td>${f.asunto}</td><td>${f.descripcion}</td></tr>`).join('\n')}
</table></body></html>
`,
);

console.log(`OK: ${PLANTILLAS.length} plantillas escritas en supabase/templates/ y ${filas.length} vistas previas en supabase/templates/vista-previa/.`);
