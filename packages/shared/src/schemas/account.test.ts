import { describe, it, expect } from 'vitest';
import { accountCreateSchema, accountUpdateSchema, ACCOUNT_CODE_MAX_LENGTH } from './account';

const base = { name: 'Ahorro personal', type: 'savings' as const };
const crear = { ...base, currency: 'USD', initial_balance: 0 };

describe('código de la cuenta', () => {
  it('es opcional: ausente, vacío o solo espacios significa sin código', () => {
    expect(accountUpdateSchema.parse(base).account_code).toBeUndefined();
    expect(accountUpdateSchema.parse({ ...base, account_code: '' }).account_code).toBeUndefined();
    expect(accountUpdateSchema.parse({ ...base, account_code: '   ' }).account_code).toBeUndefined();
  });

  it('acepta el formato habitual con guiones y recorta los espacios de los bordes', () => {
    expect(accountUpdateSchema.parse({ ...base, account_code: ' 000-000-000000-0 ' }).account_code).toBe('000-000-000000-0');
    expect(accountCreateSchema.parse({ ...crear, account_code: '0000000000' }).account_code).toBe('0000000000');
  });

  it('acepta códigos alfanuméricos y con espacios (por ejemplo, un IBAN)', () => {
    expect(accountUpdateSchema.parse({ ...base, account_code: 'ES91 2100 0418 4502 0005 1332' }).account_code).toBe(
      'ES91 2100 0418 4502 0005 1332',
    );
  });

  it('rechaza caracteres raros para no guardar texto arbitrario', () => {
    for (const malo of ['<script>', '123; drop table', '12/34', '-123', '12\n34']) {
      const resultado = accountUpdateSchema.safeParse({ ...base, account_code: malo });
      expect(resultado.success, malo).toBe(false);
    }
  });

  it('rechaza códigos más largos que el máximo', () => {
    const resultado = accountCreateSchema.safeParse({ ...crear, account_code: '1'.repeat(ACCOUNT_CODE_MAX_LENGTH + 1) });
    expect(resultado.success).toBe(false);
    expect(accountCreateSchema.safeParse({ ...crear, account_code: '1'.repeat(ACCOUNT_CODE_MAX_LENGTH) }).success).toBe(true);
  });
});
