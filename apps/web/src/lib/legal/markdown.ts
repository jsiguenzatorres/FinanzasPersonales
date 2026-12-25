/** El subconjunto de Markdown que usan los textos legales: títulos `##`, párrafos, listas, tablas, negritas y enlaces. */
export type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] };

export type Inline = { text: string; bold?: boolean; href?: string };

const cells = (line: string) =>
  line
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((value) => value.trim());

export function parseBlocks(source: string): Block[] {
  return source
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim().split('\n'))
    .filter((lines) => lines[0])
    .map((lines): Block => {
      const first = lines[0]!;
      if (first.startsWith('## ')) return { kind: 'heading', text: first.slice(3) };
      if (first.startsWith('- ')) return { kind: 'list', items: lines.map((line) => line.replace(/^- /, '')) };
      if (first.startsWith('|')) {
        // La segunda línea es el separador `|---|`.
        return { kind: 'table', head: cells(first), rows: lines.slice(2).map(cells) };
      }
      return { kind: 'paragraph', text: lines.join(' ') };
    });
}

export function parseInline(text: string): Inline[] {
  return text
    .split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/)
    .filter(Boolean)
    .map((part) => {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
      if (link) return { text: link[1]!, href: link[2]! };
      return part.startsWith('**') && part.endsWith('**') ? { text: part.slice(2, -2), bold: true } : { text: part };
    });
}
