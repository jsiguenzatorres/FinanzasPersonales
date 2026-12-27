import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { unreconcilePatch } from './unreconcile';

const db = (row: unknown) => {
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => ({ data: row }),
  };
  return { from: () => chain } as unknown as SupabaseClient<Database>;
};
const saved = { status: 'reconciled', amount: '12.50', transaction_date: '2026-12-02', account_id: 'a1' };
const next = { amount: 12.5, transaction_date: '2026-12-02', account_id: 'a1' };

describe('corregir un movimiento conciliado', () => {
  it('sigue conciliado si no cambia lo que mueve la cuenta', async () => {
    expect(await unreconcilePatch(db(saved), 't', next)).toEqual({});
  });

  it.each([{ amount: 13 }, { transaction_date: '2026-12-03' }, { account_id: null }])(
    'deja de estarlo al cambiar %o',
    async (change) => {
      expect(await unreconcilePatch(db(saved), 't', { ...next, ...change })).toEqual({
        status: 'cleared',
        posted_at: null,
      });
    },
  );

  it('no toca uno que no estaba conciliado', async () => {
    expect(await unreconcilePatch(db({ ...saved, status: 'cleared' }), 't', { ...next, amount: 1 })).toEqual({});
  });
});
