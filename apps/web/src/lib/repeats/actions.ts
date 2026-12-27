'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { uuidSchema } from '@flowfinance/shared/schemas';
import { isIsoDate, todayIn } from '@flowfinance/shared/utils';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchPlanForTransaction } from '@/lib/installments/queries';
import {
  amountIsFixed,
  scheduleColumns,
  scheduleOf,
  templateFromExpense,
  templateFromIncome,
  withAmount,
  type RepeatRow,
} from './build';
import { readScheduleForm } from './form';
import { findBlocked, moveNext, postOccurrence } from './post';
import { firstFrom, nextAfter } from './schedule';

const LIST = '/app/fijos';
const SAVE_ERROR = 'No se pudo guardar. Inténtalo de nuevo.';

function refresh() {
  for (const path of [
    '',
    '/fijos',
    '/cuentas',
    '/gastos',
    '/ingresos',
    '/tarjetas',
    '/presupuesto',
    '/calendario',
  ]) {
    revalidatePath(`/app${path}`);
  }
}

const to = (path: string, kind: 'error' | 'message', text: string): never =>
  redirect(`${path}${path.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(text)}`);

async function session() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  return { supabase, user };
}

async function ownRepeat(formData: FormData) {
  const id = uuidSchema.safeParse(formData.get('repeat_id'));
  if (!id.success) redirect(LIST);
  const { supabase, user } = await session();
  const { data } = await supabase
    .from('recurrings')
    .select('*')
    .eq('id', id.data)
    .eq('user_id', user.id)
    .maybeSingle();
  if (!data) return to(LIST, 'error', 'Ese movimiento fijo ya no existe.');
  return { supabase, user, repeat: data as RepeatRow };
}

/** Hace que un gasto o un ingreso se repita. Si ya se repetía, los próximos usan los datos de este. */
export async function saveRepeatAction(formData: FormData) {
  const movementId = uuidSchema.safeParse(formData.get('movement_id'));
  const newId = uuidSchema.safeParse(formData.get('repeat_id'));
  const isIncome = formData.get('movement') === 'ingreso';
  if (!movementId.success || !newId.success) redirect(LIST);
  const page = `${LIST}/nuevo?${isIncome ? 'ingreso' : 'gasto'}=${movementId.data}`;
  const { supabase, user } = await session();
  const table = isIncome ? 'income_entries' : 'transactions';

  const source = isIncome
    ? await supabase
        .from('income_entries')
        .select('*')
        .eq('id', movementId.data)
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .maybeSingle()
        .then(
          ({ data }) =>
            data && { row: data, date: data.income_date, template: templateFromIncome(data) },
        )
    : await supabase
        .from('transactions')
        .select('*')
        .eq('id', movementId.data)
        .eq('user_id', user.id)
        .in('kind', ['expense', 'cc_charge'])
        .is('deleted_at', null)
        .maybeSingle()
        .then(
          ({ data }) =>
            data && { row: data, date: data.transaction_date, template: templateFromExpense(data) },
        );
  if (!source) return to(LIST, 'error', 'No se encontró ese movimiento.');
  if (!isIncome && (await fetchPlanForTransaction(supabase, movementId.data))) {
    return to(
      LIST,
      'error',
      'Una compra a cuotas no se repite: sus cuotas ya se cuentan cada mes.',
    );
  }

  const { data: existing } = source.row.recurring_id
    ? await supabase.from('recurrings').select('*').eq('id', source.row.recurring_id).maybeSingle()
    : { data: null };
  const today = todayIn(null);
  const parsed = readScheduleForm(
    formData,
    today,
    existing
      ? { from: source.date, ...scheduleOf(existing), next: existing.next_run_date }
      : { from: source.date },
  );
  if (!parsed.ok) return to(page, 'error', parsed.error);
  const { schedule, next, end, auto } = parsed.input;
  const columns = {
    ...source.template,
    ...scheduleColumns(schedule, source.template.source_metadata),
    next_run_date: next,
    end_date: end,
    auto_create: auto,
    is_active: true,
  };

  if (existing) {
    const { error } = await supabase.from('recurrings').update(columns).eq('id', existing.id);
    if (error) return to(page, 'error', SAVE_ERROR);
  } else {
    // El id lo trae la pantalla: enviar dos veces el formulario no crea dos (23505).
    const { error } = await supabase
      .from('recurrings')
      .insert({ ...columns, id: newId.data, user_id: user.id, start_date: source.date });
    if (error && error.code !== '23505') {
      console.error('[fijos] no se creó:', error.message);
      return to(page, 'error', SAVE_ERROR);
    }
    await supabase
      .from(table)
      .update({ recurring_id: newId.data })
      .eq('id', movementId.data)
      .eq('user_id', user.id);
  }
  refresh();
  return to(LIST, 'message', `Listo: «${source.template.name}» se repetirá.`);
}

