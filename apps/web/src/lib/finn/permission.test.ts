import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_OFF_MESSAGE, aiPermissionError } from './permission';

const db = (result: { data: { ai_enabled: boolean } | null; error: unknown }) =>
  ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => result }) }) }) }) as never;

describe('aiPermissionError', () => {
  it('deja pasar si está encendida o si aún no hay fila de ajustes', async () => {
    expect(await aiPermissionError(db({ data: { ai_enabled: true }, error: null }), 'u')).toBeNull();
    expect(await aiPermissionError(db({ data: null, error: null }), 'u')).toBeNull();
  });

  it('no envía nada si está apagada o si no se pudo saber', async () => {
    expect(await aiPermissionError(db({ data: { ai_enabled: false }, error: null }), 'u')).toBe(AI_OFF_MESSAGE);
    expect(await aiPermissionError(db({ data: null, error: { message: 'x' } }), 'u')).not.toBeNull();
  });
});

it('todo archivo que le pide algo a un proveedor de IA comprueba antes el permiso', () => {
  const root = join(__dirname, '..', '..');
  const calls = /(getFinnClient|createFinnClient|createFinnTtsClient)\(/;
  const users = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !f.endsWith('ai-client.ts'))
    .map((f) => ({ f, code: readFileSync(join(root, f), 'utf8') }))
    .filter(({ code }) => calls.test(code));
  expect(users.length).toBeGreaterThanOrEqual(8);
  for (const { f, code } of users) {
    const check = code.indexOf('await aiPermissionError(');
    expect(check, f).toBeGreaterThan(-1);
    expect(check, f).toBeLessThan(code.search(calls));
  }
});
