-- ===========================================================================
-- Exigir el segundo paso también en la base de datos
-- ===========================================================================
-- Quien activó la verificación en dos pasos solo lee o escribe con una sesión `aal2` (contraseña y código). Hasta ahora
-- lo exigía la app; con la contraseña sola aún se podía llamar directo a la API de Supabase.
-- Las cuentas que no la activaron no notan nada. `service_role` (tareas del servidor) tampoco: no pasa por RLS.

create or replace function public.second_step_done()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
         where f.user_id = auth.uid() and f.status = 'verified'
      );
$$;

comment on function public.second_step_done() is
  'Falso solo si la cuenta activó la verificación en dos pasos y esta sesión todavía no escribió el código.';

revoke all on function public.second_step_done() from public, anon;
grant execute on function public.second_step_done() to authenticated, service_role;

-- Una política restrictiva se suma con «y» a las que ya hay: no abre nada, solo puede cerrar.
-- Idempotente: ejecutar `select public.install_second_step_policies();` al final de una migración que cree tablas.
create or replace function public.install_second_step_policies()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_table regclass;
begin
  for v_table in
    select c.oid::regclass
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
       and c.relrowsecurity
       and not exists (
         select 1 from pg_catalog.pg_policy p where p.polrelid = c.oid and p.polname = 'second_step'
       )
  loop
    -- El `select` hace que se evalúe una vez por consulta y no una por fila.
    execute format(
      'create policy second_step on %s as restrictive for all to authenticated using ((select public.second_step_done()))',
      v_table
    );
  end loop;
end;
$$;

revoke all on function public.install_second_step_policies() from public, anon, authenticated;

select public.install_second_step_policies();

create policy second_step on storage.objects
  as restrictive for all to authenticated
  using ((select public.second_step_done()));

-- El estado de cuenta del portal corre con permisos propios y no pasa por las políticas: lo revisa por su cuenta.
-- Es la función de 20261223120100 con ese único cambio.
create or replace function public.portal_get_statement()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- Sin el segundo paso, la cuenta se trata como si no hubiera sesión.
  v_uid   uuid := case when public.second_step_done() then auth.uid() end;
  v_email text;
begin
  if v_uid is not null then
    select lower(btrim(u.email))
      into v_email
      from auth.users u
     where u.id = v_uid
       and u.email_confirmed_at is not null;
  end if;

  if v_email is null or v_email = '' then
    return jsonb_build_object(
      'email', null,
      'family_loans', '[]'::jsonb,
      'portfolio_loans', '[]'::jsonb
    );
  end if;

  return jsonb_build_object(
    'email', v_email,

    'family_loans', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id',                  fl.id,
          'lender_name',         coalesce(nullif(btrim(lu.display_name), ''), 'Préstamo'),
          'original_amount',     fl.original_amount,
          'balance',             fl.balance,
          'currency',            fl.currency,
          'delivery_date',       fl.delivery_date,
          'agreed_payment_date', fl.agreed_payment_date,
          'status',              fl.status,
          'payments', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id',                p.id,
                'amount',            p.amount,
                'resulting_balance', p.resulting_balance,
                'paid_at',           p.paid_at
              )
              order by p.paid_at desc, p.created_at desc
            )
            from public.family_loan_payments p
            where p.loan_id = fl.id
          ), '[]'::jsonb)
        )
        order by fl.delivery_date desc, fl.created_at desc
      )
      from public.family_loans fl
      left join public.users lu on lu.id = fl.user_id
      where fl.person_email = v_email
    ), '[]'::jsonb),

    'portfolio_loans', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id',                    lp.id,
          'lender_name',           coalesce(nullif(btrim(lu.display_name), ''), 'Préstamo'),
          'principal',             lp.principal,
          'currency',              lp.currency,
          'interest_rate_monthly', lp.interest_rate_monthly,
          'interest_type',         lp.interest_type,
          'term_months',           lp.term_months,
          'start_date',            lp.start_date,
          'payment_day',           lp.payment_day,
          'monthly_payment',       lp.monthly_payment,
          'total_to_collect',      lp.total_to_collect,
          'balance_pending',       lp.balance_pending,
          'status',                lp.status,
          'payments', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id',                 p.id,
                'amount',             p.amount,
                'balance_after',      p.balance_after,
                'payment_date',       p.payment_date,
                'installment_number', p.installment_number
              )
              order by p.payment_date desc, p.created_at desc
            )
            from public.loan_payments p
            where p.loan_id = lp.id
          ), '[]'::jsonb)
        )
        order by lp.start_date desc, lp.created_at desc
      )
      from public.loan_portfolio lp
      left join public.users lu on lu.id = lp.user_id
      where lp.borrower_email = v_email
        and lp.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;

-- Aceptar, rechazar y salir de un espacio compartido también corren con permisos propios. Son las funciones de
-- 20261012010000 con una condición más.
create or replace function public.accept_collab_invite(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.collab_members
     set user_id = auth.uid(), status = 'active', joined_at = now()
   where id = p_member_id
     and status = 'invited'
     and invited_email = (auth.jwt() ->> 'email')
     and public.second_step_done();

  if not found then
    raise exception 'Invitación no encontrada o ya no es válida.';
  end if;
end;
$$;

create or replace function public.decline_collab_invite(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.collab_members
   where id = p_member_id
     and status = 'invited'
     and invited_email = (auth.jwt() ->> 'email')
     and public.second_step_done();

  if not found then
    raise exception 'Invitación no encontrada o ya no es válida.';
  end if;
end;
$$;

create or replace function public.leave_collab_space(p_space_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.collab_members
     set status = 'left'
   where space_id = p_space_id
     and user_id = auth.uid()
     and status = 'active'
     and public.second_step_done();

  if not found then
    raise exception 'No eres miembro activo de este espacio.';
  end if;
end;
$$;
