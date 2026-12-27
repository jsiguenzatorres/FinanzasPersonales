'use server';

import { redirect } from 'next/navigation';
import { getURLFromRedirectError } from 'next/dist/client/components/redirect';
import { isRedirectError } from 'next/dist/client/components/redirect-error';
import {
  buildParseRecordPrompt,
  parsedRecordSchema,
  RECORD_KINDS,
} from '@flowfinance/finn/prompts/parse-record';
import { createExpenseAction } from '@/lib/expenses/actions';
import { createDebtAction, createDebtPaymentAction } from '@/lib/debts/actions';
import { createIncomeAction } from '@/lib/income/actions';
import { createLoanPortfolioAction } from '@/lib/loan-portfolio/actions';
import { createRepeatAction } from '@/lib/repeats/actions';
import { createLoanPortfolioPaymentAction } from '@/lib/loan-portfolio/payments';
import { createFamilyLoanAction, createFamilyLoanPaymentAction } from '@/lib/loans/actions';
import { returnUse, takeQuota } from '@/lib/plans/usage';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { AI_NOT_CONFIGURED_MESSAGE, getFinnClient, isAiConfigured } from '../ai-client';
import { takeAiUse } from '../daily-limit';
import { aiPermissionError } from '../permission';
import { loadRecordData } from './data';
import type { Answers, RecordKind } from './flows';
import { answersFromParsed } from './match';
import { savedPath, saveOutcome } from './result';

const MAX_TEXT = 500;

export type SaveState = { error: string } | null;

export type UnderstandResult =
  { ok: true; kind: RecordKind; answers: Answers } | { ok: false; error: string };

const NOT_UNDERSTOOD =
  'No entendí qué quieres registrar. Dímelo de otra forma o toca uno de los botones.';

/** Una sola llamada a la IA: de la frase del usuario a los datos que ya dijo. No guarda nada. */
export async function understandRecordAction(text: string): Promise<UnderstandResult> {
  const sentence = String(text ?? '')
    .trim()
    .slice(0, MAX_TEXT);
  if (!sentence) return { ok: false, error: NOT_UNDERSTOOD };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Sesión expirada. Vuelve a iniciar sesión.' };
  if (!isAiConfigured()) return { ok: false, error: AI_NOT_CONFIGURED_MESSAGE };

  const aiOff = await aiPermissionError(supabase, user.id);
  if (aiOff) return { ok: false, error: aiOff };

  const limited = takeAiUse(user.id, 'record');
  if (limited) return { ok: false, error: limited };

  const { data: profile } = await supabase
    .from('users')
    .select('plan, plus_until, is_superadmin')
    .eq('id', user.id)
    .single();
  const data = await loadRecordData(supabase, user.id);

  const quota = await takeQuota(supabase, profile, 'message');
  if (!quota.ok) return { ok: false, error: quota.error };

  try {
    const prompt = buildParseRecordPrompt({
      text: sentence,
      today: data.today,
      category_names: data.categories.map((c) => c.name),
    });
    const parsed = parsedRecordSchema.safeParse(
      await getFinnClient().classifyJson<unknown>(prompt),
    );
    if (parsed.success && parsed.data.kind) {
      return { ok: true, ...answersFromParsed({ ...parsed.data, kind: parsed.data.kind }, data) };
    }
  } catch (err) {
    console.error('[MiCartera registrar] error:', err);
  }
  await returnUse(quota.useId);
  return { ok: false, error: NOT_UNDERSTOOD };
}

const SAVE: Record<RecordKind, (formData: FormData) => Promise<unknown>> = {
  expense: createExpenseAction,
  income: createIncomeAction,
  family_loan: createFamilyLoanAction,
  family_payment: createFamilyLoanPaymentAction,
  interest_loan: createLoanPortfolioAction,
  interest_payment: createLoanPortfolioPaymentAction,
  debt_payment: createDebtPaymentAction,
  new_debt: createDebtAction,
  repeat: createRepeatAction,
};

/**
 * Guarda con la misma acción de la pantalla (sus validaciones, cargos a tarjeta, cuotas y deshacer si algo falla).
 * Si falla devuelve el mensaje sin cambiar de página, para no perder lo contestado; si guarda, vuelve a MiCartera.
 */
export async function saveRecordAction(
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const kind = String(formData.get('record_kind')) as RecordKind;
  if (!RECORD_KINDS.includes(kind)) return { error: 'No sé registrar eso.' };

  let target: string | null = null;
  try {
    await SAVE[kind](formData);
  } catch (err) {
    if (!isRedirectError(err)) throw err;
    target = getURLFromRedirectError(err);
  }

  const outcome = saveOutcome(target);
  if (outcome.type === 'error') return { error: outcome.error };
  redirect(outcome.type === 'login' ? outcome.path : savedPath(kind, Date.now()));
}
