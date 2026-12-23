import { Share, SquarePlus } from 'lucide-react';

/**
 * Pasos para instalar en iPhone/iPad. Safari no tiene aviso automático de instalación:
 * hay que hacerlo desde el menú Compartir. (Desde iOS 16.4 también funciona en Chrome/Edge de iOS.)
 */
export function IosInstallSteps() {
  return (
    <ol className="space-y-2 text-sm text-muted-foreground">
      <li className="flex items-start gap-2.5">
        <span className="mt-px flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
          1
        </span>
        <span>
          Toca el botón <b className="font-medium text-foreground">Compartir</b>{' '}
          <Share className="inline h-4 w-4 align-[-3px]" aria-hidden="true" /> en la barra de Safari.
        </span>
      </li>
      <li className="flex items-start gap-2.5">
        <span className="mt-px flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
          2
        </span>
        <span>
          Elige <b className="font-medium text-foreground">Añadir a pantalla de inicio</b>{' '}
          <SquarePlus className="inline h-4 w-4 align-[-3px]" aria-hidden="true" /> y confirma con{' '}
          <b className="font-medium text-foreground">Añadir</b>.
        </span>
      </li>
    </ol>
  );
}
