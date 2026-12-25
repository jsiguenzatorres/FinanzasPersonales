import { useId } from 'react';
import { cn } from '@flowfinance/ui';
import styles from './assistant-mark.module.css';

/** Desde este tamaño caben la órbita y las chispas; por debajo solo ensucian. */
const DETAIL_FROM = 36;

const ORBIT = { cx: 50, cy: 52, rx: 41, ry: 13 };
const STAR =
  'M66 51.6C66.7 56.2 67.8 57.3 72.4 58C67.8 58.7 66.7 59.8 66 64.4C65.3 59.8 64.2 58.7 59.6 58C64.2 57.3 65.3 56.2 66 51.6Z';

/**
 * El icono de MiCartera: una cartera cuyo broche es una luz viva, rodeada por un cometa. Es decorativo: el nombre va
 * siempre escrito al lado o en el `aria-label` del enlace.
 *
 * `thinking` acelera todo mientras prepara una respuesta; `still` lo deja quieto (avatares que se repiten en un chat).
 */
export function AssistantMark({
  size = 40,
  thinking = false,
  still = false,
  className,
}: {
  size?: number;
  thinking?: boolean;
  still?: boolean;
  className?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ref = (name: string) => `url(#${id}${name})`;
  const detail = size >= DETAIL_FROM;
  const move = (name: string) => (still ? undefined : styles[name]);

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      className={cn(styles.mark, thinking && styles.thinking, className)}
    >
      <defs>
        <radialGradient id={`${id}fondo`} cx="38%" cy="26%" r="85%">
          <stop offset="0" stopColor="#4C7059" />
          <stop offset=".5" stopColor="#263F31" />
          <stop offset="1" stopColor="#0F1C15" />
        </radialGradient>
        <radialGradient id={`${id}ambar`}>
          <stop offset="0" stopColor="#F0A265" stopOpacity=".75" />
          <stop offset="1" stopColor="#BD5A34" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}verde`}>
          <stop offset="0" stopColor="#8FC7A0" stopOpacity=".55" />
          <stop offset="1" stopColor="#3E5A45" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}cuero`} x1="0" y1="0" x2=".7" y2="1">
          <stop offset="0" stopColor="#EBA077" />
          <stop offset=".45" stopColor="#BD5A34" />
          <stop offset="1" stopColor="#7C3419" />
        </linearGradient>
        <linearGradient id={`${id}tarjeta`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFFAF0" />
          <stop offset="1" stopColor="#D8C08D" />
        </linearGradient>
        <radialGradient id={`${id}luz`}>
          <stop offset="0" stopColor="#FFF6DC" />
          <stop offset=".35" stopColor="#FFD58A" stopOpacity=".85" />
          <stop offset="1" stopColor="#FFB257" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}brillo`}>
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".8" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}borde`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE3B8" stopOpacity=".9" />
          <stop offset=".45" stopColor="#FFE3B8" stopOpacity=".08" />
          <stop offset="1" stopColor="#E58A5B" stopOpacity=".65" />
        </linearGradient>
        <clipPath id={`${id}disco`}>
          <circle cx="50" cy="50" r="50" />
        </clipPath>
        <clipPath id={`${id}cuerpo`}>
          <rect x="24" y="40" width="50" height="35" rx="9" />
        </clipPath>
        <clipPath id={`${id}detras`}>
          <rect x="0" y="30" width="100" height="22" />
        </clipPath>
        <clipPath id={`${id}delante`}>
          <rect x="0" y="52" width="100" height="22" />
        </clipPath>
      </defs>

      <g clipPath={ref('disco')}>
        <rect width="100" height="100" fill={ref('fondo')} />
        <ellipse className={move('aurora')} cx="74" cy="70" rx="42" ry="34" fill={ref('ambar')} />
        <ellipse className={move('auroraB')} cx="24" cy="30" rx="38" ry="30" fill={ref('verde')} />

        {detail && <Orbit half={ref('detras')} comet={move('comet')} faint />}

        <g className={move('wallet')}>
          <ellipse cx="49" cy="79" rx="25" ry="3.4" fill="#08110C" opacity=".45" />
          <g className={move('card')}>
            <rect x="31" y="29" width="35" height="24" rx="4" fill={ref('tarjeta')} />
            <rect x="35.5" y="34" width="7" height="5" rx="1.3" fill="#B08A4E" />
            <rect x="46" y="35.4" width="15" height="2.2" rx="1.1" fill="#9A7A45" opacity=".55" />
          </g>
          <rect x="24" y="40" width="50" height="35" rx="9" fill={ref('cuero')} />
          <path
            d="M28 41.2H70"
            stroke="#FFD9BD"
            strokeOpacity=".7"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          {detail && (
            <rect
              x="27.5"
              y="44"
              width="43"
              height="27.5"
              rx="6"
              fill="none"
              stroke="#FFE1CC"
              strokeOpacity=".35"
              strokeWidth=".9"
              strokeDasharray="2.6 2.4"
            />
          )}
          <g clipPath={ref('cuerpo')}>
            <rect
              className={move('sweep')}
              opacity="0"
              x="38"
              y="36"
              width="12"
              height="44"
              fill={ref('brillo')}
              transform="skewX(-18)"
            />
          </g>
          <path d="M78 49.5H66A8.5 8.5 0 0 0 66 66.5H78Z" fill="#6E2C14" />
          <path
            d="M78 49.5H66A8.5 8.5 0 0 0 57.5 58"
            fill="none"
            stroke="#F3B48F"
            strokeOpacity=".7"
            strokeWidth="1"
          />
          <circle className={move('halo')} cx="66" cy="58" r="15" fill={ref('luz')} />
          <path className={move('star')} d={STAR} fill="#FFFDF5" />
        </g>

        {detail && (
          <>
            <Orbit half={ref('delante')} comet={move('comet')} />
            {!still &&
              [
                [34, 34, 1.1, 0],
                [58, 30, 0.8, 1.3],
                [74, 38, 1.2, 2.3],
                [44, 26, 0.7, 3.2],
              ].map(([x, y, r, delay]) => (
                <circle
                  key={x}
                  className={styles.spark}
                  style={{ animationDelay: `${delay}s` }}
                  cx={x}
                  cy={y}
                  r={r}
                  fill="#FFE2A8"
                />
              ))}
          </>
        )}
      </g>
      <circle cx="50" cy="50" r="49.2" fill="none" stroke={ref('borde')} strokeWidth="1.6" />
    </svg>
  );
}

