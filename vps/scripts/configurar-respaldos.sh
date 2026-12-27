#!/usr/bin/env bash
# Pide la contraseña de la base (sin mostrarla), comprueba la conexión y la guarda en .env.backup junto con el correo
# para avisar de fallas. La escribe el dueño del proyecto en su terminal:
#   ssh -t <servidor> "runuser -u deploy -- bash /home/deploy/finanzas-personales/src/vps/scripts/configurar-respaldos.sh"
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/backup-common.sh"
IMAGE="${PG_IMAGE:-postgres:17}"
# Pocos intentos: Supabase bloquea por un rato a quien falla muchas veces seguidas.
TRIES=3
[ -w "$ENV_FILE" ] || { echo "No puedo escribir $ENV_FILE" >&2; exit 2; }

tmp="$(mktemp "$ENV_FILE.XXXXXX")"
trap 'rm -f "$tmp"' EXIT

connected=''
for ((try = 1; try <= TRIES; try++)); do
  IFS= read -rsp 'Contraseña de la base de Supabase (no se ve al escribirla): ' pass; echo
  # Al copiar a veces se cuelan espacios o el fin de línea de Windows.
  pass="${pass//$'\r'/}"
  pass="${pass#"${pass%%[![:space:]]*}"}"
  pass="${pass%"${pass##*[![:space:]]}"}"
  [ -n "$pass" ] || { echo 'Vacía: no se cambió nada.'; exit 1; }
  if [[ "$pass" == *[[:cntrl:]]* ]]; then
    echo 'El pegado no funcionó: llegó una tecla en vez del texto. Prueba pegar con clic derecho.'
    continue
  fi
  grep -vE '^PGPASSWORD=' "$ENV_FILE" > "$tmp" || true
  # printf es del propio shell: la contraseña no aparece en la lista de procesos.
  printf 'PGPASSWORD=%s\n' "$pass" >> "$tmp"
  echo "Recibí ${#pass} caracteres. Comprobando la conexión..."
  if docker run --rm --env-file "$tmp" -e PGCONNECT_TIMEOUT=30 -e PGSSLMODE=require "$IMAGE" psql -Atc 'select 1' > /dev/null; then
    connected=1
    break
  fi
  echo 'No conectó. Si acabas de restablecerla, espera un par de minutos. Compara también los caracteres que recibí.' >&2
done
[ -n "$connected" ] || { echo 'No se cambió nada.' >&2; exit 1; }

IFS= read -rp 'Correo para avisarte si una copia falla (Enter para no cambiarlo): ' mail
if [ -n "$mail" ]; then
  rest="$(grep -vE '^BACKUP_ALERT_TO=' "$tmp" || true)"
  printf '%s\nBACKUP_ALERT_TO=%s\n' "$rest" "$mail" > "$tmp"
fi
mv "$tmp" "$ENV_FILE"
chmod 600 "$ENV_FILE"
echo 'Listo, quedó guardada. Ahora escribe «listo» en el chat.'
