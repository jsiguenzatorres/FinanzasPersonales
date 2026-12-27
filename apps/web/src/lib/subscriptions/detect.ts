'use server';

import { buildDetectSubscriptionPrompt, subscriptionDetectionSchema } from '@flowfinance/finn/prompts';
import { AI_NOT_CONFIGURED_MESSAGE, getFinnClient, isAiConfigured } from '@/lib/finn/ai-client';
import { readAllPages } from '@/lib/read-all-pages';
import { takeAiUse } from '@/lib/finn/daily-limit';
import { returnUse, takeAssist } from '@/lib/plans/usage';
import { aiPermissionError } from '@/lib/finn/permission';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { advanceByFrequency } from '@flowfinance/shared/utils';
import type { RecurrenceFreq } from '@flowfinance/shared/schemas';

const MAX_CANDIDATES = 20;

export type AnalyzeSubscriptionsResult =
  { ok: true; suggestions: SubscriptionSuggestion[] } | { ok: false; error: string };

export interface SubscriptionSuggestion {
  merchant_name: string;
  service_name: string;
  frequency: RecurrenceFreq;
  amount: number;
  currency: string;
  next_charge_date: string;
  confidence: number;
  card_id: string | null;
  account_id: string | null;
}

interface TransactionForDetection {
  merchant_name: string | null;
  amount: number;
  currency: string;
  transaction_date: string;
  card_id: string | null;
  account_id: string | null;
}

interface CandidateGroup {
  merchant_name: string;
  amounts: number[];
  dates: string[];
  currency: string;
  avgIntervalDays: number;
  card_id: string | null;
  account_id: string | null;
}

const AMOUNT_TOLERANCE_PCT = 0.1;

/**
 * Filtro determinístico (§2.1 de docs/modules/mod-06-suscripciones.md) —
 * agrupa transacciones de gasto por comercio, se queda con grupos de 2+
 * cargos con monto consistente e intervalo razonablemente regular.
 */
function findCandidateGroups(
  transactions: TransactionForDetection[],
): CandidateGroup[] {
  const byMerchant = new Map<string, typeof transactions>();

  for (const tx of transactions) {
    if (!tx.merchant_name) continue;
    const key = tx.merchant_name.trim().toLowerCase();
    if (!key) continue;
    (byMerchant.get(key) ?? byMerchant.set(key, []).get(key)!).push(tx);
  }

  const groups: CandidateGroup[] = [];

  for (const [, txs] of byMerchant) {
    if (txs.length < 2) continue;

    const sorted = [...txs].sort((a, b) => a.transaction_date.localeCompare(b.transaction_date));
    const amounts = sorted.map((t) => t.amount);
    const avgAmount = amounts.reduce((a, b) => a + b, 0) / amounts.length;
    const isConsistent = amounts.every((a) => Math.abs(a - avgAmount) / avgAmount <= AMOUNT_TOLERANCE_PCT);
    if (!isConsistent) continue;

    const intervals: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      const prev = new Date(sorted[i - 1]!.transaction_date).getTime();
      const curr = new Date(sorted[i]!.transaction_date).getTime();
      intervals.push((curr - prev) / (1000 * 60 * 60 * 24));
    }
    const avgIntervalDays = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    // Descarta intervalos absurdos (mismo día repetido, o más de un año) —
    // no es un patrón de suscripción reconocible.
    if (avgIntervalDays < 3 || avgIntervalDays > 400) continue;

    groups.push({
      merchant_name: sorted[0]!.merchant_name!,
      amounts,
      dates: sorted.map((t) => t.transaction_date),
      currency: sorted[0]!.currency,
      avgIntervalDays,
      card_id: sorted[sorted.length - 1]!.card_id,
      account_id: sorted[sorted.length - 1]!.account_id,
    });
  }

  return groups;
}

