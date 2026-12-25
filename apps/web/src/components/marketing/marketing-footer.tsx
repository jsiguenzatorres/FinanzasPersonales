import Link from 'next/link';
import { BrandLogo, NOMBRE_MARCA } from '@/components/brand-logo';
import { LegalLinks } from '@/components/legal/legal-links';

export function MarketingFooter() {
  return (
    <footer className="border-t border-landing-ink/10 bg-landing-paper py-10">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 sm:flex-row">
        <Link href="/" className="flex items-center">
          <BrandLogo variante="horizontal" fondo="claro" className="h-9" />
        </Link>
        <Link href="/portal" className="text-xs text-landing-ink-soft hover:underline">
          ¿Te prestaron dinero? Consulta tu préstamo
        </Link>
        <LegalLinks className="text-xs text-landing-ink-soft" />
        <p className="font-mono text-xs text-landing-ink-soft/70">
          © {new Date().getFullYear()} {NOMBRE_MARCA} · Hecho en El Salvador 🇸🇻
        </p>
      </div>
    </footer>
  );
}
