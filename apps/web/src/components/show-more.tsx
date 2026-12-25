import Link from 'next/link';
import { Button } from '@flowfinance/ui';
import { LIST_STEP } from '@/lib/lists/visible';

/** Al pie de una lista larga: cuántos se ven y un botón para traer más. */
export function ShowMore({ shown, total, path }: { shown: number; total: number; path: string }) {
  if (shown >= total) return null;
  return (
    <div className="flex flex-col items-center gap-2 py-2 text-sm text-muted-foreground">
      <p>
        Se muestran los {shown.toLocaleString('es-SV')} más recientes de {total.toLocaleString('es-SV')}.
      </p>
      <Button asChild variant="outline">
        <Link href={`${path}${path.includes('?') ? '&' : '?'}n=${shown + LIST_STEP}`} scroll={false}>
          Ver más
        </Link>
      </Button>
    </div>
  );
}