export async function editRepeatAction(formData: FormData) {
  const { supabase, repeat } = await ownRepeat(formData);
  const page = `${LIST}/${repeat.id}/editar`;
  const parsed = readScheduleForm(formData, todayIn(null), {
    from: repeat.next_run_date,
    ...scheduleOf(repeat),
    next: repeat.next_run_date,
  });
  if (!parsed.ok) return to(page, 'error', parsed.error);
  const name = String(formData.get('name') ?? '')
    .trim()
    .slice(0, 100);
  if (!name) return to(page, 'error', 'Ponle un nombre.');

  let updated = repeat;
  if (!amountIsFixed(repeat)) {
    const amount = readAmount(formData.get('amount'));
    if (amount === null) return to(page, 'error', 'Escribe un monto mayor a 0.');
    updated = withAmount(repeat, amount);
  }
  const place = uuidSchema.safeParse(formData.get('place_id'));
  const { schedule, next, end, auto } = parsed.input;
  const { error } = await supabase
    .from('recurrings')
    .update({
      name,
      amount: updated.amount,
      ...scheduleColumns(schedule, updated.source_metadata),
      next_run_date: next,
      end_date: end,
      auto_create: auto,
      // Con tarjeta de débito la cuenta la decide la tarjeta: ahí no se ofrece cambiarla.
      ...(place.success && repeat.kind === 'cc_charge' ? { card_id: place.data } : {}),
      ...(place.success && repeat.kind !== 'cc_charge' && !repeat.card_id
        ? { account_id: place.data }
        : {}),
    })
    .eq('id', repeat.id);
  if (error) return to(page, 'error', SAVE_ERROR);
  refresh();
  return to(LIST, 'message', 'Cambios guardados. Valen para los próximos.');
}

function readAmount(raw: unknown): number | null {
  const text = String(raw ?? '').trim();
  const amount = Number(text);
  return /^\d+(\.\d{1,2})?$/.test(text) && amount > 0 && amount <= 9_999_999_999 ? amount : null;
}

/** Anota una vez pendiente, con el monto y la fecha en que de verdad ocurrió. */
export async function confirmRepeatAction(formData: FormData) {
  const { supabase, repeat } = await ownRepeat(formData);
  const due = repeat.next_run_date;
  const today = todayIn(null);
  // La pantalla pudo quedarse vieja: solo se anota la fecha que se estaba viendo.
  if (!repeat.is_active || formData.get('due') !== due || due > today) {
    return to(LIST, 'error', 'Ese movimiento ya no está pendiente.');
  }
  const date = String(formData.get('date') ?? '');
  if (!isIsoDate(date) || date > today)
    return to(LIST, 'error', 'Elige una fecha que no sea futura.');
  let row = repeat;
  if (!amountIsFixed(repeat)) {
    const amount = readAmount(formData.get('amount'));
    if (amount === null) return to(LIST, 'error', 'Escribe un monto mayor a 0.');
    row = withAmount(repeat, amount);
  }
  const reason = await findBlocked(supabase, [repeat]).then(
    (blocked) => blocked.get(repeat.id),
    () => SAVE_ERROR,
  );
  if (reason) return to(LIST, 'error', reason);
  if (!(await postOccurrence(supabase, row, due, date))) return to(LIST, 'error', SAVE_ERROR);
  await moveNext(supabase, repeat, nextAfter(due, scheduleOf(repeat)));
  refresh();
  return to(LIST, 'message', `«${repeat.name}» quedó anotado.`);
}

export async function skipRepeatAction(formData: FormData) {
  const { supabase, repeat } = await ownRepeat(formData);
  if (formData.get('due') !== repeat.next_run_date) {
    return to(LIST, 'error', 'Ese movimiento ya no está pendiente.');
  }
  const moved = await moveNext(
    supabase,
    repeat,
    nextAfter(repeat.next_run_date, scheduleOf(repeat)),
  );
  if (!moved) return to(LIST, 'error', SAVE_ERROR);
  refresh();
  return to(LIST, 'message', `«${repeat.name}»: esta vez no se anotó.`);
}

/** Al reanudar se sigue desde hoy: lo que pasó durante la pausa no se anota. */
export async function toggleRepeatAction(formData: FormData) {
  const { supabase, repeat } = await ownRepeat(formData);
  const today = todayIn(null);
  let changes: Partial<RepeatRow> = { is_active: false };
  if (!repeat.is_active) {
    const next =
      repeat.next_run_date < today
        ? firstFrom(repeat.next_run_date, scheduleOf(repeat), today)
        : repeat.next_run_date;
    if (repeat.end_date && next > repeat.end_date) {
      return to(
        `${LIST}/${repeat.id}/editar`,
        'error',
        'Ya terminó. Cambia la fecha final para seguir.',
      );
    }
    changes = { is_active: true, next_run_date: next };
  }
  const { error } = await supabase.from('recurrings').update(changes).eq('id', repeat.id);
  if (error) return to(LIST, 'error', SAVE_ERROR);
  refresh();
  redirect(LIST);
}

/** Lo ya anotado se queda en gastos e ingresos. */
export async function deleteRepeatAction(formData: FormData) {
  const { supabase, repeat } = await ownRepeat(formData);
  const { error } = await supabase.from('recurrings').delete().eq('id', repeat.id);
  if (error) return to(LIST, 'error', 'No se pudo eliminar.');
  refresh();
  return to(LIST, 'message', `«${repeat.name}» ya no se repetirá. Lo que ya se anotó sigue ahí.`);
}
