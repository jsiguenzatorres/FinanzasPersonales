#!/usr/bin/env bash
# ===========================================================================
# FlowFinance — Deploy EN el VPS (compartido). No se corre a mano: lo invoca
# vps/scripts/ship.sh por SSH (`bash -s`) después de subir el código a APP_DIR/src.new.
#
# Qué hace: conserva las variables de build, reemplaza src/, construye la imagen,
# recrea el contenedor y espera a que esté "healthy". No toca nginx, certbot ni la
# base de datos (las migraciones se aplican aparte: supabase db push).
# ===========================================================================
set -euo pipefail

APP_DIR="${APP_DIR:-/home/deploy/finanzas-personales}"
GIT_REV="${GIT_REV:-desconocida}"
COMPOSE_FILE="$APP_DIR/src/vps/docker-compose.shared.yml"

cd "$APP_DIR"

[ -d src.new ] || { echo "❌ Falta $APP_DIR/src.new: corre vps/scripts/ship.sh, no este script directo."; exit 1; }
[ -f .env.production ] || { echo "❌ Falta $APP_DIR/.env.production (variables de ejecución)."; exit 1; }
[ -f src/apps/web/.env.production ] || {
  echo "❌ Falta $APP_DIR/src/apps/web/.env.production (NEXT_PUBLIC_* para el build; no está en git)."; exit 1; }

# Las NEXT_PUBLIC_* se incrustan al construir y viven solo en el servidor: pasarlas al código nuevo.
cp -p src/apps/web/.env.production src.new/apps/web/.env.production

# Si ship.sh entró como root, dejar el código con el mismo dueño que APP_DIR (p. ej. deploy).
if [ "$(id -u)" = 0 ]; then
  chown -R "$(stat -c '%U:%G' "$APP_DIR")" src.new
fi

rm -rf src.old
mv src src.old
mv src.new src

echo "🔨 Construyendo imagen ($GIT_REV)…"
if ! docker compose -f "$COMPOSE_FILE" build; then
  echo "❌ Falló el build: se restaura el código anterior; el contenedor en marcha no se tocó."
  rm -rf src
  mv src.old src
  exit 1
fi

echo "♻️  Recreando contenedor…"
docker compose -f "$COMPOSE_FILE" up -d

echo "⏳ Esperando health check…"
status="none"
for _ in $(seq 1 40); do
  cid="$(docker compose -f "$COMPOSE_FILE" ps -q web)"
  status="$(docker inspect -f '{{.State.Health.Status}}' "$cid" 2>/dev/null || echo none)"
  [ "$status" = "healthy" ] && break
  sleep 3
done

if [ "$status" != "healthy" ]; then
  echo "❌ El contenedor no quedó healthy (estado: $status). Últimas líneas del log:"
  docker compose -f "$COMPOSE_FILE" logs --tail 40 web || true
  echo "   El código anterior queda en $APP_DIR/src.old para comparar."
  exit 1
fi

rm -rf src.old
docker image prune -f --filter "until=72h" >/dev/null || true
echo "✅ Deploy completado ($GIT_REV)"
