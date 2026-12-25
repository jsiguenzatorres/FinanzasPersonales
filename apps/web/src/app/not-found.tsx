import Link from 'next/link';
import { Button } from '@flowfinance/ui';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="font-display text-2xl">No encontramos esa página</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Puede que la dirección haya cambiado o que lo hayas borrado.
      </p>
      <Button asChild className="mt-6">
        <Link href="/app">Ir al inicio</Link>
      </Button>
    </main>
  );
}
