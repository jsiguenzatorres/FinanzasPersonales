'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { SV_TAX_FIRST_YEAR, roundMoney, todayIn } from '@flowfinance/shared/utils';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ADJUSTMENT_PERIOD, adjustmentRows, type TaxAdjustments } from './adjustments';
import { FILED_PERIOD } from './filing';
import { isPlusLocked } from '@/lib/plans/access';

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

/** Marca o desmarca un gasto como de la actividad del usuario. Falso si no se pudo guardar. */
export async function setActivityExpenseAction(transactionId: string, on: boolean): Promise<boolean> {
  if (!z.string().uuid().safeParse(transactionId).success || typeof on !== 'boolean') return false;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  // Quitar la marca se puede siempre.
  if (on && (await isPlusLocked(supabase))) return false;

  const { data, error } = await supabase
    .from('transactions')
    .update({ is_tax_deductible: on })
    .eq('id', transactionId)
    .eq('user_id', user.id)
    .in('kind', ['expense', 'cc_charge', 'refund'])
    .select('id');
  if (error || data.length === 0) return false;
  revalidatePath('/app/ingresos/renta', 'layout');
  return true;
}

/** Guarda que la declaración de un año ya se presentó, para dejar de recordarla. Falso si no se pudo guardar. */
export async function setTaxFiledAction(year: number, on: boolean): Promise<boolean> {
  const currentYear = Number(todayIn(null).slice(0, 4));
  if (!Number.isInteger(year) || year < SV_TAX_FIRST_YEAR || year >= currentYear || typeof on !== 'boolean') return false;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { error } = on
    ? await supabase.from('tax_records').insert({
        user_id: user.id,
        fiscal_year: year,
        fiscal_period: FILED_PERIOD,
        type: 'income_declaration',
        amount: 0,
      })
    : await supabase
        .from('tax_records')
        .delete()
        .eq('user_id', user.id)
        .eq('fiscal_year', year)
        .eq('fiscal_period', FILED_PERIOD);
  if (error) return false;
  revalidatePath('/app/ingresos/renta', 'layout');
  revalidatePath('/app');
  return true;
}
