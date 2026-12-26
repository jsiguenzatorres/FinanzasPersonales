'use server';

import { classifyIncomeInputSchema, incomeTypeSchema } from '@flowfinance/shared/schemas';
import {
  buildClassifyIncomePrompt,
  resolveUserIncomeType,
  userIncomeClassificationSchema,
  type UserIncomeType,
} from '@flowfinance/finn/prompts/classify-income';
import { AI_NOT_CONFIGURED_MESSAGE, getFinnClient, isAiConfigured } from '@/lib/finn/ai-client';
import { takeAiUse } from '@/lib/finn/daily-limit';
import { aiPermissionError } from '@/lib/finn/permission';
import { returnUse, takeAssist } from '@/lib/plans/usage';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** El tipo del catálogo del usuario que MiCartera sugiere para un ingreso. */
export interface IncomeTypeSuggestion {
  income_type_id: string;
  label: string;
  /** Valor interno en que se apoya el tipo (para mostrar lo que depende de él, como la nómina). */
  behavior: string;
  confidence: number;
  reasoning: string;
}

export type ClassifyIncomeResult =
  { ok: true; suggestion: IncomeTypeSuggestion } | { ok: false; error: string };

/**
 * MiCartera sugiere el tipo de un ingreso a partir de la fuente y las notas. Elige SOLO entre los tipos que el usuario
 * tiene disponibles (los suyos y los predefinidos, sin los ocultos) y responde con uno de ellos; si el modelo
 * nombra algo que no está en la lista, no se sugiere nada en vez de inventar un tipo. No guarda nada: el usuario
 * ve la sugerencia, la acepta o elige otro, y el tipo se valida otra vez al guardar el ingreso.
 */
export async function classifyIncomeType(input: {
  source_name: string;
  notes?: string;
  amount: number;
  currency: string;
}): Promise<ClassifyIncomeResult> {
  if (!isAiConfigured()) return { ok: false, error: AI_NOT_CONFIGURED_MESSAGE };

  const parsed = classifyIncomeInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Inicia sesión para pedirle una sugerencia a MiCartera.' };

  const types: UserIncomeType[] = [];
  for (const option of await fetchCatalogOptions(supabase, 'income_type')) {
    const behavior = incomeTypeSchema.safeParse(option.behavior);
    if (behavior.success)
      types.push({ id: option.id, label: option.label, behavior: behavior.data });
  }
  if (types.length === 0) return { ok: false, error: 'No tienes tipos de ingreso disponibles.' };

  const aiOff = await aiPermissionError(supabase, user.id);
  if (aiOff) return { ok: false, error: aiOff };

  const limited = takeAiUse(user.id, 'incomeType');
  if (limited) return { ok: false, error: limited };

  const quota = await takeAssist(supabase, user.id);
  if (!quota.ok) return { ok: false, error: quota.error };

  const prompt = buildClassifyIncomePrompt({ ...parsed.data, user_types: types });

  try {
    const answer = userIncomeClassificationSchema.safeParse(
      await getFinnClient().classifyJson<unknown>(prompt),
    );
    const match = answer.success ? resolveUserIncomeType(answer.data.type_name, types) : null;
    if (!answer.success || !match) {
      return { ok: false, error: 'MiCartera no pudo decidir un tipo de tu lista. Elígelo tú.' };
    }
    return {
      ok: true,
      suggestion: {
        income_type_id: match.id,
        label: match.label,
        behavior: match.behavior,
        confidence: answer.data.confidence,
        reasoning: answer.data.reasoning,
      },
    };
  } catch {
    await returnUse(quota.useId);
    return { ok: false, error: 'MiCartera no respondió. Intenta de nuevo o elige el tipo tú.' };
  }
}
