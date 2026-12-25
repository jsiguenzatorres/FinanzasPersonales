# Lo que comparten backup-db.sh y prune-backups.sh. Se carga con `source`, no se ejecuta.
BASE="${BASE:-/home/deploy/finanzas-personales}"
DIR="${BACKUP_DIR:-$BASE/respaldos}"
ENV_FILE="$BASE/.env.backup"
umask 077

# El valor de una variable de un .env, sin ejecutarlo.
read_var() { sed -n "s/^$2=//p" "$1" 2>/dev/null | tail -1 | sed -E "s/^\"(.*)\"$/\1/; s/^'(.*)'$/\1/" || true; }

# Escribe la falla en el registro y la envía a BACKUP_ALERT_TO, si está configurado.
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
    -d "{\"from\":\"$from\",\"to\":[\"$to\"],\"subject\":\"Problema con las copias de NovaCashtera\",\"text\":\"$1. Revisa el registro en el servidor.\"}" \
    || echo "$(date -Is) No se pudo enviar el aviso" >&2
}
