// Genera el logo que usan los correos de Supabase Auth (apps/web/public/email/logo-correo.png) a partir del SVG
// oficial de la marca en docs/marketing/logos. El PNG resultante SE COMMITEA: no hace falta correr esto en cada build.
//
//   node apps/web/scripts/generate-email-assets.mjs
//
// Por qué PNG y no SVG: Gmail, Outlook y la mayoría de los clientes de correo no muestran SVG.
// Por qué fondo crema opaco: en modo oscuro algunos clientes invierten los fondos claros pero no las imágenes; con el
// fondo crema dentro de la propia imagen, el logo (tinta oscura) siempre se lee.
// Tamaño: 600 px de ancho (se muestra a 300 px: nítido en pantallas de alta densidad). Si cambia, ajustar
// MARCA.logo en supabase/templates/marca.mjs.
//
// `sharp` no es dependencia directa: viene con `next` (optimización de imágenes), así que se resuelve desde ahí.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const aqui = (ruta) => fileURLToPath(new URL(ruta, import.meta.url));
const requireDesdeNext = createRequire(createRequire(import.meta.url).resolve('next/package.json'));
const sharp = requireDesdeNext('sharp');

const ORIGEN = aqui('../../../docs/marketing/logos/logo-horizontal-claro.svg');
const SALIDA = aqui('../public/email/');
const CREMA = '#F7F0E3';
mkdirSync(SALIDA, { recursive: true });

const info = await sharp(ORIGEN, { density: 384 })
  .resize({ width: 600 })
  .flatten({ background: CREMA })
  .png({ compressionLevel: 9 })
  .toFile(SALIDA + 'logo-correo.png');

console.log(`logo-correo.png ${info.width}x${info.height} (${info.size} bytes)`);
