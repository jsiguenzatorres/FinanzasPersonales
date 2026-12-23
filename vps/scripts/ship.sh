#!/usr/bin/env bash
# ===========================================================================
# FlowFinance — Sube el código versionado al VPS y lo despliega allí.
# Lo usan GitHub Actions (.github/workflows/deploy.yml) y, a mano, `make deploy`.
#
# Sube `git archive HEAD` (solo lo commiteado, sin .env ni node_modules) por SSH a
# APP_DIR/src.new y ejecuta vps/scripts/deploy.sh en el servidor. No hace falta
# deploy key ni token de GitHub en el VPS.
#
# Uso:
#   VPS_TARGET=deploy@72.61.4.66 bash vps/scripts/ship.sh
#   VPS_TARGET=mi-alias-ssh      bash vps/scripts/ship.sh      # alias de ~/.ssh/config
# Opcionales: VPS_PORT (22), APP_DIR (/home/deploy/finanzas-personales)
# ===========================================================================
set -euo pipefail

: "${VPS_TARGET:?Define VPS_TARGET (usuario@host o alias SSH)}"
APP_DIR="${APP_DIR:-/home/deploy/finanzas-personales}"

SSH_OPTS=(-o BatchMode=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=40)
if [ -n "${VPS_PORT:-}" ]; then SSH_OPTS+=(-p "$VPS_PORT"); fi

cd "$(git rev-parse --show-toplevel)"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "⚠️  Hay cambios sin commit: se despliega solo lo commiteado en HEAD."
fi

REV="$(git rev-parse --short HEAD)"
echo "🚀 Subiendo $REV → $VPS_TARGET:$APP_DIR"

ssh "${SSH_OPTS[@]}" "$VPS_TARGET" "rm -rf '$APP_DIR/src.new' && mkdir -p '$APP_DIR/src.new'"
git archive --format=tar HEAD | ssh "${SSH_OPTS[@]}" "$VPS_TARGET" "tar -x -C '$APP_DIR/src.new'"

# El deploy.sh del commit (siempre con LF) viaja por stdin: así no depende de la
# carpeta que él mismo va a reemplazar ni de los saltos de línea de la copia local.
git show HEAD:vps/scripts/deploy.sh | ssh "${SSH_OPTS[@]}" "$VPS_TARGET" "APP_DIR='$APP_DIR' GIT_REV='$REV' bash -s"
