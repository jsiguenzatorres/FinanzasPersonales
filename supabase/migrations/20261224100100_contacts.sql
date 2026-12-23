-- ===========================================================================
-- NovaCashtera — Directorio de contactos (deudores y acreedores)
-- ===========================================================================
-- Los préstamos familiares, la cartera y las deudas guardan hoy el nombre, el
-- correo y el teléfono de la otra persona como texto libre, escrito de nuevo en
-- cada formulario. Esta tabla es el «menú de favoritos» de esas personas e
-- instituciones: se registran una vez y se eligen después.
--
-- Reglas de diseño:
--   · kind: deudor (me debe), acreedor (le debo) o ambos. entity_type: persona
--     o institución.
--   · El parentesco es obligatorio para una persona que es deudora (o ambas);
--     opcional para acreedores e instituciones (pueden ser un amigo o un banco).
--   · NO se guarda documento de identidad: no hace falta para este fin y es un
--     dato sensible que no conviene almacenar.
--   · Los textos de cada préstamo (person_name, person_email, borrower_*,
--     creditor) siguen llenándose desde el contacto al elegirlo, para que el
--     portal del deudor y los recordatorios sigan funcionando sin cambios.
--   · Cambiar el correo de un contacto NO se propaga solo a los préstamos que
--     ya existen: ese correo es la llave de acceso al portal del deudor
--     (auth.jwt()->>'email' = family_loans.person_email). La app debe listar
--     los préstamos afectados y pedir confirmación antes de actualizarlos.
-- ===========================================================================

create table public.contacts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.users(id) on delete cascade,
  kind            text not null default 'debtor'
    check (kind in ('debtor', 'creditor', 'both')),
  entity_type     text not null default 'person'
    check (entity_type in ('person', 'institution')),
  full_name       text not null,
  alias           text,
  relationship_id uuid references public.catalog_items(id),
  email           text,
  phone           text,
  address         text,
  notes           text,
  is_favorite     boolean not null default false,
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint chk_contact_name    check (char_length(btrim(full_name)) between 1 and 120),
  constraint chk_contact_alias   check (alias is null or char_length(alias) <= 60),
  constraint chk_contact_email   check (email is null or email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint chk_contact_phone   check (phone is null or char_length(phone) <= 30),
  constraint chk_contact_address check (address is null or char_length(address) <= 200),
  constraint chk_contact_notes   check (notes is null or char_length(notes) <= 500),
  -- Una persona que me debe tiene que tener parentesco (familiar, amigo, vecino…).
  constraint chk_contact_relationship check (
    entity_type = 'institution'
    or kind = 'creditor'
    or relationship_id is not null
  )
);

create index idx_contacts_user
  on public.contacts (user_id, is_favorite desc, lower(full_name))
  where archived_at is null;
create index idx_contacts_email
  on public.contacts (user_id, email)
  where email is not null;

create trigger trg_contacts_updated_at
  before update on public.contacts
  for each row execute function public.set_updated_at();

-- Mismas reglas que los correos de deudores (20261223120000): minúsculas, sin espacios, NULL si queda vacío.
create or replace function public.normalize_contact_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.full_name := btrim(new.full_name);
  new.alias     := nullif(btrim(new.alias), '');
  new.email     := nullif(lower(btrim(new.email)), '');
  new.phone     := nullif(btrim(new.phone), '');
  new.address   := nullif(btrim(new.address), '');
  new.notes     := nullif(btrim(new.notes), '');
  return new;
end;
$$;

comment on function public.normalize_contact_fields() is
  'Trigger BEFORE INSERT/UPDATE en contacts: recorta los textos y deja el correo en minúsculas (NULL si queda vacío).';

create trigger trg_contacts_normalize
  before insert or update on public.contacts
  for each row execute function public.normalize_contact_fields();

-- El parentesco tiene que ser un elemento del catálogo «relationship» (misma lógica que las demás listas).
create trigger trg_catalog_kind
  before insert or update on public.contacts
  for each row execute function public.enforce_catalog_kind('relationship_id:relationship');

alter table public.contacts enable row level security;

create policy "contacts_owner" on public.contacts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

comment on table public.contacts is
  'Directorio de deudores y acreedores recurrentes (personas o instituciones). Sin documento de identidad.';
comment on column public.contacts.kind is
  'debtor = me debe · creditor = le debo · both = ambos.';

-- ─── Vínculo desde préstamos, cartera y deudas ──────────────────────────────
-- Opcional. Al borrar un contacto los textos de los préstamos se conservan.
alter table public.family_loans
  add column contact_id uuid references public.contacts(id) on delete set null;
alter table public.loan_portfolio
  add column contact_id uuid references public.contacts(id) on delete set null;
alter table public.debts
  add column contact_id uuid references public.contacts(id) on delete set null;

create index idx_family_loans_contact on public.family_loans (contact_id) where contact_id is not null;
create index idx_loan_portfolio_contact on public.loan_portfolio (contact_id) where contact_id is not null;
create index idx_debts_contact on public.debts (contact_id) where contact_id is not null;

