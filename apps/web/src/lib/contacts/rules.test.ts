import { describe, expect, it } from 'vitest';
import {
  similarContacts,
  contactLabel,
  contactServes,
  emailChangeNotice,
  emailDiffers,
  matchesQuery,
  selectableContacts,
  sortContacts,
} from './rules';

const c = (id: string, full_name: string, extra: Record<string, unknown> = {}) => ({
  id,
  full_name,
  alias: null as string | null,
  email: null as string | null,
  phone: null as string | null,
  kind: 'debtor' as 'debtor' | 'creditor' | 'both',
  is_favorite: false,
  archived_at: null as string | null,
  ...extra,
});

describe('contactServes', () => {
  it('un deudor sirve para quien me debe, un acreedor para a quien le debo, y «ambos» para los dos', () => {
    expect(contactServes('debtor', 'debtor')).toBe(true);
    expect(contactServes('debtor', 'creditor')).toBe(false);
    expect(contactServes('creditor', 'creditor')).toBe(true);
    expect(contactServes('creditor', 'debtor')).toBe(false);
    expect(contactServes('both', 'debtor')).toBe(true);
    expect(contactServes('both', 'creditor')).toBe(true);
  });
});

describe('matchesQuery', () => {
  const ana = c('1', 'Ángela Pérez', {
    alias: 'Tía Ange',
    email: 'angela@ejemplo.com',
    phone: '7000-0000',
  });

  it('sin texto coincide todo', () => {
    expect(matchesQuery(ana, '')).toBe(true);
    expect(matchesQuery(ana, '   ')).toBe(true);
  });

  it('busca sin mayúsculas ni acentos en nombre, alias, correo y celular', () => {
    expect(matchesQuery(ana, 'angela')).toBe(true);
    expect(matchesQuery(ana, 'PEREZ')).toBe(true);
    expect(matchesQuery(ana, 'tia ange')).toBe(true);
    expect(matchesQuery(ana, '@ejemplo.com')).toBe(true);
    expect(matchesQuery(ana, '7000')).toBe(true);
    expect(matchesQuery(ana, 'carlos')).toBe(false);
  });
});

describe('sortContacts', () => {
  it('pone los favoritos primero y luego ordena por nombre sin acentos', () => {
    const lista = [
      c('1', 'Zoe'),
      c('2', 'Álvaro'),
      c('3', 'Beto', { is_favorite: true }),
      c('4', 'alma'),
    ];
    expect(sortContacts(lista).map((x) => x.id)).toEqual(['3', '4', '2', '1']);
  });

  it('no modifica la lista que recibe', () => {
    const lista = [c('1', 'Zoe'), c('2', 'Ana')];
    sortContacts(lista);
    expect(lista.map((x) => x.id)).toEqual(['1', '2']);
  });
});

describe('selectableContacts', () => {
  const lista = [
    c('1', 'Deudor', { kind: 'debtor' }),
    c('2', 'Acreedor', { kind: 'creditor' }),
    c('3', 'Ambos', { kind: 'both' }),
    c('4', 'Oculto', { kind: 'debtor', archived_at: '2026-12-01T00:00:00Z' }),
  ];

  it('ofrece solo los activos que sirven para el rol', () => {
    expect(selectableContacts(lista, 'debtor').map((x) => x.id)).toEqual(['3', '1']);
    expect(selectableContacts(lista, 'creditor').map((x) => x.id)).toEqual(['2', '3']);
  });

  it('conserva el que el registro ya tenía aunque se haya ocultado', () => {
    expect(selectableContacts(lista, 'debtor', '4').map((x) => x.id)).toEqual(['3', '1', '4']);
  });
});

describe('contactLabel', () => {
  it('agrega el alias entre paréntesis', () => {
    expect(contactLabel({ name: 'Persona Ejemplo', alias: null })).toBe('Persona Ejemplo');
    expect(contactLabel({ name: 'Persona Ejemplo', alias: 'Pepe' })).toBe('Persona Ejemplo (Pepe)');
  });
});

describe('emailDiffers', () => {
  it('compara sin mayúsculas ni espacios y trata null como vacío', () => {
    expect(emailDiffers('a@ejemplo.com', ' A@Ejemplo.com ')).toBe(false);
    expect(emailDiffers('a@ejemplo.com', 'b@ejemplo.com')).toBe(true);
    expect(emailDiffers('a@ejemplo.com', null)).toBe(true);
    expect(emailDiffers(null, '')).toBe(false);
    expect(emailDiffers(null, 'b@ejemplo.com')).toBe(true);
  });
});

describe('emailChangeNotice', () => {
  it('no avisa cuando el correo no cambia, aunque difiera en mayúsculas o espacios', () => {
    expect(emailChangeNotice('a@ejemplo.com', ' A@Ejemplo.com ')).toBeNull();
    expect(emailChangeNotice(null, null)).toBeNull();
    expect(emailChangeNotice('', null)).toBeNull();
  });

  it('avisa que el anterior dejará de ver el préstamo en el portal', () => {
    const aviso = emailChangeNotice('viejo@ejemplo.com', 'nuevo@ejemplo.com');
    expect(aviso).toContain('viejo@ejemplo.com');
    expect(aviso).toContain('nuevo@ejemplo.com');
    expect(aviso).toContain('dejará de ver');
  });

  it('avisa cuando el contacto no tiene correo y el préstamo sí', () => {
    const aviso = emailChangeNotice('viejo@ejemplo.com', null);
    expect(aviso).toContain('El contacto no tiene correo');
    expect(aviso).toContain('viejo@ejemplo.com');
    expect(aviso).toContain('recordatorios');
  });

  it('avisa cuando el préstamo no tenía correo y el contacto sí', () => {
    const aviso = emailChangeNotice(null, 'nuevo@ejemplo.com');
    expect(aviso).toContain('no tenía correo');
    expect(aviso).toContain('nuevo@ejemplo.com');
  });
});

describe('similarContacts', () => {
  const contacts = [
    { name: 'María López', alias: 'Mary', email: 'maria@ejemplo.com' },
    { name: 'Marta Ruiz', alias: null, email: null },
    { name: 'Banco Ejemplo', alias: null, email: null },
  ];
  const names = (name: string, email?: string) =>
    similarContacts(contacts, name, email).map((c) => c.name);

  it('reconoce el nombre completo, parte de él o el alias, sin acentos ni mayúsculas', () => {
    expect(names('maria lopez')).toEqual(['María López']);
    expect(names('Maria')).toEqual(['María López']);
    expect(names('María López Pérez')).toEqual(['María López']);
    expect(names('mary')).toEqual(['María López']);
  });

  it('no confunde palabras a medias ni a otra persona con el mismo nombre de pila', () => {
    expect(names('Mar')).toEqual([]);
    expect(names('María Gómez')).toEqual([]);
    expect(names('')).toEqual([]);
  });

  it('el mismo correo manda sobre el nombre', () => {
    expect(names('Marta', ' Maria@Ejemplo.com ')).toEqual(['María López']);
  });
});
