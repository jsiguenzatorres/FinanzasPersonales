import { describe, expect, it, vi } from 'vitest';
import { hasAccepted, recordAcceptance } from './acceptance';
import { LEGAL_VERSION, legalInfo } from './info';
import { parseBlocks, parseInline } from './markdown';
import { privacyPolicy } from './privacidad';
import { termsOfUse } from './terminos';

const ENV = {
  LEGAL_NAME: 'Persona Ejemplo',
  LEGAL_ADDRESS: 'Calle Ejemplo 1',
  LEGAL_EMAIL: 'contacto@ejemplo.com',
  LEGAL_PHONE: '0000-0000',
  LEGAL_DPO_NAME: 'Delegado Ejemplo',
  LEGAL_DPO_EMAIL: 'datos@ejemplo.com',
  LEGAL_PUBLISHED_ON: '1 de enero de 2027',
};

describe('legalInfo', () => {
  it('es null mientras falte un dato', () => {
    expect(legalInfo({})).toBeNull();
    expect(legalInfo({ ...ENV, LEGAL_PUBLISHED_ON: '  ' })).toBeNull();
    expect(legalInfo(ENV)).toMatchObject({ name: 'Persona Ejemplo', dpoEmail: 'datos@ejemplo.com' });
  });
});

describe('textos legales', () => {
  const info = legalInfo(ENV)!;

  it.each([
    ['privacidad', privacyPolicy(info), 12],
    ['términos', termsOfUse(info), 12],
  ])('%s: apartados completos, sin huecos y con tablas bien formadas', (_name, source, sections) => {
    const blocks = parseBlocks(source);
    expect(blocks.filter((block) => block.kind === 'heading')).toHaveLength(sections);
    expect(source).not.toMatch(/undefined|null|\[confirmar|\[nombre|\[correo/i);
    for (const block of blocks) {
      if (block.kind === 'table') expect(block.rows.every((row) => row.length === block.head.length)).toBe(true);
    }
  });
});

describe('cobro en los textos', () => {
  it('los términos dicen precio, plazo de devolución y que no se renueva; el NIT sale si está', () => {
    const terms = termsOfUse(legalInfo({ ...ENV, LEGAL_NIT: '0000-000000-000-0' })!);
    for (const text of ['$4.99', '$39.99', '8 días', '15 días', 'No se renueva solo', 'NIT 0000-000000-000-0']) {
      expect(terms).toContain(text);
    }
    expect(termsOfUse(legalInfo(ENV)!)).not.toContain('NIT');
  });

  it('la política nombra a Wompi solo si está configurado', () => {
    const info = legalInfo(ENV)!;
    expect(privacyPolicy(info)).not.toContain('wompi.sv');
    expect(privacyPolicy(info, { cards: true })).toContain('wompi.sv');
  });
});

describe('markdown', () => {
  it('separa listas, tablas y enlaces', () => {
    expect(parseBlocks('- uno\n- dos')).toEqual([{ kind: 'list', items: ['uno', 'dos'] }]);
    expect(parseBlocks('| A | B |\n|---|---|\n| 1 | 2 |')).toEqual([{ kind: 'table', head: ['A', 'B'], rows: [['1', '2']] }]);
    expect(parseInline('ver **esto** y [aquí](/portal).')).toEqual([
      { text: 'ver ' },
      { text: 'esto', bold: true },
      { text: ' y ' },
      { text: 'aquí', href: '/portal' },
      { text: '.' },
    ]);
  });
});

function fakeClient(result: { data?: unknown; insertError?: { code: string } | null; selectError?: unknown }) {
  const upsert = vi.fn(async () => ({ error: null }));
  const insert = vi.fn(async () => ({ error: result.insertError ?? null }));
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: result.data ?? null, error: result.selectError ?? null }),
  };
  const client = { from: (table: string) => (table === 'user_settings' ? { upsert } : { ...query, insert }) };
  return { client: client as never, insert, upsert };
}

describe('aceptación', () => {
  it('distingue aceptado, sin aceptar y no se pudo consultar', async () => {
    expect(await hasAccepted(fakeClient({ data: { id: '1' } }).client, 'u')).toBe(true);
    expect(await hasAccepted(fakeClient({}).client, 'u')).toBe(false);
    expect(await hasAccepted(fakeClient({ selectError: { message: 'x' } }).client, 'u')).toBeNull();
  });

  it('guarda la versión y apaga la IA si no se autorizó', async () => {
    const { client, insert, upsert } = fakeClient({});
    expect(await recordAcceptance(client, 'u', false)).toBe(true);
    expect(insert).toHaveBeenCalledWith({ user_id: 'u', version: LEGAL_VERSION, ai_consent: false });
    expect(upsert).toHaveBeenCalledWith({ user_id: 'u', ai_enabled: false }, { onConflict: 'user_id' });
  });

  it('si ya estaba aceptada no toca la elección sobre la IA; otro error es fallo', async () => {
    const repeated = fakeClient({ insertError: { code: '23505' } });
    expect(await recordAcceptance(repeated.client, 'u', true)).toBe(true);
    expect(repeated.upsert).not.toHaveBeenCalled();
    expect(await recordAcceptance(fakeClient({ insertError: { code: '23503' } }).client, 'u', true)).toBe(false);
  });
});
