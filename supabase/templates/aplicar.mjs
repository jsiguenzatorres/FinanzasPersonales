// Sube los asuntos y las plantillas de supabase/templates/ al proyecto REMOTO de Supabase (Auth → Emails).
//
//   node supabase/templates/aplicar.mjs                       simulacro: muestra qué se enviaría; no usa la red
//   node supabase/templates/aplicar.mjs --aplicar             envía solo asuntos y plantillas
//   node supabase/templates/aplicar.mjs --aplicar --avisos    además ACTIVA los avisos de seguridad marcados `activar`
//
// Variables de entorno:
//   SUPABASE_ACCESS_TOKEN   token personal de Supabase (es de TODA la cuenta: no lo pegues en el repo ni en un servidor)
//   SUPABASE_PROJECT_REF    ref del proyecto (opcional si se pasa --ref=<ref>)
//
// Qué hace y qué NO hace:
// - Usa PATCH sobre /v1/projects/<ref>/config/auth con SOLO claves `mailer_*`; el resto de la configuración de Auth
//   (Site URL, SMTP, límites, proveedores) no se toca. Es la alternativa segura a `supabase config push`, que
//   reemplaza todo con lo que diga supabase/config.toml (Site URL de localhost incluido).
// - Se niega a continuar si el proyecto aún no tiene SMTP propio: en proyectos Free creados desde junio de 2026 el
//   correo integrado de Supabase no deja editar plantillas (responde `entitlement_required`). Configura el SMTP primero.
// - Al terminar vuelve a leer la configuración y comprueba que cada plantilla quedó igual a la del repo.
// - Nunca imprime el token.
import { fileURLToPath } from 'node:url';
import { PLANTILLAS } from './plantillas.mjs';

const args = process.argv.slice(2);
const APLICAR = args.includes('--aplicar');
const AVISOS = args.includes('--avisos');
const ref = (args.find((a) => a.startsWith('--ref='))?.slice(6) ?? process.env.SUPABASE_PROJECT_REF ?? '').trim();
const token = (process.env.SUPABASE_ACCESS_TOKEN ?? '').trim();

const payload = {};
for (const t of PLANTILLAS) {
  payload[t.claveAsunto] = t.asunto;
  payload[t.claveContenido] = t.html;
  if (AVISOS && t.claveActivar && t.activar) payload[t.claveActivar] = true;
}

const claves = Object.keys(payload);
console.log(`${APLICAR ? 'Se enviarán' : 'Simulacro: se enviarían'} ${claves.length} campos de Auth (${PLANTILLAS.length} plantillas):`);
for (const k of claves) {
  const v = payload[k];
  console.log(`  ${k.padEnd(62)} ${typeof v === 'boolean' ? v : `${String(v).length} caracteres`}`);
}
if (!AVISOS) console.log('\nLos avisos de seguridad NO se activan (usa --avisos para activar los marcados `activar`).');

if (!APLICAR) {
  console.log('\nSimulacro terminado: no se usó la red ni se cambió nada. Para aplicar: añade --aplicar');
  process.exit(0);
}

if (!token) fallar('Falta SUPABASE_ACCESS_TOKEN en el entorno.');
if (!/^[a-z]{20}$/.test(ref)) fallar('Falta el ref del proyecto (SUPABASE_PROJECT_REF o --ref=<ref>); son 20 letras minúsculas.');

const base = `https://api.supabase.com/v1/projects/${ref}/config/auth`;
const cabeceras = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

function fallar(mensaje) {
  console.error(`\n✗ ${mensaje}`);
  process.exit(1);
}

async function leer() {
  const r = await fetch(base, { headers: cabeceras });
  if (!r.ok) fallar(`No se pudo leer la configuración de Auth (HTTP ${r.status}). Revisa el token y el ref.`);
  return r.json();
}

const antes = await leer();
if (!antes.smtp_host) {
  fallar(
    'El proyecto no tiene SMTP propio todavía (smtp_host vacío). Configura primero Authentication → Emails → SMTP Settings\n' +
      '  (ver docs/correos-auth.md): con el correo integrado, Supabase rechaza editar las plantillas.',
  );
}
console.log(`\nSMTP propio detectado (${antes.smtp_host}). Enviando…`);

const r = await fetch(base, { method: 'PATCH', headers: cabeceras, body: JSON.stringify(payload) });
if (!r.ok) {
  const cuerpo = (await r.text()).slice(0, 400);
  fallar(`Supabase rechazó el cambio (HTTP ${r.status}): ${cuerpo}`);
}

const despues = await leer();
const normalizar = (s) => String(s ?? '').replace(/\r\n/g, '\n').trim();
const distintas = claves.filter((k) => typeof payload[k] === 'string' && normalizar(despues[k]) !== normalizar(payload[k]));
const sinActivar = claves.filter((k) => payload[k] === true && despues[k] !== true);

if (distintas.length || sinActivar.length) {
  fallar(`Supabase respondió OK pero estos campos no quedaron como en el repo: ${[...distintas, ...sinActivar].join(', ')}`);
}
console.log(`✓ Aplicado y verificado: ${claves.length} campos coinciden con supabase/templates/ en el proyecto ${ref}.`);
console.log(`  (script: ${fileURLToPath(import.meta.url)})`);
