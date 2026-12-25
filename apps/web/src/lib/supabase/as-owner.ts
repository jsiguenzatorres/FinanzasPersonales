import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';

type Client = SupabaseClient<Database>;
type Table = keyof Database['public']['Tables'];

/** Cómo se limita cada tabla a lo de un usuario. `shared`: también las filas del sistema, que no son de nadie. */
const OWNER: Partial<Record<Table, { column: string; shared?: true }>> = {
  accounts: { column: 'user_id' },
  catalog_items: { column: 'user_id' },
  categories: { column: 'user_id', shared: true },
  cc_installment_plans: { column: 'user_id' },
  collab_spaces: { column: 'owner_id' },
  credit_cards: { column: 'user_id' },
  debts: { column: 'user_id' },
  family_loan_payments: { column: 'user_id' },
  family_loans: { column: 'user_id' },
  income_entries: { column: 'user_id' },
  loan_payments: { column: 'user_id' },
  loan_portfolio: { column: 'user_id' },
  tax_records: { column: 'user_id' },
  transactions: { column: 'user_id' },
  user_category_overrides: { column: 'user_id' },
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Lee con la llave del servidor como si fuera un usuario, para las tareas programadas, donde no hay sesión.
 *
 * Esa llave ignora los permisos por fila, y los cargadores de las pantallas confían en ellos: sin este filtro, el correo
 * de una persona saldría con datos de todas. Aquí cada consulta queda limitada a su dueño aunque quien la escribió no lo
 * pida; una tabla que no esté en la lista, una escritura o una función fallan en vez de leer de más.
 */
export function readAsOwner(admin: Client, userId: string): Client {
  if (!UUID.test(userId)) throw new Error('Usuario no válido.');
  const client = {
    from(table: Table) {
      const rule = OWNER[table];
      if (!rule) throw new Error(`readAsOwner: la tabla ${table} no está permitida.`);
      return {
        select(...args: unknown[]) {
          // Los tipos de cada tabla son distintos; aquí solo importa que el filtro se agregue siempre.
          const query = (
            admin.from(table).select as (...a: unknown[]) => {
              eq(column: string, value: string): unknown;
              or(filter: string): unknown;
            }
          ).apply(admin.from(table), args);
          return rule.shared
            ? query.or(`${rule.column}.is.null,${rule.column}.eq.${userId}`)
            : query.eq(rule.column, userId);
        },
      };
    },
    // Las listas editables se crean la primera vez que alguien las abre con su sesión. Aquí no se escribe nada.
    rpc(name: string) {
      if (name !== 'ensure_my_catalogs') {
        throw new Error(`readAsOwner: la función ${name} no está permitida.`);
      }
      return Promise.resolve({ data: null, error: null });
    },
  };
  return client as unknown as Client;
}
