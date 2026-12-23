-- ===========================================================================
-- NovaCashtera — Tipos de ingreso configurables (paso «expandir»)
-- ===========================================================================
-- income_entries.type es un enum de Postgres (8 valores fijos): agregar un tipo
-- propio exige cambiar la base. Se pasa al catálogo por el método seguro de dos
-- pasos (expandir / contraer):
--
--   PASO 1 — ESTA MIGRACIÓN (expandir): se agrega income_type_id → catalog_items
--     y un trigger mantiene sincronizados los dos campos:
--       · si se elige un tipo del catálogo, `type` (enum) se deduce de su
--         `behavior` (un tipo propio, p. ej. «Comisiones», se apoya en uno de los
--         8 valores y así los reportes por enum siguen cuadrando);
--       · si solo se escribe `type` (código antiguo), se enlaza el tipo sembrado.
--     La versión actual de la app sigue funcionando sin tocarla.
--
--   PASO 2 — migración futura (contraer): cuando ninguna pantalla ni reporte lea
--     `type`, se hace NOT NULL income_type_id y se elimina `type` (y el enum).
--     NO se incluye aquí a propósito: es irreversible y debe ir en una versión
--     posterior, una vez comprobado en producción que el paso 1 funciona.
-- ===========================================================================

alter table public.income_entries
  add column income_type_id uuid references public.catalog_items(id);

create index idx_income_type_id
  on public.income_entries (user_id, income_type_id)
  where income_type_id is not null and deleted_at is null;

-- Ingresos existentes: enlazar con el tipo sembrado de su mismo valor.
update public.income_entries e
   set income_type_id = c.id
  from public.catalog_items c
 where c.user_id = e.user_id
   and c.kind = 'income_type'
   and c.code = e.type::text;

create or replace function public.sync_income_type()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old_id   uuid;
  v_old_type public.income_type;
  v_behavior text;
begin
  if tg_op = 'UPDATE' then
    v_old_id   := old.income_type_id;
    v_old_type := old.type;
  end if;

  if new.income_type_id is not null and new.income_type_id is distinct from v_old_id then
    -- Se eligió un tipo del catálogo: el enum se deduce de su comportamiento.
    select c.behavior into v_behavior
      from public.catalog_items c
     where c.id = new.income_type_id and c.kind = 'income_type';
    if v_behavior is null then
      raise exception 'El tipo de ingreso elegido no existe o no es tuyo'
        using errcode = '23503';
    end if;
    new.type := v_behavior::public.income_type;
  elsif new.type is distinct from v_old_type and new.income_type_id is not distinct from v_old_id then
    -- Solo cambió el enum (código antiguo): se enlaza el tipo sembrado de ese valor.
    new.income_type_id := (
      select c.id from public.catalog_items c
       where c.user_id = new.user_id and c.kind = 'income_type' and c.code = new.type::text
       limit 1);
  end if;
  return new;
end;
$$;

comment on function public.sync_income_type() is
  'Trigger BEFORE INSERT/UPDATE en income_entries: type (enum) e income_type_id (catálogo) siempre coherentes. Desaparece en el paso «contraer».';

create trigger trg_income_sync_type
  before insert or update on public.income_entries
  for each row execute function public.sync_income_type();

create trigger trg_catalog_kind
  before insert or update on public.income_entries
  for each row execute function public.enforce_catalog_kind('income_type_id:income_type');

comment on column public.income_entries.income_type_id is
  'Tipo de ingreso del catálogo del usuario. `type` (enum) se deduce de su comportamiento mientras no se complete el paso «contraer».';