/** Media órbita: la de atrás se dibuja antes que la cartera y la de delante después, y así el cometa la rodea. */
function Orbit({ half, comet, faint = false }: { half: string; comet?: string; faint?: boolean }) {
  return (
    <g transform="rotate(-16 50 52)" opacity={faint ? 0.5 : 1}>
      <g clipPath={half}>
        <ellipse {...ORBIT} fill="none" stroke="#FFE3B8" strokeOpacity=".2" strokeWidth=".7" />
        {[
          { tail: 16, width: 1.1, opacity: 0.45 },
          { tail: 7, width: 1.9, opacity: 0.95 },
        ].map(({ tail, width, opacity }) => (
          <ellipse
            key={tail}
            {...ORBIT}
            className={comet}
            fill="none"
            stroke="#FFDFA3"
            strokeOpacity={opacity}
            strokeWidth={width}
            strokeLinecap="round"
            pathLength={100}
            // La punta de los dos trazos coincide: el ancho y corto es la cabeza, el fino y largo la estela.
            strokeDasharray={`0 ${16 - tail} ${tail} 84`}
          />
        ))}
      </g>
    </g>
  );
}

/** Versión de una tinta para el menú, junto a los demás iconos de línea. */
export function AssistantGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.5 7H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-1.5" />
      <path d="M6 7V5.5A1.5 1.5 0 0 1 7.500 4H12" />
      <path d="M20 12.500h-3.500a2 2 0 0 0 0 4H20Z" />
      <path
        d="M18.500 2.200c.35 2.300.9 2.850 3.200 3.200-2.300.35-2.850.9-3.200 3.200-.35-2.300-.9-2.850-3.200-3.200 2.300-.35 2.850-.9 3.200-3.200Z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}
