import { describe, expect, it } from 'vitest';
import { balanceChange, directionOf } from './balance';
import { decodeText, detectDateOrder, parseAmount, parseCsv, parseDate } from './csv';
import {
  detectLayout,
  findDuplicates,
  looksLikeTransfer,
  merchantKey,
  readMovements,
} from './movements';

const TODAY = '2026-12-24';

function read(csv: string, target: 'account' | 'card' = 'account') {
  const rows = parseCsv(csv);
  const layout = detectLayout(rows, target);
  return layout ? readMovements(rows, layout, TODAY) : null;
}

describe('parseCsv', () => {
  it('separa por coma, punto y coma o tabulación', () => {
    for (const d of [',', ';', '\t']) {
      expect(parseCsv(`a${d}b\n1${d}2\n`)).toEqual([
        ['a', 'b'],
        ['1', '2'],
      ]);
    }
  });

  it('respeta comillas, saltos de línea dentro de ellas y montos con coma', () => {
    expect(parseCsv('a,b\r\n"Café ""Uno"", centro","1,234.50"\r\n"x\ny",2')).toEqual([
      ['a', 'b'],
      ['Café "Uno", centro', '1,234.50'],
      ['x\ny', '2'],
    ]);
  });

  it('no confunde la coma decimal con el separador y acepta «sep=»', () => {
    expect(parseCsv('fecha;monto\n01/12/2026;10,50\n02/12/2026;11,50')[1]).toEqual([
      '01/12/2026',
      '10,50',
    ]);
    expect(parseCsv('sep=;\na;b')).toEqual([['a', 'b']]);
  });
});

describe('decodeText', () => {
  it('lee UTF-8 y la codificación de Windows', () => {
    expect(decodeText(new TextEncoder().encode('Descripción'))).toBe('Descripción');
    expect(decodeText(Uint8Array.from([0x43, 0x61, 0x66, 0xe9]))).toBe('Café');
  });
});

describe('parseAmount', () => {
  it.each([
    ['$1,234.56', 1234.56],
    ['1.234,56', 1234.56],
    ['1,234', 1234],
    ['10,5', 10.5],
    ['1,234,567', 1234567],
    ['(45.00)', -45],
    ['45.00-', -45],
    ['-$ 3.10', -3.1],
    ['US$ 7', 7],
    ['.50', 0.5],
    ['', null],
    ['N/A', null],
    ['24/12/2026', null],
  ])('%s', (text, value) => expect(parseAmount(text)).toBe(value));
});

describe('parseDate', () => {
  it.each([
    ['24/12/2026', 'dmy', '2026-12-24'],
    ['12/24/2026', 'mdy', '2026-12-24'],
    ['5-1-26', 'dmy', '2026-01-05'],
    ['2026-12-24T10:00:00', 'mdy', '2026-12-24'],
    ['20261224', 'dmy', '2026-12-24'],
    ['24-dic-2026', 'dmy', '2026-12-24'],
    ['24 Dec 2026', 'dmy', '2026-12-24'],
    ['31/02/2026', 'dmy', null],
    ['Total', 'dmy', null],
    ['1234', 'dmy', null],
  ] as const)('%s (%s)', (text, order, iso) => expect(parseDate(text, order)).toBe(iso));

  it('deduce el orden con las fechas que solo se leen de una forma', () => {
    expect(detectDateOrder(['01/02/2026', '12/24/2026'])).toBe('mdy');
    expect(detectDateOrder(['01/02/2026', '24/12/2026'])).toBe('dmy');
    expect(detectDateOrder(['01/02/2026'])).toBe('dmy');
  });
});

