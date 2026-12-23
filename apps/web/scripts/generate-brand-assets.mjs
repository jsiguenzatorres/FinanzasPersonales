// Prepara los archivos de marca que usa la app a partir de los SVG oficiales de docs/marketing/logos:
//
//   node apps/web/scripts/generate-brand-assets.mjs
//
// Salida (se COMMITEA; no hace falta correrlo en cada build):
//   apps/web/public/brand/logo-{compacto,horizontal}-{claro,oscuro}.svg   copia tal cual de la fuente
//   apps/web/public/brand/og-novacashtera.png                              imagen para compartir en redes (1200x630)
//
// Los SVG de logo son trazados (sin <text> ni tipografías), así que se ven igual en cualquier navegador.
// "claro" = para fondos claros (tinta + terracota); "oscuro" = para fondos oscuros (crema + terracota suave).
// Los componentes eligen la variante con `BrandLogo` (src/components/brand-logo.tsx).
//
// `sharp` no es dependencia directa: viene con `next`, así que se resuelve desde ahí (igual que generate-pwa-icons.mjs).
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const aqui = (ruta) => fileURLToPath(new URL(ruta, import.meta.url));
const requireDesdeNext = createRequire(createRequire(import.meta.url).resolve('next/package.json'));
const sharp = requireDesdeNext('sharp');

const ORIGEN = aqui('../../../docs/marketing/logos/');
const SALIDA = aqui('../public/brand/');
const CREMA = '#F7F0E3';
const TERRACOTA = '#BD5A34';
mkdirSync(SALIDA, { recursive: true });

for (const nombre of ['logo-compacto-claro', 'logo-compacto-oscuro', 'logo-horizontal-claro', 'logo-horizontal-oscuro']) {
  copyFileSync(`${ORIGEN}${nombre}.svg`, `${SALIDA}${nombre}.svg`);
  console.log(`${nombre}.svg`);
}

// Imagen para compartir (Open Graph / Twitter): logo con eslogan centrado sobre crema y una banda terracota abajo.
const ANCHO = 1200;
const ALTO = 630;
const BANDA = 24;
const logo = await sharp(`${ORIGEN}logo-eslogan-claro.svg`, { density: 384 }).resize({ width: 940 }).png().toBuffer();
const { height: altoLogo } = await sharp(logo).metadata();

const info = await sharp({ create: { width: ANCHO, height: ALTO, channels: 3, background: CREMA } })
  .composite([
    { input: logo, left: Math.round((ANCHO - 940) / 2), top: Math.round((ALTO - BANDA - altoLogo) / 2) },
    {
      input: { create: { width: ANCHO, height: BANDA, channels: 3, background: TERRACOTA } },
      left: 0,
      top: ALTO - BANDA,
    },
  ])
  .png({ compressionLevel: 9 })
  .toFile(`${SALIDA}og-novacashtera.png`);

console.log(`og-novacashtera.png ${info.width}x${info.height} (${info.size} bytes)`);
