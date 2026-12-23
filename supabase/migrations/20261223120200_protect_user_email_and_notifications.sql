-- ===========================================================================
-- FlowFinance — El correo del perfil y las notificaciones no se editan desde la API
-- ===========================================================================
-- 1) public.users.email
--    La política "users_update_self" deja a cada usuario actualizar SU fila, y el
--    correo de public.users era editable. Ese correo se usa como copia oculta
--    (BCC) de los recordatorios de cobro: un usuario podía poner ahí cualquier
--    dirección y recibir copia de lo que envía el sistema, o dejar su perfil con
--    un correo distinto al de su cuenta de acceso.
--
--    La fuente de verdad del correo es auth.users. Se hace así:
--      · protect_privileged_user_columns() también revierte cambios a `email`
--        cuando la petición viene de la API con sesión de usuario (igual que ya
--        hacía con plan e is_superadmin).
--      · un trigger en auth.users copia el correo nuevo a public.users cuando el
--        usuario lo cambia por el flujo normal de Supabase Auth (con confirmación).
--      · se corrigen los perfiles que ya estén desfasados.
--
-- 2) public.notifications
--    "notif_owner_update" permitía actualizar CUALQUIER columna de la propia
--    notificación. El cron de recordatorios usa kind, related_entity_id y
--    metadata->trigger de esta tabla para no repetir envíos: editarlos permitía
--    manipular esa deduplicación (y reescribir el historial de lo enviado). Las
--    políticas RLS no limitan columnas, así que se hace con privilegios por
--    columna: el usuario solo puede cambiar status y read_at (marcar como leída).
--    El cron usa service_role, que no se ve afectado.
-- ===========================================================================

-- ─── 1a. El correo del perfil se protege como plan e is_superadmin ───────────
-- Misma función y mismos atributos que en 20261012000000; solo se añade `email`.
-- Sin credenciales de la API (migraciones, Auth, SQL directo) auth.role() es NULL
-- y la condición no se cumple: esos contextos siguen pudiendo escribir.
create or replace function public.protect_privileged_user_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' then
    if new.is_superadmin is distinct from old.is_superadmin then
      new.is_superadmin := old.is_superadmin;
    end if;
    if new.plan is distinct from old.plan then
      new.plan := old.plan;
    end if;
    if new.email is distinct from old.email then
      new.email := old.email;
    end if;
  end if;
  return new;
end;
$$;

-- ─── 1b. El correo del perfil sigue al de la cuenta de acceso ───────────────
create or replace function public.sync_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is not null and new.email is distinct from old.email then
    update public.users u
       set email = new.email
     where u.id = new.id
       and not exists (
         select 1 from public.users o where o.email = new.email and o.id <> new.id
       );
  end if;
  return new;
end;
$$;

comment on function public.sync_user_email() is
  'Trigger AFTER UPDATE OF email en auth.users: copia el correo confirmado al perfil (public.users.email, que la API ya no deja editar).';

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.sync_user_email();

-- Corrige perfiles desfasados (si el correo ya lo tiene otro perfil, no se toca).
update public.users u
   set email = a.email
  from auth.users a
 where a.id = u.id
   and a.email is not null
   and u.email is distinct from a.email
   and not exists (
     select 1 from public.users o where o.email = a.email and o.id <> u.id
   );

-- ─── 2. notifications: solo status y read_at son editables por el usuario ───
revoke update on public.notifications from anon, authenticated;
grant update (status, read_at) on public.notifications to authenticated;
