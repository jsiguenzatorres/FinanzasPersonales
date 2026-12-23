-- ===========================================================================
-- NovaCashtera — Bancos, categoría de destino y modalidad de entrega como catálogos
-- ===========================================================================
-- Conecta las tablas que hoy guardan estos valores como texto con catalog_items:
--   accounts.bank_name / credit_cards.bank_name      → bank_id        (catálogo «bank»)
--   family_loans.category                            → category_id    (catálogo «loan_category»)
--   family_loans.delivery_method                     → delivery_mode_id (catálogo «loan_delivery_mode»)
--
-- Estrategia «expandir» (sin romper nada): las columnas de texto SE QUEDAN y
-- siguen llenas, porque las pantallas, el portal del deudor, los recordatorios y
-- los reportes las leen. Las columnas nuevas son opcionales y un trigger
-- mantiene ambas sincronizadas en los dos sentidos:
--   · si se elige un elemento del catálogo (id), el texto se copia de su nombre;
--   · si solo se escribe el texto (código antiguo), se busca el elemento por
--     nombre y se enlaza. Así esta migración puede aplicarse ANTES de publicar
--     la versión nueva de la app sin que la versión actual deje de funcionar.
--   · si el usuario renombra un elemento, el texto de todo lo que lo usa se
--     actualiza (el id manda, el texto es una copia).
-- ===========================================================================

alter table public.accounts
  add column bank_id uuid references public.catalog_items(id);
alter table public.credit_cards
  add column bank_id uuid references public.catalog_items(id);
alter table public.family_loans
  add column category_id      uuid references public.catalog_items(id),
  add column delivery_mode_id uuid references public.catalog_items(id);

create index idx_accounts_bank on public.accounts (bank_id) where bank_id is not null;
create index idx_credit_cards_bank on public.credit_cards (bank_id) where bank_id is not null;
create index idx_family_loans_category on public.family_loans (category_id) where category_id is not null;
create index idx_family_loans_delivery_mode on public.family_loans (delivery_mode_id) where delivery_mode_id is not null;

-- ─── Datos existentes ───────────────────────────────────────────────────────
-- 1) Bancos escritos a mano que no están en la lista sembrada pasan a ser bancos propios.
insert into public.catalog_items (user_id, kind, label, sort_order)
select distinct on (b.user_id, lower(btrim(b.bank_name)))
       b.user_id, 'bank', left(btrim(b.bank_name), 60), 1000
  from (select user_id, bank_name from public.accounts
         where bank_name is not null and btrim(bank_name) <> ''
        union all
        select user_id, bank_name from public.credit_cards
         where btrim(bank_name) <> '') b
 where not exists (
         select 1 from public.catalog_items c
          where c.user_id = b.user_id and c.kind = 'bank' and c.archived_at is null
            and lower(btrim(c.label)) = lower(btrim(b.bank_name)))
 order by b.user_id, lower(btrim(b.bank_name)), b.bank_name
on conflict do nothing;

-- 2) Enlazar por nombre.
update public.accounts a
   set bank_id = c.id
  from public.catalog_items c
 where c.user_id = a.user_id and c.kind = 'bank' and c.archived_at is null
   and a.bank_name is not null
   and lower(btrim(c.label)) = lower(btrim(a.bank_name));

update public.credit_cards cc
   set bank_id = c.id
  from public.catalog_items c
 where c.user_id = cc.user_id and c.kind = 'bank' and c.archived_at is null
   and lower(btrim(c.label)) = lower(btrim(cc.bank_name));

-- 3) Categoría de destino de los préstamos: las que no coinciden con la lista sembrada se crean como propias.
insert into public.catalog_items (user_id, kind, label, sort_order)
select distinct on (l.user_id, lower(btrim(l.category)))
       l.user_id, 'loan_category', left(btrim(l.category), 60), 1000
  from public.family_loans l
 where l.category is not null and btrim(l.category) <> ''
   and not exists (
         select 1 from public.catalog_items c
          where c.user_id = l.user_id and c.kind = 'loan_category' and c.archived_at is null
            and lower(btrim(c.label)) = lower(btrim(l.category)))
 order by l.user_id, lower(btrim(l.category)), l.category
on conflict do nothing;

update public.family_loans l
   set category_id = c.id
  from public.catalog_items c
 where c.user_id = l.user_id and c.kind = 'loan_category' and c.archived_at is null
   and l.category is not null
   and lower(btrim(c.label)) = lower(btrim(l.category));

-- 4) Modalidad de entrega: el código sembrado coincide con el valor interno.
update public.family_loans l
   set delivery_mode_id = c.id
  from public.catalog_items c
 where c.user_id = l.user_id and c.kind = 'loan_delivery_mode' and c.code = l.delivery_method;

-- ─── Sincronización texto ⇄ catálogo ─────────────────────────────────────────

-- Bancos (accounts y credit_cards tienen las mismas dos columnas).
create or replace function public.sync_bank_name()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old_id   uuid;
  v_old_name text;
  v_label    text;
