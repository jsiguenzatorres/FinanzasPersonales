import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';
import { parseBlocks, parseInline } from '@/lib/legal/markdown';
import type { LegalInfo } from '@/lib/legal/info';

function Text({ value }: { value: string }) {
  return parseInline(value).map((part, index) => {
    if (part.href) {
      const external = part.href.startsWith('http');
      return (
        <a
          key={index}
          href={part.href}
          className="text-landing-terracotta underline"
          {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
        >
          {part.text}
        </a>
      );
    }
    return part.bold ? <strong key={index}>{part.text}</strong> : <span key={index}>{part.text}</span>;
  });
}

/** Página de un texto legal: se puede leer sin sesión e imprimir. */
export function LegalDocument({ title, info, source }: { title: string; info: LegalInfo; source: string }) {
  return (
    <main className="min-h-screen bg-landing-cream px-6 py-10 text-landing-ink">
      <article className="mx-auto max-w-2xl space-y-4 text-sm leading-relaxed">
        <Link href="/" className="inline-block print:hidden">
          <BrandLogo variante="horizontal" fondo="claro" className="h-9" />
        </Link>
        <h1 className="font-display text-2xl">{title}</h1>
        <p className="text-xs text-landing-ink-soft">Publicado el {info.publishedOn}.</p>

        {parseBlocks(source).map((block, index) => {
          if (block.kind === 'heading') {
            return (
              <h2 key={index} className="pt-4 font-display text-lg">
                {block.text}
              </h2>
            );
          }
          if (block.kind === 'list') {
            return (
              <ul key={index} className="list-disc space-y-1 pl-5">
                {block.items.map((item, i) => (
                  <li key={i}>
                    <Text value={item} />
                  </li>
                ))}
              </ul>
            );
          }
          if (block.kind === 'table') {
            return (
              <div key={index} className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr>
                      {block.head.map((value) => (
                        <th key={value} className="border-b border-landing-ink/20 py-2 pr-3 font-medium">
                          {value}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, i) => (
                      <tr key={i} className="align-top">
                        {row.map((value, j) => (
                          <td key={j} className="border-b border-landing-ink/10 py-2 pr-3">
                            <Text value={value} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          return (
            <p key={index}>
              <Text value={block.text} />
            </p>
          );
        })}
      </article>
    </main>
  );
}