-- ─── «Crear contactos desde mis préstamos y deudas» ─────────────────────────
-- Busca un contacto del usuario por correo (o por nombre si no hay correo); si no
-- existe lo crea. Corre con los permisos de quien llama: RLS limita todo a sus datos.
create or replace function public.contacts_find_or_create(
  p_kind  text,
  p_type  text,
  p_name  text,
  p_email text,
  p_phone text,
  p_rel   text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_name  text := left(btrim(coalesce(p_name, '')), 120);
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_rel   uuid;
  v_id    uuid;
  v_kind  text;
begin
  if v_uid is null then
    raise exception 'Sin sesión' using errcode = '28000';
  end if;
  if v_name = '' then
    return null;
  end if;
  if v_email is not null and v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    v_email := null;   -- texto libre antiguo que no es un correo: se ignora
  end if;

  select c.id, c.kind into v_id, v_kind
    from public.contacts c
   where c.user_id = v_uid
     and c.archived_at is null
     and ((v_email is not null and c.email = v_email)
          or (v_email is null and lower(btrim(c.full_name)) = lower(v_name)))
   order by c.created_at
   limit 1;

  if v_id is not null then
    if v_kind <> p_kind and v_kind <> 'both' then
      update public.contacts set kind = 'both' where id = v_id;
    end if;
    return v_id;
  end if;

  -- Parentesco: por nombre; si no coincide, «Otro» (se vuelve a crear si el usuario lo borró).
  if p_rel is not null then
    select i.id into v_rel
      from public.catalog_items i
     where i.user_id = v_uid and i.kind = 'relationship' and i.archived_at is null
       and lower(btrim(i.label)) = lower(btrim(p_rel))
     limit 1;
  end if;
  if v_rel is null then
    insert into public.catalog_items (user_id, kind, code, label, sort_order)
    values (v_uid, 'relationship', 'other', 'Otro', 13)
    on conflict do nothing;
    select i.id into v_rel
      from public.catalog_items i
     where i.user_id = v_uid and i.kind = 'relationship' and i.code = 'other'
     limit 1;
  end if;

  insert into public.contacts (user_id, kind, entity_type, full_name, email, phone, relationship_id)
  values (v_uid, p_kind, p_type, v_name, v_email, left(nullif(btrim(coalesce(p_phone, '')), ''), 30), v_rel)
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.contacts_find_or_create(text, text, text, text, text, text) is
  'Devuelve el contacto del usuario con ese correo (o nombre) o lo crea. Uso interno de create_contacts_from_existing().';

revoke all on function public.contacts_find_or_create(text, text, text, text, text, text) from public, anon;
grant execute on function public.contacts_find_or_create(text, text, text, text, text, text) to authenticated;

create or replace function public.create_contacts_from_existing()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_before integer;
  v_after  integer;
  r        record;
  v_contact uuid;
begin
  if v_uid is null then
    raise exception 'Sin sesión' using errcode = '28000';
  end if;

  perform public.ensure_my_catalogs();
  select count(*) into v_before from public.contacts where user_id = v_uid;

  -- Deudores: préstamos familiares
  for r in
    select distinct on (coalesce(person_email, lower(btrim(person_name))))
           person_name as name, person_email as email, null::text as phone, relationship as rel
      from public.family_loans
     where user_id = v_uid and contact_id is null and btrim(person_name) <> ''
     order by coalesce(person_email, lower(btrim(person_name))), created_at desc
  loop
    v_contact := public.contacts_find_or_create('debtor', 'person', r.name, r.email, r.phone, r.rel);
    if v_contact is not null then
      update public.family_loans fl
         set contact_id = v_contact
       where fl.user_id = v_uid and fl.contact_id is null
         and coalesce(fl.person_email, lower(btrim(fl.person_name))) = coalesce(r.email, lower(btrim(r.name)));
    end if;
  end loop;

  -- Deudores: cartera de préstamos
  for r in
    select distinct on (coalesce(borrower_email, lower(btrim(borrower_name))))
           borrower_name as name, borrower_email as email, borrower_phone as phone
      from public.loan_portfolio
     where user_id = v_uid and contact_id is null and deleted_at is null and btrim(borrower_name) <> ''
     order by coalesce(borrower_email, lower(btrim(borrower_name))), created_at desc
  loop
    v_contact := public.contacts_find_or_create('debtor', 'person', r.name, r.email, r.phone, null);
    if v_contact is not null then
      update public.loan_portfolio lp
         set contact_id = v_contact
       where lp.user_id = v_uid and lp.contact_id is null and lp.deleted_at is null
         and coalesce(lp.borrower_email, lower(btrim(lp.borrower_name))) = coalesce(r.email, lower(btrim(r.name)));
    end if;
  end loop;

  -- Acreedores: deudas propias (el acreedor suele ser una institución)
  for r in
    select distinct on (lower(btrim(creditor))) creditor as name
      from public.debts
     where user_id = v_uid and contact_id is null and deleted_at is null and btrim(creditor) <> ''
     order by lower(btrim(creditor)), created_at desc
  loop
    v_contact := public.contacts_find_or_create('creditor', 'institution', r.name, null, null, null);
    if v_contact is not null then
      update public.debts d
         set contact_id = v_contact
       where d.user_id = v_uid and d.contact_id is null and d.deleted_at is null
         and lower(btrim(d.creditor)) = lower(btrim(r.name));
    end if;
  end loop;

  select count(*) into v_after from public.contacts where user_id = v_uid;
  return v_after - v_before;
end;
$$;

comment on function public.create_contacts_from_existing() is
  'Crea (sin duplicar) contactos a partir de los préstamos familiares, la cartera y las deudas del usuario y los vincula. Devuelve cuántos contactos nuevos creó.';

revoke all on function public.create_contacts_from_existing() from public, anon;
grant execute on function public.create_contacts_from_existing() to authenticated;
