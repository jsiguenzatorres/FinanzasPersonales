'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { SV_TAX_FIRST_YEAR, roundMoney, todayIn } from '@flowfinance/shared/utils';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ADJUSTMENT_PERIOD, adjustmentRows, type TaxAdjustments } from './adjustments';

const amount = z.number().min(0).max(999_999_999).transform(roundMoney).optional();
const adjustmentsSchema = z.object({
  amounts: z.object({ exempt: amount, costs: amount, medical: amount, education: amount, withheld: amount }),
  included: z
    .record(z.string().min(1).max(100), z.boolean())
    .refine((included) => Object.keys(included).length <= 100),
});

const FAILED = 'No se pudieron guardar los cambios. Inténtalo de nuevo.';

/** Reemplaza las correcciones de un año. */
export async function saveTaxAdjustmentsAction(
  year: number,
  adjustments: TaxAdjustments,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = adjustmentsSchema.safeParse(adjustments);
  const currentYear = Number(todayIn(null).slice(0, 4));
  if (!parsed.success || !Number.isInteger(year) || year < SV_TAX_FIRST_YEAR || year > currentYear) {
    return { ok: false, error: 'Revisa los montos: hay un valor inválido.' };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Tu sesión venció. Vuelve a entrar.' };

  const { data: previous, error: readError } = await supabase
    .from('tax_records')
    .select('id')
    .eq('user_id', user.id)
    .eq('fiscal_year', year)
    .eq('fiscal_period', ADJUSTMENT_PERIOD);
  if (readError) return { ok: false, error: FAILED };

  // Primero lo nuevo y después lo anterior: si algo falla, no se pierde lo que ya estaba guardado.
  const rows = adjustmentRows(user.id, year, parsed.data);
  if (rows.length > 0) {
    const { error } = await supabase.from('tax_records').insert(rows);
    if (error) return { ok: false, error: FAILED };
  }
  if (previous.length > 0) {
    const { error } = await supabase
      .from('tax_records')
      .delete()
      .in('id', previous.map((row) => row.id));
    if (error) return { ok: false, error: FAILED };
  }

  revalidatePath('/app/ingresos/renta');
  return { ok: true };
}
