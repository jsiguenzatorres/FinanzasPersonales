'use server';

import {
  buildClassifyExpensePrompt,
  expenseClassificationSchema,
} from '@flowfinance/finn/prompts/classify-expense';
import { getFinnClient, isAiConfigured } from '@/lib/finn/ai-client';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchHiddenCategoryIds } from '@/lib/categories/hidden';
import { withoutHidden } from '@/lib/categories/rules';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';

export async function classifyExpenseCategory(input: {
  merchant_name?: string;
  description?: string;
  amount: number;
  currency: string;
}): Promise<{ category_id: string; category_name: string; confidence: number } | null> {
  if (!isAiConfigured()) return null;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: categoryRows }, hiddenCategoryIds, ownNames] = await Promise.all([
    supabase.from('categories').select('id, name, parent_id').is('archived_at', null).not('parent_id', 'is', null),
    fetchHiddenCategoryIds(supabase),
    fetchCategoryNameOverrides(supabase),
  ]);
  // La IA solo puede elegir entre las categorías que el usuario no ocultó, con los nombres que él les puso.
  const categories = applyCategoryNames(withoutHidden(categoryRows ?? [], hiddenCategoryIds), ownNames);

  if (categories.length === 0) return null;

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
    if (!parsed.success) return null;

    const match = categories.find((c) => c.name === parsed.data.category_name);
    if (!match) return null;

    return {
      category_id: match.id,
      category_name: match.name,
      confidence: parsed.data.confidence,
    };
  } catch {
    return null;
  }
}
