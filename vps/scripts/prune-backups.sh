#!/usr/bin/env bash
# Borra las copias de la base con más de un mes. Corre aparte de backup-db.sh. Ver docs/respaldos.md
#
# Solo toca archivos con el nombre que pone backup-db.sh, y la edad sale de ese nombre. Si no hay una copia de los
# últimos 3 días no borra nada y avisa: si las copias dejaron de hacerse, las viejas son las únicas que quedan.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/backup-common.sh"
trap 'code=$?; [ "$code" -eq 0 ] || alert "No se borraron las copias viejas (código $code)"; exit "$code"' EXIT

limit="$(date -d '1 month ago' +%F)"
recent="$(date -d '3 days ago' +%F)"

shopt -s nullglob
old=()
newest=''
for file in "$DIR"/finanzas-[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9].dump; do
  day="$(basename "$file" .dump)"
  day="${day#finanzas-}"
  [[ "$day" > "$newest" ]] && newest="$day"
  [[ "$day" < "$limit" ]] && old+=("$file")
done

if [[ -z "$newest" || "$newest" < "$recent" ]]; then
  echo "No hay copias recientes (la última es de: ${newest:-ninguna}); no se borra nada" >&2
  exit 4
fi
[ "${#old[@]}" -eq 0 ] || rm -f -- "${old[@]}"
echo "$(date -Is) Copias borradas: ${#old[@]}. Se conservan las de $limit en adelante"
