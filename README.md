# NovaCashtera

> Antes **FlowFinance**: el código, los paquetes (`@flowfinance/*`) y el repositorio conservan ese nombre interno; lo que ve el usuario ya es NovaCashtera.
> Identidad (logo, eslogan, colores): [`docs/marketing`](docs/marketing/README.md).

> Plataforma de finanzas personales para LATAM. Lanzamiento **El Salvador** (USD), expansión a 5 países en Fase 3.
> 20 módulos · Asistente IA "FINN" con Gemini · Web PWA primero, móvil React Native después.

---

## Stack técnico

| Capa | Tecnología |
|---|---|
| **Frontend web** | Next.js 15 (App Router) · React 19 · Tailwind + shadcn/ui · Zustand · React Query · Recharts |
| **Móvil (Fase 2)** | React Native + Expo · SQLite offline · Expo Notifications |
| **Backend** | Supabase (Postgres + Auth + RLS + Storage + Edge Functions + Realtime) |
| **IA / FINN** | Gemini 2.5 Flash (conversación, multimodal) + Flash-Lite (clasificación) |
| **Hosting** | Hostinger VPS (Docker + Nginx + Let's Encrypt) desde día 1 |
| **Pagos** | Stripe (USD + MXN cuando expandamos) |
| **Email** | Resend |
| **Telemetría** | PostHog · Sentry |

---

## Estructura del monorepo

```
flowfinance/
├── apps/
│   └── web/                    Next.js 15 app principal
├── packages/
│   ├── shared/                 Zod schemas, types, utils (sv-payroll, money)
│   ├── ui/                     Design system shadcn + tokens FlowFinance
│   └── finn/                   Cliente Gemini + prompts versionados
├── supabase/
│   ├── migrations/             23 archivos SQL (39 tablas + RLS + triggers)
│   ├── functions/              Edge Functions (Deno) — se llenan en Fase 0.7
│   └── config.toml
├── vps/                        Docker + Nginx + scripts deploy
│   ├── Dockerfile
│   ├── docker-compose.yml          Servidor dedicado (nginx + certbot propios)
│   ├── docker-compose.shared.yml   VPS compartido (solo la web, detrás del nginx del host)
│   ├── nginx/
│   └── scripts/
│       ├── bootstrap-vps.sh    Setup de un servidor DEDICADO nuevo (no usar en un VPS compartido)
│       ├── ship.sh             Sube el commit al VPS por SSH y lo despliega (Actions / make deploy)
│       └── deploy.sh           Corre en el VPS: construye, recrea el contenedor y espera health
├── docs/
│   ├── schema/                 SCHEMA-COMPLETO.md (v1.1 aprobado)
│   └── modules/                Specs por módulo (MOD-00 listo)
├── .github/workflows/          CI + deploy
├── flowfinance-maestro-completo-1.html    Doc de producto fuente (20 módulos)
├── PLAN-DE-TRABAJO.md          Plan de 4 fases — fuente operativa
└── package.json                pnpm + Turborepo
```

---

## Setup local

### Prerrequisitos
- Node.js 22 (`.nvmrc` incluido)
- pnpm 9.12+
- Docker Desktop (opcional, para Supabase local)
- Supabase CLI: `npm i -g supabase`

### Pasos
```bash
# 1. Instalar deps
pnpm install

# 2. Copiar env
cp .env.example .env.local
# editar .env.local con tus claves Supabase + Gemini

# 3. Levantar Supabase local (opcional)
pnpm db:start
pnpm db:push          # aplica las 23 migraciones

# 4. Dev server
pnpm dev              # arranca apps/web en http://localhost:3000
```

---

## Comandos clave

| Comando | Acción |
|---|---|
| `pnpm dev` | Levanta el dev server (web) |
| `pnpm build` | Build de producción (todos los workspaces) |
| `pnpm lint` | ESLint en todo |
| `pnpm typecheck` | TypeScript en todo |
| `pnpm test` | Vitest |
| `pnpm test:e2e` | Playwright |
| `pnpm format` | Prettier write |
| `pnpm db:push` | Aplica migraciones SQL al Supabase enlazado |
| `pnpm db:reset` | Reinicia Supabase local + reaplica todo |
| `pnpm db:types` | Genera tipos TS desde el schema actual |
| `pnpm docker:build` | Build de imagen Docker para deploy |
| `pnpm deploy:prod` | Deploy a mano al VPS (`VPS_TARGET=usuario@host`; normalmente lo hace GitHub Actions) |

---

## Deploy a producción (Hostinger VPS compartido)

Producción: https://finanzaspersonales.ianovatechsystems.com — contenedor `finanzaspersonales-web`
en `127.0.0.1:3005`, detrás del nginx del host (que ya sirve otros sitios), en `/home/deploy/finanzas-personales`.

### Setup inicial (una sola vez; ya hecho en producción)
1. Carpeta `/home/deploy/finanzas-personales`, con dueño `deploy` (miembro del grupo `docker`).
2. `.env.production` en esa carpeta (variables de ejecución, `chmod 600`) y `src/apps/web/.env.production`
   solo con las `NEXT_PUBLIC_*` (Next las incrusta al construir; no están en git). Si cambian, hay que redesplegar.
3. Sitio nginx con `proxy_pass http://127.0.0.1:3005`; `nginx -t` antes de recargar; `certbot --nginx -d <dominio>`.
4. Primer deploy: `VPS_TARGET=deploy@<ip> bash vps/scripts/ship.sh`.

> En un VPS compartido **no** usar `vps/docker-compose.yml` ni `bootstrap-vps.sh`: traen su propio nginx
> en los puertos 80/443 y el script desactiva el acceso de root y por contraseña y activa un firewall.
> Son para un servidor dedicado nuevo.

### Deploy continuo
Cada push a `main` (que no toque solo `docs/` o `.md`) dispara `.github/workflows/deploy.yml`:
1. `vps/scripts/ship.sh` sube `git archive HEAD` por SSH (sin deploy key ni token de GitHub en el VPS).
2. `vps/scripts/deploy.sh` corre en el VPS: conserva las variables de build, construye la imagen,
   recrea el contenedor y espera a que esté `healthy`. Si el build falla, el contenedor en marcha no se toca.
3. Notificación de release a Sentry (si hay token).

No aplica migraciones ni toca nginx: las migraciones van aparte (`supabase db push`).

### Secrets en GitHub Actions
- `VPS_HOST`, `VPS_USER` (`deploy`), `VPS_SSH_KEY` (llave privada dedicada para Actions; su `.pub` va en
  `authorized_keys` del usuario `deploy`) y, si no es el 22, `VPS_PORT`.
- Opcionales: `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`.
- Sin `VPS_HOST`/`VPS_USER`/`VPS_SSH_KEY` el workflow se omite con un aviso en lugar de fallar.

### Deploy a mano
```bash
VPS_TARGET=deploy@72.61.4.66 make deploy      # o un alias de ~/.ssh/config; solo sube lo commiteado (HEAD)
```

### Recordatorios de cobro (cron en el VPS)
Los correos de recordatorio de cobro (`/api/cron/loan-reminders`) los dispara un cron **del servidor**, no
`apps/web/vercel.json`: el crontab del usuario `deploy` llama una vez al día al endpoint con el `CRON_SECRET`.

- **Qué envía:** aviso 3 y 2 días antes del vencimiento y, desde el vencimiento, cada 5 días; solo para préstamos con
  recordatorios activados y correo guardado (reglas en `apps/web/src/lib/reminders/eligibility.ts`). El dueño del
  préstamo va en copia oculta. Un envío fallido cuenta como disparo: no se reintenta hasta la siguiente ventana.
- **Correo:** Resend. `RESEND_API_KEY` y `EMAIL_FROM` van en el `.env.production` del servidor, y el remitente tiene
  que ser de un dominio **verificado** en Resend. Son variables de ejecución: tras cambiarlas basta
  `docker compose -f src/vps/docker-compose.shared.yml up -d --force-recreate --no-build web` (sin recompilar).
- **Script:** `vps/scripts/call-cron.sh <ruta>` lee el `CRON_SECRET` del `.env.production`, llama a
  `http://127.0.0.1:3005<ruta>` pasando el secreto por stdin (no queda en la lista de procesos) e imprime una línea con
  fecha, ruta, código HTTP y resultado. No viaja con el deploy: vive en `/home/deploy/finanzas-personales/cron/`, fuera
  de `src/` (que cada deploy reemplaza).
- **Comprobar:** `tail /home/deploy/cron-finanzas-loan-reminders.log` debe mostrar
  `HTTP 200 {"evaluated":N,"sent":N,"failed":N,"skipped":N}`. Sin el secreto el endpoint responde 401.
- **Otros endpoints:** `/api/cron/cleanup-orphaned-files` (08:00 UTC en `vercel.json`) no está programado; para
  activarlo, una línea más en el crontab con su ruta y hora.

Instalar o actualizar el script (desde este repo; `git show` garantiza finales de línea LF):
```bash
git show HEAD:vps/scripts/call-cron.sh | ssh <alias-o-deploy@host> 'D=/home/deploy/finanzas-personales/cron; mkdir -p $D && chown deploy:deploy $D && cat > $D/call-cron.sh && chown deploy:deploy $D/call-cron.sh && chmod 750 $D/call-cron.sh'
```

Entrada del crontab del usuario `deploy` (`crontab -e`, sin tocar las demás líneas). 14:00 UTC = 8:00 a. m. en El Salvador:
```cron
0 14 * * * /home/deploy/finanzas-personales/cron/call-cron.sh /api/cron/loan-reminders >> /home/deploy/cron-finanzas-loan-reminders.log 2>&1
```

---

## App instalable (PWA) en celular y tablet

NovaCashtera se instala como app desde el navegador, sin tienda de apps (requiere HTTPS, que producción ya tiene).

| Dispositivo | Cómo se instala |
|---|---|
| Android (Chrome, Edge, Samsung Internet) | Desde la segunda visita aparece una invitación dentro de `/app` con el botón **Instalar**. También en **Perfil → Instalar la app**, o menú ⋮ → *Instalar app*. |
| iPhone / iPad (Safari) | iOS no tiene aviso automático: la invitación y **Perfil** muestran los pasos **Compartir → Añadir a pantalla de inicio**. |
| Escritorio (Chrome, Edge) | Ícono de instalar en la barra de direcciones, o **Perfil → Instalar la app**. |

La invitación se muestra una vez cada 14 días (si la cierran con «Ahora no») y nunca si la app ya está instalada.

**Piezas** (todo en `apps/web`):
- `src/app/manifest.ts` — nombre, colores, íconos y atajos (Gasto, MiCartera, Préstamos). Sin `orientation`: la tablet puede girar.
- `public/sw.js` — service worker mínimo. **No guarda datos financieros ni respuestas de API**; solo cachea `public/offline.html`,
  la pantalla «Sin conexión» autocontenida (sin CSS/JS externos, porque justo no hay red para bajarlos).
  Si cambias `offline.html`, sube la versión de `CACHE_NAME` en `sw.js`.
- `public/icons/*` — íconos de la marca, generados desde `docs/marketing/logos` con
  `node apps/web/scripts/generate-pwa-icons.mjs` (los PNG se commitean; no se regeneran en cada build).
- `src/lib/pwa/install.ts` (+ tests) — lógica pura de cuándo invitar. `src/components/pwa/*` — proveedor del evento
  `beforeinstallprompt`, banner y tarjeta de Perfil.

**Probarlo:** hay que usar un build de producción (`next build` + `next start`). En `next dev` Next 15 coloca
`<link rel="manifest">` dentro del `<body>` y Chrome no lo detecta, así que parece «no instalable» aunque en producción sí lo es.
En Chrome: DevTools → Application → Manifest muestra los errores de instalabilidad.

---

## Documentos vivos

| Doc | Propósito |
|---|---|
| [`PLAN-DE-TRABAJO.md`](./PLAN-DE-TRABAJO.md) | Fases, módulos, decisiones técnicas |
| [`docs/schema/SCHEMA-COMPLETO.md`](./docs/schema/SCHEMA-COMPLETO.md) | Schema PostgreSQL (39 tablas, v1.1 aprobado) |
| [`docs/modules/mod-00-ingresos.md`](./docs/modules/mod-00-ingresos.md) | Spec MOD-00 Ingresos (v1.0 aprobada) |
| [`supabase/README.md`](./supabase/README.md) | Guía de migraciones SQL |
| [`flowfinance-maestro-completo-1.html`](./flowfinance-maestro-completo-1.html) | Doc de producto v4.0 — 20 módulos |

---

## Estado actual (2026-06-30)

- ✅ Fase 0.1 — Monorepo + configs + Docker + CI/CD listos para ejecutar
- ✅ Fase 0.2 — Schema completo (39 tablas) en 23 migraciones SQL
- ✅ Spec MOD-00 Ingresos aprobada
- ⏳ Pendiente accesos: dominio, VPS Hostinger, API key Gemini, proyectos Supabase
- ⏳ Próximo: spec MOD-02 Cuentas Bancarias

---

## Licencia
Proprietary — NovaCashtera © 2026