/**
 * Analiza los gastos de los últimos 4 meses y devuelve sugerencias de
 * suscripciones a confirmar — nada se guarda todavía (§2.3 del módulo).
 * No persiste resultados: si el usuario recarga la página sin confirmar,
 * simplemente vuelve a analizar.
 */
export async function analyzeSubscriptionsAction(): Promise<AnalyzeSubscriptionsResult> {
  if (!isAiConfigured()) return { ok: false, error: AI_NOT_CONFIGURED_MESSAGE };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Sesión expirada. Vuelve a iniciar sesión.' };

  const fourMonthsAgo = new Date();
  fourMonthsAgo.setMonth(fourMonthsAgo.getMonth() - 4);

  const [transactions, { data: existingSubs }] = await Promise.all([
    readAllPages<TransactionForDetection>((from, to) =>
    supabase
      .from('transactions')
      .select('merchant_name, amount, currency, transaction_date, card_id, account_id')
      .eq('user_id', user.id)
      .in('kind', ['expense', 'cc_charge'])
      // Lo que ya es un movimiento fijo no se sugiere además como suscripción: saldría dos veces en el calendario.
      .is('recurring_id', null)
      .is('deleted_at', null)
      .gte('transaction_date', fourMonthsAgo.toISOString().slice(0, 10))
      .order('id')
      .range(from, to),
    ).catch(() => null),
    supabase.from('subscriptions').select('service_name'),
  ]);

  if (!transactions) return { ok: false, error: 'No se pudieron leer tus gastos. Intenta de nuevo.' };
  if (transactions.length === 0) return { ok: true, suggestions: [] };

  const existingNames = new Set((existingSubs ?? []).map((s) => s.service_name.toLowerCase()));
  const candidates = findCandidateGroups(transactions).filter(
    (g) => !existingNames.has(g.merchant_name.toLowerCase()),
  );

  if (candidates.length === 0) return { ok: true, suggestions: [] };

  const aiOff = await aiPermissionError(supabase, user.id);
  if (aiOff) return { ok: false, error: aiOff };

  const limited = takeAiUse(user.id, 'subscriptions');
  if (limited) return { ok: false, error: limited };

  // Un análisis es una ayuda, aunque revise varios comercios.
  const quota = await takeAssist(supabase, user.id);
  if (!quota.ok) return { ok: false, error: quota.error };

  const client = getFinnClient();
  let failed = 0;

  const results = await Promise.all(
    // Una consulta al modelo por comercio: se revisan los que más se repiten.
    candidates
      .sort((a, b) => b.dates.length - a.dates.length)
      .slice(0, MAX_CANDIDATES)
      .map(async (group) => {
      try {
        const prompt = buildDetectSubscriptionPrompt({
          merchant_name: group.merchant_name,
          amounts: group.amounts,
          dates: group.dates,
          currency: group.currency,
          avg_interval_days: group.avgIntervalDays,
        });
        const raw = await client.classifyJson<unknown>(prompt);
        const parsed = subscriptionDetectionSchema.safeParse(raw);
        if (!parsed.success || !parsed.data.is_subscription) return null;

        const lastDate = group.dates[group.dates.length - 1]!;
        const avgAmount = group.amounts.reduce((a, b) => a + b, 0) / group.amounts.length;

        const suggestion: SubscriptionSuggestion = {
          merchant_name: group.merchant_name,
          service_name: parsed.data.service_name,
          frequency: parsed.data.frequency,
          amount: Math.round(avgAmount * 100) / 100,
          currency: group.currency,
          next_charge_date: advanceByFrequency(lastDate, parsed.data.frequency),
          confidence: parsed.data.confidence,
          card_id: group.card_id,
          account_id: group.account_id,
        };
        return suggestion;
      } catch {
        failed += 1;
        return null;
      }
    }),
  );

  if (failed === results.length) {
    await returnUse(quota.useId);
    return { ok: false, error: 'MiCartera no respondió. Intenta de nuevo.' };
  }

  return {
    ok: true,
    suggestions: results.filter((r): r is SubscriptionSuggestion => r !== null),
  };
}
