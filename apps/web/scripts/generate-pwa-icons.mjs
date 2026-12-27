// Genera los íconos de la PWA (apps/web/public/icons/*) a partir de los SVG oficiales de la marca en
// docs/marketing/logos. Los PNG resultantes SE COMMITEAN: no hace falta correr esto en cada build.
//
//   node apps/web/scripts/generate-pwa-icons.mjs
//
// Qué sale y para qué:
//   icon-192.png / icon-512.png            purpose "any"      (ilustración completa, esquinas redondeadas)
//   icon-maskable-192.png / -512.png       purpose "maskable" (icono-app-maskable.svg: sangrado completo; Android lo
//                                          recorta en círculo/squircle y el símbolo queda dentro de la zona segura)
//   apple-touch-icon.png (180)             iOS: cuadrado completo, sin transparencia (iOS pone las esquinas)
//   badge-96.png                           avisos en Android: silueta blanca sobre transparente (el sistema la colorea)
//   favicon.svg                            pestaña del navegador
//
// `sharp` no es dependencia directa: viene con `next` (optimización de imágenes), así que se resuelve desde ahí.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const aqui = (ruta) => fileURLToPath(new URL(ruta, import.meta.url));
const requireDesdeNext = createRequire(createRequire(import.meta.url).resolve('next/package.json'));
const sharp = requireDesdeNext('sharp');

const LOGOS = aqui('../../../docs/marketing/logos/');
const SALIDA = aqui('../public/icons/');
mkdirSync(SALIDA, { recursive: true });

const normal = LOGOS + 'favicon.svg';
const maskable = LOGOS + 'icono-app-maskable.svg';

// `density` alto para que el SVG se rasterice nítido antes de reducirlo.
const png = (origen, tam, destino) =>
  sharp(origen, { density: 384 }).resize(tam, tam).png({ compressionLevel: 9 }).toFile(SALIDA + destino);

// Para "any" se usa la misma ilustración completa (con los detalles de la cartera) y se redondean las esquinas.
// favicon.svg es una versión simplificada para tamaños muy chicos: se queda solo para la pestaña del navegador.
async function redondeado(origen, tam, destino) {
  const mascara = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${tam}" height="${tam}"><rect width="${tam}" height="${tam}" rx="${Math.round(tam * 0.22)}"/></svg>`,
  );
  await sharp(origen, { density: 384 })
    .resize(tam, tam)
    .composite([{ input: mascara, blend: 'dest-in' }])
    .png({ compressionLevel: 9 })
    .toFile(SALIDA + destino);
}

await redondeado(maskable, 192, 'icon-192.png');
await redondeado(maskable, 512, 'icon-512.png');
await png(maskable, 192, 'icon-maskable-192.png');
await png(maskable, 512, 'icon-maskable-512.png');
await png(maskable, 180, 'apple-touch-icon.png');
// Android pinta de un solo color todo lo que no sea transparente: sin quitar el fondo saldría un cuadrado.
const silueta = readFileSync(normal, 'utf8')
  .replace(/<rect [^>]*\/>/, '')
  .replace(/fill="#[0-9A-Fa-f]{6}"/g, 'fill="#fff"');
await png(Buffer.from(silueta), 96, 'badge-96.png');
copyFileSync(normal, SALIDA + 'favicon.svg');

console.log('Íconos generados en apps/web/public/icons');
