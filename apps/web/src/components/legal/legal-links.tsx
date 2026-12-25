import Link from 'next/link';
import { legalInfo } from '@/lib/legal/info';

/** Enlaces a los textos legales; nada mientras no estén publicados. Las páginas que lo usen deben ser dinámicas. */
export function LegalLinks({ className }: { className?: string }) {
  if (!legalInfo()) return null;
  return (
    <p className={className}>
      <Link href="/privacidad" className="hover:underline">
        Privacidad
      </Link>{' '}
      ·{' '}
      <Link href="/terminos" className="hover:underline">
        Términos de uso
      </Link>
    </p>
  );
}
