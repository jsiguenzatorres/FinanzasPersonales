'use server';

import {
  buildClassifyExpensePrompt,
  expenseClassificationSchema,
} from '@flowfinance/finn/prompts/classify-expense';
import { AI_NOT_CONFIGURED_MESSAGE, getFinnClient, isAiConfigured } from '@/lib/finn/ai-client';
import { takeAiUse } from '@/lib/finn/daily-limit';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchHiddenCategoryIds } from '@/lib/categories/hidden';
import { withoutHidden } from '@/lib/categories/rules';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';

export type ClassifyExpenseResult =
  | { ok: true; category_id: string; category_name: string; confidence: number }
  | { ok: false; error: string };

const UNDECIDED = { ok: false, error: 'Neto no pudo decidir una categoría. Elígela tú.' } as const;

export async function classifyExpenseCategory(input: {
  merchant_name?: string;
  description?: string;
  amount: number;
  currency: string;
}): Promise<ClassifyExpenseResult> {
  if (!isAiConfigured()) return { ok: false, error: AI_NOT_CONFIGURED_MESSAGE };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Inicia sesión para pedirle una sugerencia a Neto.' };

  const [{ data: categoryRows }, hiddenCategoryIds, ownNames] = await Promise.all([
    supabase.from('categories').select('id, name, parent_id').is('archived_at', null).not('parent_id', 'is', null),
    fetchHiddenCategoryIds(supabase),
    fetchCategoryNameOverrides(supabase),
  ]);
  // La IA solo puede elegir entre las categorías que el usuario no ocultó, con los nombres que él les puso.
  const categories = applyCategoryNames(withoutHidden(categoryRows ?? [], hiddenCategoryIds), ownNames);

  if (categories.length === 0) return UNDECIDED;

  const limited = takeAiUse(user.id, 'category');
  if (limited) return { ok: false, error: limited };

  const names = categories.map((c) => c.name);

  const client = getFinnClient();
  const prompt = buildClassifyExpensePrompt({
    merchant_name: input.merchant_name,
    description: input.description,
    amount: input.amount,
    currency: input.currency,
    category_names: names,
  });

  try {
    const result = await client.classifyJson<unknown>(prompt);
    const parsed = expenseClassificationSchema.safeParse(result);
    if (!parsed.success) return UNDECIDED;

    const match = categories.find((c) => c.name === parsed.data.category_name);
    if (!match) return UNDECIDED;

    return {
      ok: true,
      category_id: match.id,
      category_name: match.name,
      confidence: parsed.data.confidence,
    };
  } catch {
    return UNDECIDED;
  }
}
