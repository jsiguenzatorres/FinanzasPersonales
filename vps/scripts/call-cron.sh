#!/usr/bin/env bash
# Llama a un endpoint /api/cron/* de FlowFinance con el CRON_SECRET del .env.production.
# El secreto se pasa a curl por stdin (--config -), no queda en la lista de procesos.
# Imprime una línea con fecha, ruta, código HTTP y el inicio de la respuesta; sale con error si no fue 200.
set -u
PATH_ARG="${1:?uso: call-cron.sh /api/cron/<nombre>}"
case "$PATH_ARG" in /api/cron/*) ;; *) echo "ruta no permitida: $PATH_ARG"; exit 2;; esac
APP=/home/deploy/finanzas-personales
BASE="${CRON_BASE:-http://127.0.0.1:3005}"
SECRET=$(grep -E '^CRON_SECRET=' "$APP/.env.production" | tail -1 | cut -d= -f2- | tr -d "\r\"'")
[ -n "$SECRET" ] || { echo "$(date -u +%FT%TZ) $PATH_ARG ERROR: CRON_SECRET vacío"; exit 1; }
OUT=$(mktemp); trap 'rm -f "$OUT"' EXIT
CODE=$(printf 'header = "Authorization: Bearer %s"\n' "$SECRET" | curl -sS --max-time 90 --config - -o "$OUT" -w '%{http_code}' "$BASE$PATH_ARG" 2>&1) || true
echo "$(date -u +%FT%TZ) $PATH_ARG HTTP $CODE $(head -c 300 "$OUT" | tr '\n' ' ')"
[ "$CODE" = 200 ]
