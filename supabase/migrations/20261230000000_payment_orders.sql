-- ===========================================================================
-- Pedidos de pago, devoluciones y avisos de vencimiento (docs/pagos.md)
-- ===========================================================================
--   · plan_orders        un intento de pago: lo que la persona pidió y en qué quedó. Plus solo se suma al confirmarlo.
--   · plan_payments      suma la petición de devolución, la devolución y el aviso de vencimiento.
--   · app_flags          `payments_open`: mientras esté apagado, solo un administrador ve la opción de pagar.
--
-- Aditiva. Va después de 20261229000000 y ANTES de publicar la versión de la app que la usa.
-- ===========================================================================

create table public.plan_orders (
  id                          uuid primary key default gen_random_uuid(),
  user_id                     uuid not null references public.users(id) on delete cascade,
  provider                    text not null check (provider in ('wompi', 'transfer')),
  months                      smallint not null check (months between 1 and 24),
  amount                      numeric(15,2) not null check (amount > 0),
  currency                    char(3) not null default 'USD' references public.currencies(code),
  status                      text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  -- El número de comprobante que escribe quien transfiere.
  claimed_reference           text check (claimed_reference is null or char_length(claimed_reference) between 3 and 80),
  -- Con qué cobro quedó pagado: la transacción del proveedor o el comprobante confirmado.
  payment_reference           text,
  note                        text check (note is null or char_length(note) <= 300),
  created_at                  timestamptz not null default now(),
  resolved_at                 timestamptz
);

create index idx_plan_orders_user on public.plan_orders (user_id, created_at desc);
create index idx_plan_orders_pending on public.plan_orders (created_at) where status = 'pending';
-- Una sola transferencia en revisión por persona, aunque se envíe dos veces a la vez.
create unique index uq_plan_orders_one_transfer on public.plan_orders (user_id)
  where provider = 'transfer' and status = 'pending';

alter table public.plan_orders enable row level security;

create policy "plan_orders_owner_read" on public.plan_orders
  for select to authenticated using (auth.uid() = user_id);

revoke all on public.plan_orders from anon, authenticated;
grant select on public.plan_orders to authenticated;

alter table public.plan_payments
  add column refund_requested_at timestamptz,
  add column refunded_at         timestamptz,
  add column reminded_at         timestamptz;

insert into public.app_flags (name) values ('payments_open');

-- Marca un pedido como pagado y suma sus meses, todo o nada. Devuelve hasta cuándo queda Plus, o nulo si ese mismo
-- cobro ya estaba anotado (un aviso repetido).
create or replace function public.settle_plan_order(p_order_id uuid, p_reference text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.plan_orders%rowtype;
  v_until timestamptz;
begin
  select * into v_order from public.plan_orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'No existe ese pedido' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.plan_payments p where p.provider = v_order.provider and p.reference = p_reference
               and p.user_id = v_order.user_id) then
    return null;
  end if;

  -- Un pedido pagado no vuelve a sumar (el enlace de tarjeta admite un solo cobro, y así una aprobación a mano y el
  -- aviso que llega tarde no abonan dos veces). Un cobro con tarjeta de un pedido rechazado sí: es dinero recibido.
  if v_order.status = 'paid' or (v_order.provider = 'transfer' and v_order.status <> 'pending') then
    raise exception 'Ese pedido ya estaba resuelto' using errcode = '55000';
  end if;

  v_until := public.add_plus_months(v_order.user_id, v_order.provider, p_reference, v_order.months, v_order.amount);

  update public.plan_orders
     set status = 'paid', payment_reference = p_reference, resolved_at = now()
   where id = v_order.id;
  return v_until;
end;
$$;

revoke all on function public.settle_plan_order(uuid, text) from public, anon, authenticated;
grant execute on function public.settle_plan_order(uuid, text) to service_role;

-- Anota que se devolvió un pago y quita lo que de ese periodo no se había usado cuando se pidió; los periodos que
-- venían después se adelantan. El dinero se devuelve aparte.
create or replace function public.refund_plan_payment(p_payment_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.plan_payments%rowtype;
  v_until   timestamptz;
  v_unused  interval;
begin
  select * into v_payment from public.plan_payments p where p.id = p_payment_id for update;
  if not found then
    raise exception 'No existe ese pago' using errcode = 'P0002';
  end if;

  if v_payment.refunded_at is null then
    v_unused := greatest(interval '0', v_payment.covers_until
                         - greatest(v_payment.covers_from, coalesce(v_payment.refund_requested_at, now())));
    update public.plan_payments set refunded_at = now() where id = v_payment.id;
    update public.plan_payments
       set covers_from = covers_from - v_unused, covers_until = covers_until - v_unused
     where user_id = v_payment.user_id and refunded_at is null and covers_from >= v_payment.covers_until;
    -- Nunca alarga: si ya había vencido, se queda como estaba.
    update public.users u
       set plus_until = least(u.plus_until, greatest(now(), u.plus_until - v_unused))
     where u.id = v_payment.user_id and u.plus_until is not null;
  end if;

  select u.plus_until into v_until from public.users u where u.id = v_payment.user_id;
  return v_until;
end;
$$;

revoke all on function public.refund_plan_payment(uuid) from public, anon, authenticated;
grant execute on function public.refund_plan_payment(uuid) to service_role;

select public.install_second_step_policies();
select public.install_same_owner_guards();
