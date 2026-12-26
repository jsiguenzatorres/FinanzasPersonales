import { afterEach, describe, expect, it, vi } from 'vitest';
import { providersFor } from './access';

const state = vi.hoisted(() => ({ open: false }));
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => {
    const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: { enabled: state.open } }) };
    return { from: () => query };
  },
}));

function configure(nit: string) {
  for (const [name, value] of Object.entries({
    TRANSFER_BANK: 'Banco Ejemplo',
    TRANSFER_ACCOUNT: '000',
    TRANSFER_HOLDER: 'Persona Ejemplo',
    LEGAL_NAME: 'Persona Ejemplo',
    LEGAL_ADDRESS: 'Calle Ejemplo 1',
    LEGAL_EMAIL: 'contacto@ejemplo.com',
    LEGAL_PHONE: '0000-0000',
    LEGAL_DPO_NAME: 'Delegado Ejemplo',
    LEGAL_DPO_EMAIL: 'datos@ejemplo.com',
    LEGAL_PUBLISHED_ON: '1 de enero de 2027',
    LEGAL_NIT: nit,
  })) {
    vi.stubEnv(name, value);
  }
}

describe('quién puede pagar', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    state.open = false;
  });

  it('sin nada configurado, nadie', async () => {
    expect(await providersFor(true)).toEqual([]);
  });

  it('con el cobro cerrado solo un administrador', async () => {
    configure('0000-000000-000-0');
    expect(await providersFor(true)).toEqual(['transfer']);
    expect(await providersFor(false)).toEqual([]);
  });

  it('abierto, todos; pero no sin NIT publicado', async () => {
    state.open = true;
    configure('0000-000000-000-0');
    expect(await providersFor(false)).toEqual(['transfer']);
    configure('');
    expect(await providersFor(false)).toEqual([]);
  });
});
