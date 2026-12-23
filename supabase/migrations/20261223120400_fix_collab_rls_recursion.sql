-- ===========================================================================
-- FlowFinance — Corrige la recursión infinita en las políticas de espacios colaborativos
-- ===========================================================================
-- Síntoma: cualquier consulta de un usuario autenticado a public.users,
-- public.collab_members o public.collab_spaces fallaba con
--   ERROR: infinite recursion detected in policy for relation "collab_members"
-- (lo destapó la prueba pgTAP de aislamiento al leer public.users como un usuario normal).
--
-- Causa: un ciclo entre políticas que se consultan entre sí directamente (RLS se
-- vuelve a aplicar dentro de cada subconsulta de una política):
--
--   users_select_collab_peers (users) ─▶ collab_members
--   cm_owner_modify (collab_members)  ─▶ collab_spaces
--   cs_select_invited (collab_spaces) ─▶ collab_members      ← cierra el ciclo
--
-- Efecto: la lectura de public.users por la API fallaba (por ejemplo, la comprobación
-- de superadministrador del layout de /app quedaba sin respuesta) y los espacios
-- colaborativos no se podían listar.
--
-- Arreglo: cs_select_invited deja de consultar collab_members con RLS y usa una
-- función SECURITY DEFINER (que lee sin aplicar RLS), el mismo patrón de
-- is_collab_member(). Con eso el ciclo desaparece y no cambia quién ve qué.
--
-- Además corrige un defecto de la política original: dentro de la subconsulta,
-- `cm.space_id = id` resolvía `id` a collab_members.id (la fila de la invitación) y no
-- al id del espacio, así que el invitado nunca llegaba a ver el nombre del espacio.
-- ===========================================================================

create or replace function public.has_pending_collab_invite(p_space_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.collab_members cm
     where cm.space_id = p_space_id
       and cm.status = 'invited'
       and cm.invited_email = (auth.jwt() ->> 'email')
  );
$$;

comment on function public.has_pending_collab_invite(uuid) is
  'TRUE si el correo del usuario autenticado tiene una invitación pendiente al espacio. SECURITY DEFINER para no reentrar en las políticas de collab_members.';

revoke all on function public.has_pending_collab_invite(uuid) from public, anon;
grant execute on function public.has_pending_collab_invite(uuid) to authenticated;

drop policy if exists "cs_select_invited" on public.collab_spaces;
create policy "cs_select_invited" on public.collab_spaces
  for select using (public.has_pending_collab_invite(id));
