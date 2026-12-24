import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { ContactEntityType, ContactKind, ContactOption } from '@flowfinance/shared/schemas';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { contactServes, selectableContacts, type ContactRole } from './rules';

type Client = SupabaseClient<Database>;

const COLUMNS =
  'id, kind, entity_type, full_name, alias, relationship_id, email, phone, address, notes, is_favorite, archived_at';

export interface ContactRow {
  id: string;
  kind: ContactKind;
  entity_type: ContactEntityType;
  full_name: string;
  alias: string | null;
  relationship_id: string | null;
  /** Nombre del parentesco (del catálogo), no su id. */
  relationship: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  is_favorite: boolean;
  archived_at: string | null;
}

type DbRow = Omit<ContactRow, 'relationship' | 'kind' | 'entity_type'> & {
  kind: string;
  entity_type: string;
};

/** Une el nombre del parentesco al contacto. Los valores de `kind` y `entity_type` ya los limita la base. */
export function toRow(row: DbRow, relationshipLabel: string | null): ContactRow {
  return {
    ...row,
    kind: row.kind as ContactKind,
    entity_type: row.entity_type as ContactEntityType,
    relationship: relationshipLabel,
  };
}

export function toOption(row: ContactRow): ContactOption {
  return {
    id: row.id,
    name: row.full_name,
    alias: row.alias,
    email: row.email,
    phone: row.phone,
    relationship: row.relationship,
    kind: row.kind,
    entityType: row.entity_type,
    favorite: row.is_favorite,
  };
}

/** Todos los contactos del usuario (también los archivados), con el nombre de su parentesco. RLS limita a los propios. */
export async function listContacts(supabase: Client): Promise<ContactRow[]> {
  const [{ data }, relationships] = await Promise.all([
    supabase.from('contacts').select(COLUMNS),
    listCatalogRows(supabase, 'relationship'),
  ]);
  const labels = new Map(relationships.map((r) => [r.id, r.label]));
  return (data ?? []).map((row) =>
    toRow(row, row.relationship_id ? (labels.get(row.relationship_id) ?? null) : null),
  );
}

/** Un contacto por id, o null si no existe o no es del usuario. */
export async function getContact(supabase: Client, id: string): Promise<ContactRow | null> {
  const { data } = await supabase.from('contacts').select(COLUMNS).eq('id', id).maybeSingle();
  if (!data) return null;
  let label: string | null = null;
  if (data.relationship_id) {
    const { data: item } = await supabase
      .from('catalog_items')
      .select('label')
      .eq('id', data.relationship_id)
      .maybeSingle();
    label = item?.label ?? null;
  }
  return toRow(data, label);
}

/** Lo que se ofrece en un formulario: contactos activos que sirven para el rol, favoritos primero. */
export async function fetchContactOptions(
  supabase: Client,
  role: ContactRole,
  currentId?: string | null,
): Promise<ContactOption[]> {
  return selectableContacts(await listContacts(supabase), role, currentId).map(toOption);
}

export interface ResolvedContact {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  relationship: string | null;
}

/**
 * Un contacto por id para un formulario, solo si es del usuario (RLS), está activo y sirve para el rol (un deudor
 * no se ofrece como acreedor de una deuda). De aquí salen los textos del préstamo o la deuda.
 *
 * Al editar, `currentId` es el contacto que el registro ya tenía: se acepta aunque se haya archivado o cambiado de
 * rol después, para que guardar el formulario sin tocar ese campo no falle (igual que las categorías y los créditos).
 */
export async function resolveContact(
  supabase: Client,
  id: string,
  role: ContactRole,
  currentId?: string | null,
): Promise<ResolvedContact | null> {
  const row = await getContact(supabase, id);
  if (!row) return null;
  if (row.id !== currentId && (row.archived_at || !contactServes(row.kind, role))) return null;
  return {
    id: row.id,
    name: row.full_name,
    email: row.email,
    phone: row.phone,
    relationship: row.relationship,
  };
}
