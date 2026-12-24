import { ArrowDown, ArrowUp } from 'lucide-react';
import { cn } from '@flowfinance/ui';

/** Cambio contra el período anterior: flecha y signo dicen la dirección; el color, si conviene. */
export function Delta({
  change,
  goodWhenUp,
  neutral = false,
  unit = '%',
}: {
  change: number | null;
  goodWhenUp: boolean;
  /** Subir o bajar no es ni bueno ni malo (cantidad de movimientos). */
  neutral?: boolean;
  unit?: '%' | ' pts';
}) {
  if (change === null) return <span className="text-xs text-muted-foreground">—</span>;
  const rounded = Math.round(change);
  if (rounded === 0)
    return <span className="font-mono text-xs text-muted-foreground">= igual</span>;
  const up = rounded > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  // Pasar de $1 a $900 daría +89900 %: a partir de cierto punto la cifra exacta no informa.
  const text = Math.abs(rounded) > 999 ? '>999' : String(Math.abs(rounded));
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 font-mono text-xs',
        neutral ? 'text-muted-foreground' : up === goodWhenUp ? 'text-ff-green' : 'text-ff-red',
      )}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      <span className="sr-only">{up ? 'subió' : 'bajó'}</span>
      {text}
      {unit}
    </span>
  );
}
