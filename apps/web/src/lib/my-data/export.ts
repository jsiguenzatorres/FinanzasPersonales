import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { readAllPages } from '@/lib/read-all-pages';
import { MY_DATA, WITH_SYSTEM_ROWS, WITHOUT_ID } from './tables';

export type Row = Record<string, unknown>;
export type ReadTable = (table: string, owner: string | null) => Promise<Row[]>;

/** Cuántas tablas se leen a la vez. */
const PARALLEL = 6;
/** Cuánto sirven los enlaces a los archivos adjuntos que van en la descarga. */
export const FILE_LINK_HOURS = 24;

/** Lee cada tabla con la sesión del usuario (RLS). Si una falla, lanza: una copia incompleta debe avisar. */
export function tableReader(supabase: SupabaseClient<Database>, userId: string): ReadTable {
  // El nombre de la tabla sale de MY_DATA; la consulta genérica no necesita los tipos de cada una.
  const client = supabase as unknown as SupabaseClient;
  return (table, owner) =>
    readAllPages<Row>((from, to) => {
      const query = client.from(table).select('*');
      const own = !owner
        ? query
        : WITH_SYSTEM_ROWS.has(table)
          ? query.or(`${owner}.eq.${userId},${owner}.is.null`)
          : query.eq(owner, userId);
      // Con un orden fijo, dos páginas nunca repiten ni saltan filas.
      return (WITHOUT_ID.has(table) ? own : own.order('id')).range(from, to);
    });
}

/** Todas las tablas del usuario; las vacías no aparecen. */
export async function collectMyData(read: ReadTable): Promise<Record<string, Row[]>> {
  const tables = Object.entries(MY_DATA);
  const found = new Map<string, Row[]>();
  let next = 0;
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let i = next++; i < tables.length; i = next++) {
        const [table, owner] = tables[i]!;
        found.set(table, await read(table, owner));
      }
    }),
  );
  return Object.fromEntries(
    tables
      .map(([table]) => [table, found.get(table)!] as const)
      .filter(([, rows]) => rows.length > 0),
  );
}
