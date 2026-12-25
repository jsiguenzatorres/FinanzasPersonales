import Link from 'next/link';
import { MINIMUM_AGE } from '@/lib/legal/info';

const link = 'text-landing-terracotta underline';

/**
 * Las dos casillas del consentimiento. La de la IA va aparte, sin marcar y es opcional: sin ella la app funciona y no
 * se envía nada a la IA. Los enlaces abren en otra pestaña para no perder lo escrito en el formulario.
 */
export function ConsentFields() {
  return (
    <div className="space-y-3 text-sm text-landing-ink">
      <label className="flex items-start gap-2">
        <input type="checkbox" name="acceptLegal" required className="mt-1" />
        <span>
          Tengo {MINIMUM_AGE} años o más, y acepto los{' '}
          <Link href="/terminos" target="_blank" className={link}>
            términos de uso
          </Link>{' '}
          y la{' '}
          <Link href="/privacidad" target="_blank" className={link}>
            política de privacidad
          </Link>
          .
        </span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="aiConsent" className="mt-1" />
        <span>
          Autorizo enviar mis datos a proveedores de inteligencia artificial cuando use esas funciones (opcional; se puede
          cambiar en Configuración).
        </span>
      </label>
    </div>
  );
}
