import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { Download } from 'lucide-react';

export default function MyDataPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/app/configuracion" className="text-sm text-muted-foreground hover:underline">
          ← Configuración
        </Link>
        <h1 className="mt-2 font-display text-2xl">Mis datos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Una copia de todo lo que has registrado: movimientos, cuentas, deudas, metas, contactos y
          tus conversaciones con MiCartera.
        </p>
      </div>

      <Card className="animate-fade-in-up">
        <CardContent className="space-y-4 py-5">
          <Button asChild className="w-full sm:w-auto">
            {/* Es un archivo, no una pantalla: un enlace normal deja que el navegador lo descargue. */}
            <a href="/app/configuracion/mis-datos/descargar" download>
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              Descargar mis datos
            </a>
          </Button>
          <p className="text-sm text-muted-foreground">
            Guárdalo en un lugar seguro: contiene tu información financiera. Está en formato JSON,
            que otros servicios pueden leer. Para ver tus cifras en Excel o PDF, usa el botón
            Exportar de cada reporte.
          </p>
        </CardContent>
      </Card>

      <p className="text-sm text-muted-foreground">
        ¿Ya no quieres usar la app?{' '}
        <Link href="/app/configuracion/eliminar-cuenta" className="text-ff-red underline underline-offset-4">
          Eliminar mi cuenta
        </Link>
      </p>
    </div>
  );
}
