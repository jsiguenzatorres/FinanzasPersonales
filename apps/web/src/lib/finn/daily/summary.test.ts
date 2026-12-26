import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/lib/calendar/aggregate';
import { buildDailySummary, type SummaryInput, type SummaryLine } from './summary';

const base: SummaryInput = {
  today: '2026-12-26',
  currency: 'USD',
  spentYesterday: 12.5,
  spentMonth: 400,
  budget: { limit: 900, spent: 600 },
  events: [],
};

const event = (
  type: CalendarEvent['type'],
  date: string,
  title: string,
  amount: number | null = 25,
): CalendarEvent => ({
  type,
  date,
  title,
  amount,
  currency: 'USD',
  href: '/x',
});

const summaryText = (lines: SummaryLine[]) =>
  lines
    .map((line) => line.parts.map((p) => (typeof p === 'string' ? p : p.amount)).join(''))
    .join(' ');

const text = (input: Partial<SummaryInput>) =>
  summaryText(buildDailySummary({ ...base, ...input }));

describe('buildDailySummary', () => {
  it('dice lo de ayer y cuánto queda por día, contando hoy', () => {
    expect(text({})).toContain('Ayer gastaste $12.50.');
    // Del 26 al 31 son seis días.
    expect(text({})).toContain(
      'Te quedan $300.00 del presupuesto: unos $50.00 por día hasta el 31.',
    );
  });

  it('el último día no reparte', () => {
    expect(text({ today: '2026-12-31' })).toContain('$300.00 del presupuesto para hoy');
  });

  it('avisa si se pasó y, sin presupuesto, dice lo gastado en el mes', () => {
    expect(text({ budget: { limit: 500, spent: 620 } })).toContain(
      'Te pasaste del presupuesto del mes por $120.00.',
    );
    expect(text({ budget: null })).toContain('Este mes llevas $400.00 en gastos.');
  });

  it('invita a anotar si ayer no hubo gastos', () => {
    const [first] = buildDailySummary({ ...base, spentYesterday: 0 });
    expect(first!.href).toBe('/app/finn?modo=registrar');
  });

  it('separa pagos y cobros de los próximos siete días', () => {
    const summary = text({
      events: [
        event('card_payment', '2026-12-27', 'Pago de Banco Ejemplo', 80),
        event('family_loan', '2026-12-26', 'Persona Ejemplo te debe devolver', 40),
        event('debt', '2027-01-05', 'Pago lejano'),
        event('subscription', '2026-12-20', 'Ya pasó'),
        event('goal_deadline', '2026-12-28', 'Meta'),
      ],
    });
    expect(summary).toContain('Mañana: Pago de Banco Ejemplo — $80.00.');
    expect(summary).toContain('Hoy: Persona Ejemplo te debe devolver — $40.00.');
    expect(summary).not.toMatch(/lejano|Ya pasó|Meta|No tienes pagos/);
  });

  it('muestra tres pagos y cuenta el resto', () => {
    const events = [1, 2, 3, 4, 5].map((n) =>
      event('subscription', '2026-12-29', `Servicio ${n}`, null),
    );
    const summary = text({ events });
    expect(summary).toContain('El martes 29: se cobra Servicio 1.');
    expect(summary).toContain('Y 2 pagos más.');
    expect(summary).not.toContain('Servicio 4');
  });

  it('las cifras van aparte de la frase, para poder ocultarlas', () => {
    const [first] = buildDailySummary(base);
    expect(first!.parts).toEqual(['Ayer gastaste ', { amount: '$12.50' }, '.']);
  });
});
