import Link from 'next/link';
import { cn } from '@flowfinance/ui';

/** Dos formas de ver lo mismo (lista o resumen). Son enlaces: la elegida queda en la dirección de la página. */
export function ViewTabs({
  tabs,
  current,
}: {
  tabs: readonly { value: string; label: string; href: string }[];
  current: string;
}) {
  return (
    <nav aria-label="Forma de ver" className="flex gap-6 border-b border-border">
      {tabs.map((tab) => (
        <Link
          key={tab.value}
          href={tab.href}
          scroll={false}
          aria-current={tab.value === current ? 'page' : undefined}
          className={cn(
            '-mb-px flex min-h-11 items-center border-b-2 text-sm font-medium transition-colors',
            tab.value === current
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
