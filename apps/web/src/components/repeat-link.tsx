import Link from 'next/link';
import { Button } from '@flowfinance/ui';

/** En el detalle de un gasto o un ingreso: hacerlo fijo o, si ya lo es, pasar sus datos a los próximos. */
export function RepeatLink({
  movement,
  id,
  repeats,
}: {
  movement: 'gasto' | 'ingreso';
  id: string;
  repeats: boolean;
}) {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={`/app/fijos/nuevo?${movement}=${id}`}>
        {repeats ? 'Actualizar los próximos con estos datos' : 'Que se repita'}
      </Link>
    </Button>
  );
}

/** En el formulario de un gasto o ingreso nuevo: al guardarlo se pasa a elegir cada cuánto se repite. */
export function RepeatCheckbox({ defaultChecked }: { defaultChecked?: boolean }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        name="repeat"
        defaultChecked={defaultChecked}
        className="mt-0.5 h-4 w-4 shrink-0"
      />
      <span>
        Se repite
        <span className="block text-xs text-muted-foreground">
          Al guardar eliges cada cuánto y no tendrás que volver a anotarlo.
        </span>
      </span>
    </label>
  );
}
