-- ===========================================================================
-- Cupos mensuales de IA y encuesta del acceso anticipado
-- ===========================================================================
-- Aditiva: dos tablas y una función nuevas. Ningún dato existente cambia.

-- ─── Usos de IA que tienen cupo ───────────────────────────────────────────
-- El usuario los puede leer, pero no escribir ni borrar: si no, reiniciaría su propio conteo.
create table public.ai_usage (
  id                          uuid primary key default gen_random_uuid(),
  user_id                     uuid not null references public.users(id) on delete cascade,
  feature                     text not null check (feature in ('message', 'receipt', 'itinerary')),
  created_at                  timestamptz not null default now()
);

create index idx_ai_usage_user on public.ai_usage (user_id, feature, created_at);

alter table public.ai_usage enable row level security;

create policy "ai_usage_owner_read" on public.ai_usage
  for select to authenticated using (auth.uid() = user_id);

-- Comprueba el cupo y anota el uso en un solo paso. Devuelve {"id": …} si cupo, o {"reached": "month" | "day"}.
-- Los topes llegan de la app: llamarla a mano solo puede gastar el cupo propio. El mes y el día son los de El Salvador.
create or replace function public.take_ai_use(p_feature text, p_max_month integer, p_max_day integer default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_month timestamptz := date_trunc('month', now() at time zone 'America/El_Salvador') at time zone 'America/El_Salvador';
  v_day   timestamptz := date_trunc('day', now() at time zone 'America/El_Salvador') at time zone 'America/El_Salvador';
  v_id    uuid;
begin
  if v_user is null or not public.second_step_done() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  -- Dos peticiones a la vez no pueden pasar las dos por el último uso.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || p_feature, 0));

  if (select count(*) from public.ai_usage
       where user_id = v_user and feature = p_feature and created_at >= v_month) >= p_max_month then
    return jsonb_build_object('reached', 'month');
  end if;
  if p_max_day is not null and (select count(*) from public.ai_usage
       where user_id = v_user and feature = p_feature and created_at >= v_day) >= p_max_day then
    return jsonb_build_object('reached', 'day');
  end if;

  insert into public.ai_usage (user_id, feature) values (v_user, p_feature) returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

revoke all on function public.take_ai_use(text, integer, integer) from public, anon;
grant execute on function public.take_ai_use(text, integer, integer) to authenticated;

-- Lo ya usado este mes cuenta para el cupo.
insert into public.ai_usage (user_id, feature, created_at)
select user_id, 'message', created_at from public.finn_messages
 where role = 'user'
   and created_at >= date_trunc('month', now() at time zone 'America/El_Salvador') at time zone 'America/El_Salvador'
union all
select user_id, 'receipt', created_at from public.transactions
 where capture_source = 'ocr_receipt'
   and created_at >= date_trunc('month', now() at time zone 'America/El_Salvador') at time zone 'America/El_Salvador';

-- ─── Encuesta del acceso anticipado: una respuesta por persona ────────────
create table public.plan_feedback (
  user_id                     uuid primary key references public.users(id) on delete cascade,
  would_pay                   text not null check (would_pay in ('yes', 'maybe', 'no')),
  missed_feature              text check (char_length(missed_feature) <= 500),
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

create trigger trg_plan_feedback_updated_at
  before update on public.plan_feedback
  for each row execute function public.set_updated_at();

alter table public.plan_feedback enable row level security;

create policy "plan_feedback_owner" on public.plan_feedback
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

select public.install_second_step_policies();
select public.install_same_owner_guards();
