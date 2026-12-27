#!/usr/bin/env bash
# Pide la contraseña de la base (sin mostrarla) y el correo para avisar de fallas, comprueba la conexión y los
# guarda en .env.backup. La escribe el dueño del proyecto en su terminal:
#   ssh -t <servidor> "runuser -u deploy -- bash /home/deploy/finanzas-personales/src/vps/scripts/configurar-respaldos.sh"
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/backup-common.sh"
IMAGE="${PG_IMAGE:-postgres:17}"
[ -w "$ENV_FILE" ] || { echo "No puedo escribir $ENV_FILE" >&2; exit 2; }

IFS= read -rsp 'Contraseña de la base de Supabase (no se ve al escribirla): ' pass; echo
[ -n "$pass" ] || { echo 'Vacía: no se cambió nada.'; exit 1; }
IFS= read -rp 'Correo para avisarte si una copia falla (Enter para no cambiarlo): ' mail

tmp="$(mktemp "$ENV_FILE.XXXXXX")"
trap 'rm -f "$tmp"' EXIT
drop='^PGPASSWORD='
[ -z "$mail" ] || drop='^(PGPASSWORD|BACKUP_ALERT_TO)='
grep -vE "$drop" "$ENV_FILE" > "$tmp" || true
# printf es del propio shell: la contraseña no aparece en la lista de procesos.
printf 'PGPASSWORD=%s\n' "$pass" >> "$tmp"
[ -z "$mail" ] || printf 'BACKUP_ALERT_TO=%s\n' "$mail" >> "$tmp"

echo 'Comprobando la conexión...'
if ! docker run --rm --env-file "$tmp" -e PGCONNECT_TIMEOUT=30 -e PGSSLMODE=require "$IMAGE" psql -Atc 'select 1' > /dev/null; then
  echo 'No conectó: revisa la contraseña. No se cambió nada.' >&2
  exit 1
fi
mv "$tmp" "$ENV_FILE"
chmod 600 "$ENV_FILE"
echo 'Listo, quedó guardada. Ahora escribe «listo» en el chat.'
