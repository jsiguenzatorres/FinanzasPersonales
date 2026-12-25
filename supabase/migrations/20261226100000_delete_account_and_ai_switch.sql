-- ===========================================================================
-- Eliminar la cuenta y usar la app sin inteligencia artificial
-- ===========================================================================
-- Aditiva: una columna con valor por defecto y una función nueva. Ningún dato existente cambia.

alter table public.user_settings
  add column ai_enabled boolean not null default true;

comment on column public.user_settings.ai_enabled is
  'Falso: la app no envía nada de este usuario a los proveedores de inteligencia artificial.';

-- Borra todo lo del usuario y su acceso, todo o nada. Los archivos los borra antes la app: Storage no se toca por SQL.
-- No basta con borrar `auth.users`: las referencias `restrict` (movimiento → cuenta, presupuesto → categoría, y todo lo
-- que apunta a un catálogo) lo impiden según el orden, y el registro de borrados apuntaría a un usuario que ya no está.
create or replace function public.delete_account(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.users where id = p_user_id and is_superadmin) then
    raise exception 'Una cuenta de administrador no se elimina desde la app' using errcode = '42501';
  end if;

  -- De lo que apunta a lo apuntado.
  delete from public.transactions       where user_id = p_user_id;
  delete from public.income_entries     where user_id = p_user_id;
  delete from public.budgets            where user_id = p_user_id;
  delete from public.trip_expenses      where user_id = p_user_id;
  delete from public.trips              where user_id = p_user_id;
  delete from public.family_loans       where user_id = p_user_id;
  delete from public.loan_portfolio     where user_id = p_user_id;
  delete from public.debts              where user_id = p_user_id;
  delete from public.goals              where user_id = p_user_id;
  delete from public.manual_assets      where user_id = p_user_id;
  delete from public.manual_liabilities where user_id = p_user_id;
  delete from public.collab_spaces      where owner_id = p_user_id;
  delete from public.credit_cards       where user_id = p_user_id;
  delete from public.accounts           where user_id = p_user_id;
  delete from public.contacts           where user_id = p_user_id;
  delete from public.catalog_items      where user_id = p_user_id;
  -- El registro de borrados guarda una copia de cada fila: también es del usuario.
  delete from public.audit_log          where user_id = p_user_id;

  -- El perfil y el resto de sus tablas caen en cascada.
  delete from auth.users where id = p_user_id;
  if not found then
    raise exception 'La cuenta no existe' using errcode = 'P0002';
  end if;
end;
$$;

comment on function public.delete_account(uuid) is
  'Elimina la cuenta y todos sus datos. Solo la llama el servidor, después de comprobar la contraseña y el segundo paso.';

revoke all on function public.delete_account(uuid) from public, anon, authenticated;
grant execute on function public.delete_account(uuid) to service_role;
