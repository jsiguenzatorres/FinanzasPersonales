import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { collectMyData, tableReader } from './export';
import { MY_DATA, NOT_PERSONAL, WITHOUT_ID } from './tables';

/** Tablas y columnas según los tipos generados de la base. */
function databaseTables(): Map<string, string[]> {
  const source = readFileSync(
    resolve(__dirname, '../../../../../packages/shared/src/types/database.ts'),
    'utf8',
  ).replace(/\r\n/g, '\n');
  const start = source.indexOf('  public: {');
  const block = source.slice(start, source.indexOf('    Views: {', start));
  return new Map(
    [...block.matchAll(/\n {6}(\w+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\}/g)].map((m) => [
      m[1]!,
      [...m[2]!.matchAll(/^ {10}(\w+):/gm)].map((c) => c[1]!),
    ]),
  );
}

describe('descargar mis datos', () => {
  it('cubre todas las tablas de la base', () => {
    const known = [...Object.keys(MY_DATA), ...NOT_PERSONAL].sort();
    expect([...databaseTables().keys()].sort()).toEqual(known);
  });

  it('filtra por el dueño en toda tabla que lo tiene', () => {
    const tables = databaseTables();
    for (const [table, owner] of Object.entries(MY_DATA)) {
      if (owner) expect(tables.get(table), table).toContain(owner);
      else expect(tables.get(table), table).not.toContain('user_id');
    }
  });

  it('sabe qué tablas no se pueden ordenar por id', () => {
    const tables = databaseTables();
    const without = Object.keys(MY_DATA).filter((table) => !tables.get(table)!.includes('id'));
    expect([...WITHOUT_ID].sort()).toEqual(without.sort());
  });

  it('junta lo que hay y omite las tablas vacías', async () => {
    const data = await collectMyData(async (table) =>
      table === 'accounts' ? [{ id: 'a' }] : table === 'goals' ? [{ id: 'g' }] : [],
    );
    expect(data).toEqual({ accounts: [{ id: 'a' }], goals: [{ id: 'g' }] });
  });

  it('si una tabla falla no entrega una copia incompleta', async () => {
    await expect(
      collectMyData(async (table) => {
        if (table === 'debts') throw new Error('sin conexión');
        return [];
      }),
    ).rejects.toThrow();
  });

  it('pide solo las filas del usuario', async () => {
    const asked: string[] = [];
    const query = {
      eq(column: string, value: string) {
        asked.push(`${column}=${value}`);
        return query;
      },
      or(filter: string) {
        asked.push(filter);
        return query;
      },
      order(column: string) {
        asked.push(`orden ${column}`);
        return query;
      },
      range: async () => ({ data: [], error: null }),
    };
    const client = { from: () => ({ select: () => query }) };
    const read = tableReader(client as never, 'u1');
    await read('collab_spaces', 'owner_id');
    await read('budget_categories', null);
    await read('categories', 'user_id');
    expect(asked).toEqual([
      'owner_id=u1',
      'orden id',
      'orden id',
      'user_id.eq.u1,user_id.is.null',
      'orden id',
    ]);
  });
});
