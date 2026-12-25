/** Lee el texto de un archivo de banco, esté en UTF-8, UTF-16 o la codificación de Windows. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const DELIMITERS = [',', ';', '\t', '|'] as const;

/** Separa un CSV en filas y celdas. El separador se deduce del contenido; las filas vacías se descartan. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const hint = /^sep=(.)\r?\n/i.exec(clean);
  const body = hint ? clean.slice(hint[0].length) : clean;
  if (hint) return split(body, hint[1]!);

  // El bueno es el que parte más filas en el mismo número de columnas.
  let best: string[][] = [];
  let bestScore = -1;
  for (const delimiter of DELIMITERS) {
    const rows = split(body, delimiter);
    const widths = new Map<number, number>();
    for (const row of rows) widths.set(row.length, (widths.get(row.length) ?? 0) + 1);
    const score = Math.max(0, ...[...widths].map(([width, count]) => (width > 1 ? count : 0)));
    if (score > bestScore) [best, bestScore] = [rows, score];
  }
  return best;
}

function split(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell.trim());
    if (row.some((value) => value !== '')) rows.push(row);
    row = [];
    cell = '';
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (char === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n') endRow();
    else if (char !== '\r') cell += char;
  }
  endRow();
  return rows;
}

/** «$1,234.56», «1.234,56», «(45.00)» o «45.00-» como número; `null` si no es un monto. */
export function parseAmount(text: string): number | null {
  let value = text.replace(/US\$|USD|[$€\s\u00a0]/gi, '');
  const negative = /^\(.*\)$|^[-−]|[-−]$/.test(value);
  value = value.replace(/[()+\-−]/g, '');
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(value)) return null;

  const comma = value.lastIndexOf(',');
  const dot = value.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    value = comma > dot ? value.replace(/\./g, '').replace(',', '.') : value.replace(/,/g, '');
  } else if (comma >= 0) {
    value =
      /,\d{1,2}$/.test(value) && comma === value.indexOf(',')
        ? value.replace(',', '.')
        : value.replace(/,/g, '');
  } else if (dot !== value.indexOf('.')) {
    value = value.replace(/\./g, '');
  }

  const amount = Math.round(Number(value) * 100) / 100;
  if (!Number.isFinite(amount)) return null;
  return negative ? -amount : amount;
}

/** `dmy` = 24/12/2026 y `mdy` = 12/24/2026. Las fechas que empiezan por el año no dependen de esto. */
export type DateOrder = 'dmy' | 'mdy';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const ENGLISH: Record<string, string> = {
  jan: 'ene',
  apr: 'abr',
  aug: 'ago',
  set: 'sep',
  dec: 'dic',
};

function dateParts(text: string): string[] | null {
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(text.trim());
  if (compact) return compact.slice(1);
  const match =
    /^(\d{1,4})[/\-. ]+(?:de )?([\p{L}]{3,}|\d{1,2})\.?[/\-. ]+(?:de )?(\d{1,4})(?:[ T].*)?$/iu.exec(
      text.trim(),
    );
  return match ? match.slice(1) : null;
}

/** La fecha en ISO; `null` si no es una fecha que exista. */
export function parseDate(text: string, order: DateOrder): string | null {
  const parts = dateParts(text);
  if (!parts) return null;
  const [a, b, c] = parts as [string, string, string];

  let day: string;
  let month: string;
  let year: string;
  if (a.length === 4) [year, month, day] = [a, b, c];
  else if (/\p{L}/u.test(b)) {
    const name = b.slice(0, 3).toLowerCase();
    [day, month, year] = [a, String(MONTHS.indexOf(ENGLISH[name] ?? name) + 1), c];
  } else if (order === 'mdy') [month, day, year] = [a, b, c];
  else [day, month, year] = [a, b, c];

  if (year.length === 2) year = `20${year}`;
  if (year.length !== 4) return null;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/** Día/mes salvo que alguna fecha solo tenga sentido como mes/día. */
export function detectDateOrder(values: readonly string[]): DateOrder {
  const numeric = values
    .map(dateParts)
    .filter((parts): parts is string[] => parts !== null && parts[0]!.length <= 2)
    .map((parts) => [Number(parts[0]), Number(parts[1])] as const);
  return numeric.some(([, second]) => second > 12) && !numeric.some(([first]) => first > 12)
    ? 'mdy'
    : 'dmy';
}
