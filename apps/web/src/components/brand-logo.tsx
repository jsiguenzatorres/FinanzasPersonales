import Image from 'next/image';
import { cn } from '@flowfinance/ui';

/**
 * Logo de NovaCashtera (archivos en public/brand, generados desde docs/marketing/logos).
 *
 * - `variante`: "compacto" (símbolo + nombre; barras y menús) u "horizontal" (agrega "por NovaTech"; paneles y pie).
 * - `fondo`: sobre qué color se pone. "claro" y "oscuro" fijan la versión; "auto" sigue el tema de la app
 *   (modo claro/oscuro) mostrando una u otra con CSS, sin parpadeo al hidratar. En "auto" el navegador solo descarga
 *   la versión visible (la otra está oculta y la carga es diferida).
 *
 * El tamaño se da con `className` (alto, p. ej. `h-7`); el ancho sale de la proporción del archivo.
 */
const MEDIDAS = {
  compacto: { ancho: 2032, alto: 310 },
  horizontal: { ancho: 2033, alto: 348 },
} as const;

export const NOMBRE_MARCA = 'NovaCashtera';

type Props = {
  variante?: keyof typeof MEDIDAS;
  fondo?: 'auto' | 'claro' | 'oscuro';
  className?: string;
  /** Cargar de inmediato (logo visible al abrir la página). Por defecto la carga es diferida. */
  priority?: boolean;
};

export function BrandLogo({ variante = 'compacto', fondo = 'auto', className, priority = false }: Props) {
  const { ancho, alto } = MEDIDAS[variante];
  // Ambas versiones llevan alt: la oculta (display:none) sale del árbol de accesibilidad, y la visible siempre tiene nombre.
  const imagen = (tono: 'claro' | 'oscuro', extra?: string) => (
    <Image
      src={`/brand/logo-${variante}-${tono}.svg`}
      alt={NOMBRE_MARCA}
      width={ancho}
      height={alto}
      unoptimized
      priority={priority && fondo !== 'auto'}
      className={cn('w-auto', className, extra)}
    />
  );

  if (fondo === 'claro') return imagen('claro');
  if (fondo === 'oscuro') return imagen('oscuro');

  return (
    <>
      {imagen('claro', 'dark:hidden')}
      {imagen('oscuro', 'hidden dark:block')}
    </>
  );
}
