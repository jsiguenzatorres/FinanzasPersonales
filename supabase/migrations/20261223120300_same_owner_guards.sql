-- ===========================================================================
-- FlowFinance — Una fila no puede apuntar a datos de otro usuario
-- ===========================================================================
-- Las políticas de dueño (auth.uid() = user_id) comprueban a quién pertenece LA
-- FILA, no a quién pertenecen las filas que referencia. Un usuario podía crear,
-- por ejemplo, una transacción propia con account_id de la cuenta de otra persona
-- (el uuid no se adivina, pero tampoco hay nada que lo impida si se conoce). La
-- llave foránea solo verifica que exista.
--
-- Qué se hace: un trigger BEFORE INSERT/UPDATE que, para cada referencia a una
-- tabla estrictamente personal (cuentas, tarjetas, préstamos, deudas,
-- inversiones, suscripciones), exige que el padre sea del mismo usuario.
--   · Se ejecuta con los permisos de quien escribe: RLS ya oculta las filas
--     ajenas, así que "no visible" y "de otro usuario" se tratan igual.
--   · En UPDATE solo se revisa si la referencia CAMBIA, para no romper filas
--     existentes ni ediciones de otras columnas.
--   · Acepta también el padre del propio usuario autenticado (auth.uid()), para
--     filas compartidas en espacios colaborativos escritas por otro miembro.
--   · Las tablas que sí se comparten entre usuarios (transactions, budgets,
--     goals, trips como PADRE) quedan fuera a propósito.
--
-- install_same_owner_guards() descubre las llaves foráneas en el catálogo y es
-- idempotente: la prueba pgTAP falla si alguien agrega una FK a una tabla
-- personal sin guarda, y basta volver a ejecutar la función para cubrirla.
-- ===========================================================================

-- Tablas personales a las que se puede referenciar: nunca se comparten.
create or replace function public.same_owner_parent_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['accounts', 'credit_cards', 'loan_portfolio', 'family_loans',
               'debts', 'investments', 'subscriptions'];
$$;

-- Argumentos del trigger: 'columna:tabla_padre', uno por referencia.
create or replace function public.enforce_same_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_arg    text;
  v_col    text;
  v_parent text;
  v_new    jsonb := to_jsonb(new);
  v_old    jsonb;
  v_ref    uuid;
  v_ok     boolean;
begin
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
  end if;

  foreach v_arg in array tg_argv loop
    v_col    := split_part(v_arg, ':', 1);
    v_parent := split_part(v_arg, ':', 2);
    v_ref    := nullif(v_new ->> v_col, '')::uuid;

    if v_ref is null then
      continue;
    end if;
    if tg_op = 'UPDATE' and (v_old ->> v_col) is not distinct from (v_new ->> v_col) then
      continue;
    end if;

    execute format(
      'select exists (select 1 from public.%I p where p.id = $1 and p.user_id in ($2, $3))',
      v_parent
    )
    into v_ok
    using v_ref, (v_new ->> 'user_id')::uuid, auth.uid();

    if not v_ok then
      raise exception 'La referencia % de % no pertenece a este usuario o no existe', v_col, tg_table_name
        using errcode = '23503';
    end if;
  end loop;

  return new;
end;
$$;

comment on function public.enforce_same_owner() is
  'Trigger BEFORE INSERT/UPDATE: cada argumento "columna:tabla" debe apuntar a una fila del mismo usuario (ver install_same_owner_guards).';

create or replace function public.install_same_owner_guards()
returns text[]
language plpgsql
set search_path = ''
as $$
declare
  r           record;
  v_installed text[] := '{}';
begin
  for r in
    select c.conrelid::regclass::text as child_table,
           string_agg(quote_literal(a.attname || ':' || pc.relname), ', ' order by a.attname) as trigger_args
      from pg_constraint c
      join pg_class cc     on cc.oid = c.conrelid
      join pg_namespace cn on cn.oid = cc.relnamespace and cn.nspname = 'public'
      join pg_class pc     on pc.oid = c.confrelid
      join pg_namespace pn on pn.oid = pc.relnamespace and pn.nspname = 'public'
      join pg_attribute a  on a.attrelid = c.conrelid and a.attnum = c.conkey[1] and not a.attisdropped
     where c.contype = 'f'
       and cardinality(c.conkey) = 1
       and pc.relname = any (public.same_owner_parent_tables())
       and exists (
         select 1 from pg_attribute u
          where u.attrelid = c.conrelid
            and u.attname = 'user_id'
            and u.atttypid = 'uuid'::regtype
            and not u.attisdropped
       )
     group by c.conrelid
  loop
    execute format('drop trigger if exists trg_same_owner on %s', r.child_table);
    execute format(
      'create trigger trg_same_owner before insert or update on %s '
      'for each row execute function public.enforce_same_owner(%s)',
      r.child_table, r.trigger_args
    );
    v_installed := v_installed || r.child_table;
  end loop;

  return v_installed;
end;
$$;

comment on function public.install_same_owner_guards() is
  'Instala (o reinstala) trg_same_owner en toda tabla con user_id que tenga una FK hacia same_owner_parent_tables(). Idempotente.';

-- Solo para quien administra la base: no es algo que deba ejecutarse desde la API.
revoke all on function public.install_same_owner_guards() from public, anon, authenticated;

select public.install_same_owner_guards();