begin
  if tg_op = 'UPDATE' then
    v_old_id   := old.bank_id;
    v_old_name := old.bank_name;
  end if;

  if new.bank_id is not null and new.bank_id is distinct from v_old_id then
    -- Se eligió un elemento del catálogo: el texto es copia de su nombre.
    select c.label into v_label from public.catalog_items c where c.id = new.bank_id;
    if v_label is not null then
      new.bank_name := v_label;
    end if;
  elsif new.bank_name is distinct from v_old_name and new.bank_id is not distinct from v_old_id then
    -- Solo cambió el texto (código antiguo, o el renombrado de un elemento): se vuelve a
    -- enlazar por nombre, salvo que el elemento ya enlazado tenga justo ese nombre.
    if new.bank_id is null or not exists (
         select 1 from public.catalog_items c
          where c.id = new.bank_id and lower(btrim(c.label)) = lower(btrim(new.bank_name))) then
      new.bank_id := (
        select c.id from public.catalog_items c
         where c.user_id = new.user_id and c.kind = 'bank' and c.archived_at is null
           and lower(btrim(c.label)) = lower(btrim(new.bank_name))
         limit 1);
    end if;
  end if;
  return new;
end;
$$;

comment on function public.sync_bank_name() is
  'Trigger BEFORE INSERT/UPDATE en accounts y credit_cards: mantiene bank_name (texto) y bank_id (catálogo) coherentes.';

create trigger trg_accounts_sync_bank
  before insert or update on public.accounts
  for each row execute function public.sync_bank_name();
create trigger trg_credit_cards_sync_bank
  before insert or update on public.credit_cards
  for each row execute function public.sync_bank_name();

-- Categoría de destino y modalidad de entrega de los préstamos familiares.
create or replace function public.sync_family_loan_catalogs()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old_cat_id   uuid;
  v_old_cat      text;
  v_old_mode_id  uuid;
  v_old_method   text;
  v_label        text;
  v_behavior     text;
begin
  if tg_op = 'UPDATE' then
    v_old_cat_id  := old.category_id;
    v_old_cat     := old.category;
    v_old_mode_id := old.delivery_mode_id;
    v_old_method  := old.delivery_method;
  end if;

  -- Categoría de destino
  if new.category_id is not null and new.category_id is distinct from v_old_cat_id then
    select c.label into v_label from public.catalog_items c where c.id = new.category_id;
    if v_label is not null then
      new.category := v_label;
    end if;
  elsif new.category is distinct from v_old_cat and new.category_id is not distinct from v_old_cat_id then
    if new.category_id is null or not exists (
         select 1 from public.catalog_items c
          where c.id = new.category_id and lower(btrim(c.label)) = lower(btrim(new.category))) then
      new.category_id := (
        select c.id from public.catalog_items c
         where c.user_id = new.user_id and c.kind = 'loan_category' and c.archived_at is null
           and lower(btrim(c.label)) = lower(btrim(new.category))
         limit 1);
    end if;
  end if;

  -- Modalidad de entrega: el valor interno (delivery_method) sale del elemento elegido.
  if new.delivery_mode_id is not null and new.delivery_mode_id is distinct from v_old_mode_id then
    select c.behavior into v_behavior from public.catalog_items c where c.id = new.delivery_mode_id;
    if v_behavior is null then
      raise exception 'La modalidad de entrega elegida no existe o no es tuya'
        using errcode = '23503';
    end if;
    if new.delivery_method is not null and new.delivery_method is distinct from v_old_method
       and new.delivery_method <> v_behavior then
      raise exception 'delivery_method (%) no coincide con la modalidad elegida (%)', new.delivery_method, v_behavior
        using errcode = '23514';
    end if;
    new.delivery_method := v_behavior;
  elsif new.delivery_method is distinct from v_old_method and new.delivery_mode_id is not distinct from v_old_mode_id then
    new.delivery_mode_id := (
      select c.id from public.catalog_items c
       where c.user_id = new.user_id and c.kind = 'loan_delivery_mode' and c.code = new.delivery_method
       limit 1);
  end if;

  return new;
end;
$$;

comment on function public.sync_family_loan_catalogs() is
  'Trigger BEFORE INSERT/UPDATE en family_loans: category/category_id y delivery_method/delivery_mode_id siempre coherentes; delivery_method (valor interno) se toma de la modalidad elegida.';

create trigger trg_family_loans_sync_catalogs
  before insert or update on public.family_loans
  for each row execute function public.sync_family_loan_catalogs();

-- Tipo de elemento correcto en cada referencia.
create trigger trg_catalog_kind
  before insert or update on public.accounts
  for each row execute function public.enforce_catalog_kind('bank_id:bank');
create trigger trg_catalog_kind
  before insert or update on public.credit_cards
  for each row execute function public.enforce_catalog_kind('bank_id:bank');
create trigger trg_catalog_kind
  before insert or update on public.family_loans
  for each row execute function public.enforce_catalog_kind(
    'category_id:loan_category', 'delivery_mode_id:loan_delivery_mode');

-- ─── Renombrar un elemento actualiza el texto de todo lo que lo usa ──────────
create or replace function public.catalog_items_propagate_rename()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.label is not distinct from old.label then
    return new;
  end if;

  if new.kind = 'bank' then
    update public.accounts     set bank_name = new.label where bank_id = new.id;
    update public.credit_cards set bank_name = new.label where bank_id = new.id;
  elsif new.kind = 'loan_category' then
    update public.family_loans set category = new.label where category_id = new.id;
  end if;
  -- loan_delivery_mode, income_type y relationship se muestran uniendo con catalog_items: no hay copia que actualizar.
  return new;
end;
$$;

comment on function public.catalog_items_propagate_rename() is
  'Trigger AFTER UPDATE OF label en catalog_items: copia el nuevo nombre a las columnas de texto que lo repiten (bancos, categoría de destino).';

create trigger trg_catalog_items_rename
  after update of label on public.catalog_items
  for each row execute function public.catalog_items_propagate_rename();
