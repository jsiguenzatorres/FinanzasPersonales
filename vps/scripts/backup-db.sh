#!/usr/bin/env bash
# Copia diaria de la base de Supabase en el VPS. Instalación y restauración: docs/respaldos.md
# El borrado de las copias viejas es otro proceso: prune-backups.sh.
#
# Lee la conexión de $BASE/.env.backup (chmod 600, solo en el servidor), con variables de libpq:
# PGHOST, PGPORT, PGUSER, PGDATABASE, PGPASSWORD. Opcional: BACKUP_ALERT_TO, correo que recibe las fallas.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/backup-common.sh"
IMAGE="${PG_IMAGE:-postgres:17}"

part=''
finish() {
  local code=$?
  [ -z "$part" ] || rm -f "$part"
  [ "$code" -eq 0 ] || alert "La copia terminó con error (código $code)"
  exit "$code"
}
trap finish EXIT

[ -r "$ENV_FILE" ] || { echo "Falta $ENV_FILE" >&2; exit 2; }
mkdir -p "$DIR"

file="$DIR/finanzas-$(date +%F).dump"
part="$file.part"

# public = datos de la app; auth = cuentas de acceso. Los recibos (Storage) no van aquí.
timeout 900 docker run --rm --env-file "$ENV_FILE" -e PGCONNECT_TIMEOUT=30 -e PGSSLMODE=require "$IMAGE" \
  pg_dump --format=custom --no-owner --schema=public --schema=auth > "$part"

# Una copia que no se puede leer, o sin las tablas principales, no reemplaza a nada.
contents="$(docker run --rm -i "$IMAGE" pg_restore --list < "$part")"
for table in 'public transactions' 'public accounts' 'auth users'; do
  grep -q "TABLE DATA $table " <<< "$contents" || { echo "La copia no trae «$table»" >&2; exit 3; }
done
mv "$part" "$file"
part=''

echo "$(date -Is) Copia lista: $file ($(du -h "$file" | cut -f1))"
