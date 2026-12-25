#!/usr/bin/env bash
# Copia diaria de la base de Supabase en el VPS. Instalación y restauración: docs/respaldos.md
#
# Lee la conexión de $BASE/.env.backup (chmod 600, solo en el servidor), con variables de libpq:
# PGHOST, PGPORT, PGUSER, PGDATABASE, PGPASSWORD. Opcional: BACKUP_ALERT_TO, correo que recibe las fallas.
set -euo pipefail

BASE="${BASE:-/home/deploy/finanzas-personales}"
DIR="${BACKUP_DIR:-$BASE/respaldos}"
IMAGE="${PG_IMAGE:-postgres:17}"
KEEP_DAILY=14
KEEP_MONTHLY=12
ENV_FILE="$BASE/.env.backup"

umask 077
mkdir -p "$DIR/diarias" "$DIR/mensuales"

# El valor de una variable de un .env, sin ejecutarlo.
read_var() { sed -n "s/^$2=//p" "$1" 2>/dev/null | tail -1 | sed -E "s/^\"(.*)\"$/\1/; s/^'(.*)'$/\1/" || true; }

alert() {
  echo "$(date -Is) ERROR: $1" >&2
  local to key from
  to="$(read_var "$ENV_FILE" BACKUP_ALERT_TO)"
  key="$(read_var "$BASE/.env.production" RESEND_API_KEY)"
  from="$(read_var "$BASE/.env.production" EMAIL_FROM)"
  [ -n "$to" ] && [ -n "$key" ] && [ -n "$from" ] || return 0
  # La clave va por la entrada estándar: en los argumentos la vería cualquier usuario del servidor.
  printf 'header = "Authorization: Bearer %s"\n' "$key" | curl -fsS -m 20 -o /dev/null -K - \
    -H 'Content-Type: application/json' https://api.resend.com/emails \
    -d "{\"from\":\"$from\",\"to\":[\"$to\"],\"subject\":\"Falló la copia de la base de NovaCashtera\",\"text\":\"$1. Revisa el registro en el servidor.\"}" \
    || echo "$(date -Is) No se pudo enviar el aviso" >&2
}

part=''
finish() {
  local code=$?
  [ -z "$part" ] || rm -f "$part"
  [ "$code" -eq 0 ] || alert "La copia terminó con error (código $code)"
  exit "$code"
}
trap finish EXIT

[ -r "$ENV_FILE" ] || { echo "Falta $ENV_FILE" >&2; exit 2; }

today="$(date +%F)"
file="$DIR/diarias/finanzas-$today.dump"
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

monthly="$DIR/mensuales/finanzas-${today%-*}.dump"
[ -e "$monthly" ] || cp "$file" "$monthly"

# Borra solo archivos con el nombre que pone este script, y siempre deja los más nuevos.
prune() { find "$1" -maxdepth 1 -type f -name 'finanzas-*.dump' | sort -r | tail -n "+$(($2 + 1))" | xargs -r -d '\n' rm -f --; }
prune "$DIR/diarias" "$KEEP_DAILY"
prune "$DIR/mensuales" "$KEEP_MONTHLY"

echo "$(date -Is) Copia lista: $file ($(du -h "$file" | cut -f1))"