describe('leer un estado de cuenta', () => {
  it('cargos y abonos aparte, con encabezado del banco y saldo', () => {
    const result = read(
      [
        'Banco Ejemplo;;;;',
        'Cuenta;****0000;;;',
        'Fecha;Referencia;Descripción;Débito;Crédito;Saldo',
        '01/12/2026;001;SUPER EJEMPLO;25,50;;100,00',
        '15/12/2026;002;PLANILLA EJEMPLO;;800,00;900,00',
        ';;Total;25,50;800,00;',
      ].join('\n'),
    );
    expect(result).toEqual({
      skipped: 1,
      movements: [
        {
          index: 3,
          date: '2026-12-01',
          description: 'SUPER EJEMPLO',
          amount: 25.5,
          direction: 'out',
        },
        {
          index: 4,
          date: '2026-12-15',
          description: 'PLANILLA EJEMPLO',
          amount: 800,
          direction: 'in',
        },
      ],
    });
  });

  it('una sola columna con signo en una cuenta', () => {
    const result = read('Date,Description,Amount\n12/24/2026,Shop,-10.00\n12/20/2026,Pay,50.00');
    expect(result!.movements.map((m) => [m.date, m.direction])).toEqual([
      ['2026-12-24', 'out'],
      ['2026-12-20', 'in'],
    ]);
  });

  it('en una tarjeta las compras son lo que más hay, sea cual sea el signo', () => {
    const rows = ['24/12/2026,Tienda,10', '23/12/2026,Tienda,5', '22/12/2026,Pago recibido,-15'];
    const flip = rows.map((row) => row.replace(/,(-?)(\d+)$/, (_, s, n) => `,${s ? '' : '-'}${n}`));
    for (const body of [rows, flip]) {
      const result = read(`Fecha,Comercio,Monto\n${body.join('\n')}`, 'card');
      expect(result!.movements.map((m) => m.direction)).toEqual(['out', 'out', 'in']);
    }
  });

  it('sin títulos deduce las columnas por su contenido', () => {
    const result = read('01/12/2026,Tienda Uno,10.00\n02/12/2026,Tienda Dos,20.00');
    expect(result!.movements.map((m) => m.description)).toEqual(['Tienda Uno', 'Tienda Dos']);
  });

  it('omite fechas futuras y rechaza lo que no es una lista de movimientos', () => {
    expect(read('Fecha,Detalle,Monto\n25/12/2026,Futuro,1\n24/12/2026,Hoy,1')).toMatchObject({
      skipped: 1,
      movements: [{ description: 'Hoy' }],
    });
    expect(read('hola\nmundo')).toBeNull();
    expect(read('')).toBeNull();
  });
});

describe('repetidos', () => {
  const row = (index: number, amount: number, direction: 'out' | 'in' = 'out') => ({
    index,
    date: '2026-12-01',
    description: 'x',
    amount,
    direction,
  });

  it('marca tantos como haya registrados, no más', () => {
    const existing = [{ date: '2026-12-01', amount: 10, direction: 'out' as const }];
    expect([...findDuplicates([row(1, 10), row(2, 10), row(3, 10, 'in')], existing)]).toEqual([1]);
  });
});

describe('textos del banco', () => {
  it('agrupa el mismo comercio con distinta referencia', () => {
    expect(merchantKey('SUPER EJEMPLO #00123')).toBe(merchantKey('Super Ejemplo 98765'));
    expect(merchantKey('123456')).toBe('123456');
  });

  it('reconoce traslados y pagos de tarjeta, no una compra con tarjeta', () => {
    expect(looksLikeTransfer('TRANSFERENCIA A TERCEROS')).toBe(true);
    expect(looksLikeTransfer('PAGO TARJETA 0000')).toBe(true);
    expect(looksLikeTransfer('COMPRA TARJETA SUPER')).toBe(false);
  });
});

describe('saldos', () => {
  it('suma por cuenta y por tarjeta con los signos de la base', () => {
    const { accounts, cards } = balanceChange([
      { account_id: 'a', card_id: null, kind: 'expense', amount: 0.1 },
      { account_id: 'a', card_id: 'debito', kind: 'expense', amount: 0.2 },
      { account_id: 'a', card_id: null, kind: 'income', amount: 1 },
      { account_id: null, card_id: 'c', kind: 'cc_charge', amount: 5 },
    ]);
    expect([...accounts]).toEqual([['a', 0.7]]);
    expect([...cards]).toEqual([['c', 5]]);
  });

  it('un pago a la tarjeta sale de la cuenta y baja la deuda', () => {
    expect(directionOf('cc_payment', 'account')).toBe('out');
    expect(directionOf('cc_payment', 'card')).toBe('in');
  });
});
