import {
  aggregate,
  daysBetween,
  factsInRange,
  groupFacts,
  measureValue,
  percentChange,
  type DateRange,
  type Fact,
  type FactDimension,
  type PeriodSelection,
} from '@flowfinance/shared/utils';
import type { PanelLabels } from './facts';

export type InsightTone = 'good' | 'warning' | 'neutral';

export interface Insight {
  id: string;
  tone: InsightTone;
  text: string;
  /** Filtro que se aplica al tocar la viñeta, para ver de dónde sale el dato. */
  filter?: { dimension: FactDimension; value: string };
}

export interface InsightInput {
  /** Movimientos ya filtrados (sin recortar por fecha). */
  facts: readonly Fact[];
  period: PeriodSelection;
  comparison: { current: DateRange; previous: DateRange; partial: boolean };
  today: string;
  labels: PanelLabels;
  money: (amount: number) => string;
}

/** Cambios menores a esto (en dinero y en porcentaje) no son noticia. */
const MIN_CHANGE_PCT = 10;
const MIN_CHANGE_AMOUNT = 5;
/** Más de tres empujan los gráficos fuera de la primera pantalla del celular. */
const MAX_INSIGHTS = 3;
/** Con menos del 25 % del período transcurrido, proyectar el cierre sería adivinar. */
const MIN_ELAPSED_FOR_PROJECTION = 0.25;

const pct = (value: number) => `${Math.round(Math.abs(value))} %`;

/** Lo más útil que se puede decir de lo que se está viendo, de lo más a lo menos importante. */
export function buildInsights(input: InsightInput): Insight[] {
  const { facts, period, comparison, labels, money } = input;
  const inPeriod = factsInRange(facts, period);
  const current = factsInRange(facts, comparison.current);
  const previous = factsInRange(facts, comparison.previous);
  const total = aggregate(inPeriod);
  const spent = measureValue(total, 'expense');
  const earned = measureValue(total, 'income');
  const insights: Insight[] = [];

  if (earned > 0 && spent > 0) {
    const share = (spent / earned) * 100;
    if (spent > earned) {
      insights.push({
        id: 'balance',
        tone: 'warning',
        text: `Gastaste ${money(spent - earned)} más de lo que ingresó.`,
      });
    } else {
      insights.push({
        id: 'balance',
        tone: share <= 80 ? 'good' : 'neutral',
        text: `De cada 100 que ingresaron, gastaste ${Math.round(share)}. Te quedan ${money(earned - spent)}.`,
      });
    }
  }

  const change = biggestChange(current, previous, comparison.partial);
  if (change) {
    const name = labels.category[change.key] ?? change.key;
    const up = change.difference > 0;
    const than = comparison.partial
      ? 'que a esta altura del período anterior'
      : 'que en el período anterior';
    insights.push({
      id: 'change',
      tone: up ? 'warning' : 'good',
      text:
        change.percent === null
          ? `${name}: ${money(change.difference)} que no tenías en el período anterior.`
          : `${name}: ${money(Math.abs(change.difference))} ${up ? 'más' : 'menos'} ${than} (${up ? '+' : '−'}${pct(change.percent)}).`,
      filter: { dimension: 'category', value: change.key },
    });
  }

  const projection = projectedSpend(input, measureValue(aggregate(current), 'expense'));
  if (projection !== null) {
    const before = measureValue(aggregate(factsInRange(facts, fullPrevious(input))), 'expense');
    insights.push({
      id: 'projection',
      tone: before > 0 && projection > before * 1.1 ? 'warning' : 'neutral',
      text:
        `A este ritmo cerrarías con unos ${money(projection)} en gastos` +
        (before > 0 ? `; el período anterior fueron ${money(before)}.` : '.'),
    });
  }

  const top = groupFacts(inPeriod, 'category', 'expense');
  if (top.length > 1 && spent > 0) {
    const first = top[0]!;
    const amount = measureValue(first.total, 'expense');
    insights.push({
      id: 'top',
      tone: 'neutral',
      text: `${labels.category[first.key] ?? first.key} es tu mayor gasto: ${money(amount)}, el ${pct((amount / spent) * 100)} del total.`,
      filter: { dimension: 'category', value: first.key },
    });
  }

  const largest = inPeriod
    .filter((f) => f.flow === 'expense')
    .reduce<Fact | null>((max, f) => (max === null || f.amount > max.amount ? f : max), null);
  if (largest && spent > 0 && largest.amount >= spent * 0.2 && total.expenseCount > 2) {
    insights.push({
      id: 'largest',
      tone: 'neutral',
      text: `Un solo gasto pesa el ${pct((largest.amount / spent) * 100)}: ${largest.label}, ${money(largest.amount)}.`,
    });
  }

  return insights.slice(0, MAX_INSIGHTS);
}

/** La categoría de gasto que más cambió en dinero, si el cambio es digno de mención. */
function biggestChange(current: readonly Fact[], previous: readonly Fact[], partial: boolean) {
  if (measureValue(aggregate(previous), 'expense') <= 0) return null;
  const totals = (facts: readonly Fact[]) =>
    new Map(
      groupFacts(facts, 'category', 'expense').map((g) => [
        g.key,
        measureValue(g.total, 'expense'),
      ]),
    );
  const now = totals(current);
  const before = totals(previous);
  let best: { key: string; difference: number; percent: number | null } | null = null;
  for (const key of new Set([...now.keys(), ...before.keys()])) {
    const difference = Math.round(((now.get(key) ?? 0) - (before.get(key) ?? 0)) * 100) / 100;
    const percent = percentChange(now.get(key) ?? 0, before.get(key) ?? 0);
    if (Math.abs(difference) < MIN_CHANGE_AMOUNT) continue;
    if (percent !== null && Math.abs(percent) < MIN_CHANGE_PCT) continue;
    // Una categoría que desaparece solo es noticia si el período terminó: a medias, quizá aún no toca pagarla.
    if (partial && !now.has(key)) continue;
    if (!best || Math.abs(difference) > Math.abs(best.difference)) {
      best = { key, difference, percent };
    }
  }
  return best;
}

function fullPrevious({ period, comparison }: InsightInput): DateRange {
  const { from } = comparison.previous;
  // El período anterior completo termina justo antes de que empiece este.
  const to = new Date(Date.parse(`${period.from}T00:00:00Z`) - 86_400_000);
  return { from, to: to.toISOString().slice(0, 10) };
}

/** Gasto al cierre si se mantiene el ritmo diario; null si el período terminó o apenas empieza. */
function projectedSpend({ period, comparison, today }: InsightInput, spent: number): number | null {
  if (!comparison.partial || spent <= 0) return null;
  const elapsed = daysBetween(period.from, today) + 1;
  const length = daysBetween(period.from, period.to) + 1;
  if (length < 7 || elapsed / length < MIN_ELAPSED_FOR_PROJECTION) return null;
  return (spent / elapsed) * length;
}
