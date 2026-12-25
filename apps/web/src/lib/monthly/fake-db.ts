import { createClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';

/** Solo para pruebas: una base en memoria que entiende las consultas que hacen los envíos mensuales. */

export type Row = Record<string, unknown>;

function matches(row: Row, column: string, condition: string): boolean {
  const negated = condition.startsWith('not.');
  const [, op, value] = /^(\w+)\.(.*)$/s.exec(negated ? condition.slice(4) : condition)!;
  const actual = row[column] ?? null;
  const result = (() => {
    switch (op) {
      case 'is':
        return value === 'null' ? actual === null : String(actual) === value;
      case 'in':
        return value!.slice(1, -1).replaceAll('"', '').split(',').includes(String(actual));
    }
    // Como en la base: comparar con un nulo no es verdadero ni falso.
    if (actual === null) return false;
    const order =
      typeof actual === 'number'
        ? actual - Number(value)
        : String(actual) < value!
          ? -1
          : Number(String(actual) > value!);
    switch (op) {
      case 'eq':
        return order === 0;
      case 'neq':
        return order !== 0;
      case 'gt':
        return order > 0;
      case 'gte':
        return order >= 0;
      case 'lt':
        return order < 0;
      case 'lte':
        return order <= 0;
      default:
        throw new Error(`Operador sin imitar: ${op}`);
    }
  })();
  return negated ? !result : result;
}

const NOT_FILTERS = ['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'];

export function fakeDb(tables: Record<string, Row[]>) {
  const client = createClient<Database>('http://localhost:1', 'llave', {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const table = url.pathname.split('/').pop()!;
        const rows = (tables[table] ??= []);
        const method = init?.method ?? 'GET';
        const headers = new Headers(init?.headers);
        const respond = (body: unknown, status = 200) =>
          new Response(status === 204 ? null : JSON.stringify(body), {
            status,
            headers: { 'content-type': 'application/json' },
          });

        if (method === 'POST') {
          const body = JSON.parse(String(init!.body)) as Row | Row[];
          const keys = url.searchParams.get('on_conflict')?.split(',');
          for (const row of [body].flat()) {
            if (keys && rows.some((r) => keys.every((key) => r[key] === row[key]))) continue;
            rows.push({
              id: crypto.randomUUID(),
              ...(table === 'statement_recipients'
                ? { enabled: true, unsubscribed_at: null, last_sent_period: null }
                : {}),
              ...row,
            });
          }
          return respond(null, 201);
        }

        const found = rows.filter((row) =>
          [...url.searchParams].every(([key, value]) => {
            if (NOT_FILTERS.includes(key)) return true;
            if (key !== 'or') return matches(row, key, value);
            return value
              .slice(1, -1)
              .split(',')
              .some((part) => {
                const [, column, condition] = /^(\w+)\.(.*)$/.exec(part)!;
                return matches(row, column!, condition!);
              });
          }),
        );
        if (method === 'PATCH') {
          for (const row of found) Object.assign(row, JSON.parse(String(init!.body)));
          return url.searchParams.has('select') ? respond(found) : respond(null, 204);
        }
        if (method === 'DELETE') {
          tables[table] = rows.filter((row) => !found.includes(row));
          return respond(null, 204);
        }
        const single = headers.get('accept')?.includes('pgrst.object');
        if (single && found.length !== 1)
          return respond({ code: 'PGRST116', details: `${found.length} rows` }, 406);
        return respond(single ? found[0] : found);
      },
    },
  });
  return { client, tables };
}
