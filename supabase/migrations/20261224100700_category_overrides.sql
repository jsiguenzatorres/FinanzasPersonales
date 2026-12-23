-- ===========================================================================
-- NovaCashtera — Renombrar categorías del sistema solo para mí
-- ===========================================================================
-- Las categorías del sistema son compartidas (user_id nulo): renombrarlas
-- cambiaría el nombre para todos. Cada usuario guarda aquí SU nombre para una
-- categoría del sistema; la app muestra coalesce(override.name, categories.name).
-- Las categorías propias se renombran directamente en `categories`.
--
-- Reglas:
--   · Solo categorías del sistema (is_system = true).
--   · Una fila por usuario y categoría; borrar la fila restaura el nombre original.
--   · El nombre no puede repetir el de otra categoría hermana: lo valida la app
--     (misma regla que el resto de nombres, sin distinguir mayúsculas ni tildes).
-- ===========================================================================

create table public.user_category_overrides (
  user_id     uuid not null references public.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  name        text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, category_id),
  constraint chk_override_name check (char_length(btrim(name)) between 1 and 60)
);

create index idx_uco_user on public.user_category_overrides (user_id);

create trigger trg_uco_updated_at
  before update on public.user_category_overrides
  for each row execute function public.set_updated_at();

create or replace function public.enforce_override_is_system()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  if not exists (select 1 from public.categories c where c.id = new.category_id and c.is_system) then
    raise exception 'Solo se puede renombrar para ti una categoría del sistema; las tuyas se renombran directamente'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function public.enforce_override_is_system() is
  'Trigger BEFORE INSERT/UPDATE en user_category_overrides: la categoría debe ser del sistema.';

create trigger trg_uco_system_only
  before insert or update on public.user_category_overrides
  for each row execute function public.enforce_override_is_system();

alter table public.user_category_overrides enable row level security;

create policy "uco_owner" on public.user_category_overrides
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

comment on table public.user_category_overrides is
  'Nombre propio del usuario para una categoría del sistema (la app muestra coalesce(name, categories.name)).';
