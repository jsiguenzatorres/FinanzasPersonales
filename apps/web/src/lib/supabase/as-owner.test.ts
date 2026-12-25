import { createClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { describe, expect, it } from 'vitest';
import { loadCommitments } from '@/lib/commitments/load';
import { loadPanelData } from '@/lib/dashboard/panel/load';
import { loadStatementLoans } from '@/lib/statements/load';
import { readAsOwner } from './as-owner';

const USER = 'a0a00000-0000-4000-8000-000000000001';

/** Cliente real con una red de mentira: así se ve la consulta que de verdad saldría. */
function spy(rows: Record<string, unknown[]> = {}) {
  const urls: URL[] = [];
  const admin = createClient<Database>('http://localhost:1', 'llave', {
    auth: { persistSession: false },
    global: {
      fetch: async (input) => {
        const url = new URL(String(input instanceof Request ? input.url : input));
        urls.push(url);
        const table = url.pathname.split('/').pop()!;
        return new Response(JSON.stringify(rows[table] ?? []), {
          headers: { 'content-type': 'application/json' },
        });
      },
    },
  });
  return { client: readAsOwner(admin, USER), urls };
}

/** Falso si una consulta podría traer filas de otra persona. */
const limited = (url: URL) =>
  url.searchParams.getAll('user_id').includes(`eq.${USER}`) ||
  url.searchParams.getAll('owner_id').includes(`eq.${USER}`) ||
  url.searchParams.getAll('or').includes(`(user_id.is.null,user_id.eq.${USER})`);

describe('readAsOwner', () => {
  it('limita al dueño aunque la consulta no lo pida, y conserva sus propios filtros', async () => {
    const { client, urls } = spy();
    await client.from('family_loans').select('id').eq('status', 'active');
    expect(urls[0]!.searchParams.get('user_id')).toBe(`eq.${USER}`);
    expect(urls[0]!.searchParams.get('status')).toBe('eq.active');
  });

  it('en las categorías deja también las del sistema', async () => {
    const { client, urls } = spy();
    await client.from('categories').select('id');
    expect(urls[0]!.searchParams.get('or')).toBe(`(user_id.is.null,user_id.eq.${USER})`);
  });

  it('rechaza tablas desconocidas, escrituras, funciones y un usuario que no es un id', () => {
    const { client } = spy();
    expect(() => client.from('users')).toThrow(/no está permitida/);
    expect((client.from('family_loans') as unknown as { update?: unknown }).update).toBeUndefined();
    expect(() => client.rpc('post_installment_interest', { p_plan_id: USER, p_items: [] })).toThrow(
      /no está permitida/,
    );
    expect(() => readAsOwner(null as never, 'x,user_id.not.is.null')).toThrow();
  });

  it('todas las consultas que usan los correos quedan limitadas', async () => {
    const loan = {
      id: 'l1',
      person_name: 'Persona',
      person_email: null,
      balance: 10,
      original_amount: 10,
      linked_amount: null,
      currency: 'USD',
      delivery_method: 'cash',
      delivery_date: '2026-12-01',
      transaction_id: 't1',
      funded_by_debt_id: null,
      status: 'active',
    };
    const charge = {
      id: 't1',
      card_id: 'k1',
      amount: 10,
      transaction_date: '2026-12-01',
      created_at: '2026-12-01',
      kind: 'cc_charge',
    };
    const { client, urls } = spy({ family_loans: [loan], transactions: [charge] });
    await loadStatementLoans(client, USER);
    await loadCommitments(client, '2026-12-24');
    // El panel arma más cosas con las filas; aquí basta con las consultas que hace.
    await loadPanelData(client, USER, 'USD', { from: '2026-12-01', to: '2026-12-31' }).catch(
      () => null,
    );
    expect(urls.length).toBeGreaterThan(20);
    expect(urls.filter((url) => !limited(url)).map((url) => url.pathname)).toEqual([]);
  });
});
