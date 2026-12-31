# FlowFinance — Plan de Trabajo Completo

> **Stack confirmado:** Supabase (BDD + Auth + Storage + Edge Functions) · Hostinger VPS (cómputo pesado y jobs) · Gemini 2.5 Flash / Flash-Lite (asistente FINN, OCR, ML conversacional) · Next.js 15 (web) · React Native + Expo (móvil, Fase 2)
>
> **Doc de producto fuente:** `flowfinance-maestro-completo-1.html` (20 módulos)
> **País de lanzamiento:** El Salvador (USD nativo). LATAM (MX/GT/HN/CO/AR/ES/BR) en Fase 3.
> **Última actualización:** 2026-07-09

---

## Cambios estratégicos respecto al doc maestro

1. **Gemini 2.5 Flash** reemplaza a Claude API en todo FINN, OCR, dictado y categorización ML conversacional.
   - **Gemini 2.5 Flash-Lite** para tareas simples (clasificación de transacciones, daily brief breve).
   - **Gemini 2.5 Flash** para conversación, análisis, simulador y multimodal (recibos).
2. **Sin Open Banking en MVP.** Entrada manual + importación CSV/Excel + OCR de recibos (Gemini Vision). Belvo se integra en Fase 2.
3. **Web primero, móvil después.** PWA instalable con `next-pwa` cubre el 80% del valor. React Native llega en Fase 2.
4. **Sin FastAPI/Celery en MVP.** Supabase Edge Functions (Deno) + `pg_cron` + Realtime cubren MVP completo. El VPS Hostinger entra cuando necesitemos ML pesado (Fase 2).
5. **MVP reducido a 7 módulos** (vs. 9 propuestos): MOD-00, 01, 02, 03, 04, 15, 17. MOD-08 FINN entra al final del MVP en versión básica.
6. **Schema completo (~28 tablas) desde Fase 0.** Migrar schema con datos reales es brutalmente costoso.
7. **Solo México en MVP.** Catálogo fiscal, formato de fechas/moneda, validaciones RFC.

---

## Estructura del repositorio (decisión arquitectónica)

```
flowfinance/
├── apps/
│   ├── web/                    # Next.js 15 (App Router)
│   └── mobile/                 # React Native + Expo (Fase 2)
├── packages/
│   ├── ui/                     # shadcn/ui + tema FlowFinance
│   ├── shared/                 # tipos TS, schemas Zod, utilidades
│   └── finn/                   # cliente Gemini + prompts + tools
├── supabase/
│   ├── migrations/             # SQL versionado
│   ├── functions/              # Edge Functions (Deno)
│   ├── seed.sql
│   └── policies/               # RLS por tabla
├── vps/                        # Fase 2: FastAPI + Docker compose
│   ├── api/
│   ├── workers/
│   └── docker-compose.yml
└── docs/                       # specs técnicas por módulo
```

Monorepo con **pnpm workspaces** + **Turborepo**.

---

# FASE 0 — Cimientos (Semanas 1-3)

> **Objetivo:** todo lo que no se ve pero sin lo cual no se puede construir nada.

## 0.1 Setup de infraestructura (Semana 1)
- [ ] Crear repo Git (GitHub privado) + monorepo con pnpm + Turborepo
- [ ] Proyecto Supabase: `flowfinance-dev` y `flowfinance-prod`
- [ ] Configurar Supabase CLI local + migraciones versionadas
- [ ] **VPS Hostinger (deploy desde día 1):**
  - Ubuntu 24.04 LTS
  - Docker + Docker Compose
  - Nginx reverse proxy
  - Let's Encrypt (certbot) con renovación automática
  - UFW firewall (solo 22, 80, 443)
  - Fail2ban
  - Usuario non-root con sudo, deshabilitar login root, SSH key only
  - Dominio `flowfinance.app` apuntando al VPS (A record)
  - Subdominios: `app.flowfinance.app` (web), `api.flowfinance.app` (Fase 2)
- [ ] Cuenta Google AI Studio + API key Gemini (variable de entorno, NUNCA en repo)
- [ ] Cuenta de comercio en Wompi El Salvador, cuando se vaya a cobrar
- [ ] Cuenta Resend (emails transaccionales)
- [ ] GitHub Actions:
  - Lint + test + build en cada PR
  - Deploy a VPS vía SSH al hacer merge a `main`
  - Secrets en GitHub Actions: `VPS_SSH_KEY`, `VPS_HOST`, `SUPABASE_SERVICE_KEY`, `GEMINI_API_KEY`
- [ ] **Pipeline de deploy:** GitHub Actions build → `docker build` → push imagen a GHCR → SSH al VPS → `docker compose pull && up -d` → health check
- [ ] Next.js corriendo en VPS:
  - Build modo `standalone` (Next.js 15)
  - Imagen Docker basada en `node:22-alpine`
  - Variables de entorno desde `.env` montado vía volumen o Docker secrets
  - PM2 NO necesario si usamos Docker (Docker maneja restart)

## 0.2 Schema completo de base de datos (Semana 1-2)
Diseñar y migrar **las 28 tablas** del sistema completo. Aunque solo se usen 12 en MVP, el schema debe contemplar el resto para evitar migraciones destructivas después.

**Tablas core (12):**
`users`, `accounts`, `categories`, `subcategories`, `transactions`, `income_entries`, `budgets`, `budget_categories`, `credit_cards`, `cc_statements`, `recurrings`, `audit_log`

**Tablas avanzadas (16):**
`goals`, `goal_contributions`, `subscriptions`, `investments`, `family_loans`, `family_loan_payments`, `loan_portfolio`, `loan_amortizations`, `debts`, `debt_payments`, `net_worth_snapshots`, `trips`, `trip_expenses`, `tax_records`, `flow_scores`, `finn_conversations`, `simulations`, `notifications`, `gamification_events`, `collab_spaces`, `collab_members`

## 0.3 Row Level Security (Semana 2)
- [ ] Policy template: cada tabla con `user_id` filtra por `auth.uid()`
- [ ] Tablas colaborativas: política basada en `collab_members`
- [ ] Función `is_member(space_id)` reutilizable
- [ ] Tests de RLS con dos usuarios cruzando datos (deben fallar)

## 0.4 Auth + Onboarding base (Semana 2-3)
- [ ] Supabase Auth: email/password + Google OAuth + Apple (Fase 2)
- [ ] Flujo de signup con verificación de email
- [ ] Tabla `users` con trigger que crea fila al registrarse
- [ ] Onboarding wizard básico (3 pasos: perfil, primer ingreso, primera cuenta)
- [ ] Reset password
- [ ] Sesión persistente + refresh tokens

## 0.5 Design system (Semana 3)
- [ ] shadcn/ui instalado + tema custom FlowFinance (dark + light)
- [ ] Tokens de diseño según paleta del doc (`--g: #00E5A0`, etc.)
- [ ] Fuentes Syne + DM Sans + DM Mono
- [ ] Componentes base: Button, Input, Card, Modal, Toast, Sheet, Table
- [ ] Layout base con sidebar y mobile bottom-nav
- [ ] Storybook (opcional, recomendado)

## 0.6 i18n + formato regional (Semana 3)
- [ ] `next-intl` configurado, locale `es-MX` por defecto
- [ ] Helpers de formato: moneda USD, fechas, números (locale es-SV)
- [ ] Catálogo de strings en JSON (preparar estructura multi-locale)

## 0.7 Observabilidad (Semana 3)
- [ ] Sentry web + Sentry para Edge Functions
- [ ] Logs estructurados (Pino)
- [ ] Health check endpoint
- [ ] Status page interna `/admin/status`

**Entregable Fase 0:** Usuario puede registrarse, hacer login, ver dashboard vacío con sidebar. Todo el schema existe. RLS funciona. Pipeline de deploy verde.

---

# FASE 1 — MVP Web (Semanas 4-16, ~4 meses)

> **Objetivo:** un usuario mexicano puede registrarse, capturar sus ingresos y gastos, ver presupuesto en tiempo real, controlar tarjetas, y tener un FINN básico que le habla cada mañana. Pagar suscripción.

## Sub-fase 1.1 — Captura de datos (Semanas 4-7)

### MOD-00 — Ingresos
- 8 tipos de ingreso (laboral, freelance, renta, rendimientos, abonos préstamos, eventuales, negocio, otros)
- Bruto vs neto, deducciones fiscales
- ✅ **Movimientos fijos (hecho 2026-12-26, a pedido del usuario; modelo: Opus).** Gastos e ingresos que se repiten, en `/app/fijos`. Usa
  la tabla `recurrings`, que ya existía sin uso. **Sin migración y sin IA.**
  - Nace de un movimiento real: casilla «Se repite» al crear un gasto o ingreso, o «Que se repita» en su detalle. Si ya se repite, ese
    mismo botón pasa sus datos a los próximos (así se cambia un salario con descuentos).
  - Dos modos: se anota solo (`auto_create`), o pregunta antes el monto y la fecha. Lo pendiente sale en Inicio y en `/app/fijos`.
  - **Sin cron:** `postDueRepeats` (`lib/repeats/post.ts`) anota lo vencido, con su fecha, al abrir las pantallas con saldos, igual que
    `postDueInterest`. El id de cada fecha es fijo (`occurrenceId`), así que la base impide anotarla dos veces.
  - La quincena (15 y 30) se guarda como `biweekly` con la marca `semimonthly` en `source_metadata`: el tipo de la base no la tiene.
  - No se repiten el reparto a metas, el espacio compartido ni las compras a cuotas. Con la cuenta archivada no se anota: avisa.
  - ✅ **Hecho (2026-12-27, Sonnet):** MiCartera los crea desde «Registrar» → «Algo que se repite» (`mod-08` §5.1).
- ✅ **Avisos en el teléfono (hecho 2026-12-26, a pedido del usuario; modelo: Opus).** Un aviso por la mañana si se acerca un pago, toca
  cobrar o falta anotar algo. **Sin migración y sin IA.** Detalle y encendido en `docs/avisos-telefono.md`.
  - Encendido en producción el 2026-12-26: `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` se crearon en el servidor.
  - ✅ **Hecho (2026-12-27, Sonnet):** cada persona elige qué avisos recibir.
  - Pendiente (Haiku): probarlo en un Android y un iPhone reales.
- Multi-moneda con conversión automática (ExchangeRate-API)
- 14 reportes del módulo según doc
- **Spec técnica detallada antes de codear** (`docs/mod-00-ingresos.md`)

### MOD-02 — Cuentas bancarias
- 8 tipos de cuenta (débito, crédito, efectivo, ahorro, inversión, billetera digital, divisas, virtual)
- Bolsillos virtuales (JSONB en `accounts.virtual_buckets`)
- Conciliación bancaria manual
- Proyección de saldo a 90 días (cálculo determinista, no ML aún)
- Importación CSV (BBVA, Banorte, Santander, Citibanamex)
- ✅ **Código de cuenta (hecho 2026-12-23, a pedido del usuario).** «Nueva cuenta» y «Editar cuenta» tienen el campo «Código de
  cuenta (opcional)», en vez de escribir el código dentro del nombre. Sirve sobre todo con varias cuentas del mismo banco.
  - Se guarda en la columna existente `accounts.account_number_mask` (sin migración). Validación: `accountCodeSchema`
    (`packages/shared/src/schemas/account.ts`), con letras, números, espacios, puntos y guiones, máximo 34.
  - La lista de cuentas muestra solo los últimos 4 (`Ahorro · Banco Ejemplo · •••• 0000`); el código completo solo se ve al
    editar. Neto (el asistente de IA) no lo recibe: sus consultas a cuentas leen nombre, tipo, saldo y moneda.
  - Decisión: el spec original limitaba el campo a 4 dígitos; se amplió al código completo porque el usuario ya lo guardaba entero
    en el nombre (misma exposición, ahora aparte y enmascarado en la lista). Volver a solo 4 dígitos, o cifrarlo, es un cambio en
    `accountCodeSchema` (y, para cifrar, en las acciones y la lectura).
  - ✅ **Hecho (2026-12-24, rama `feat/ultimos-digitos-cuenta`):** los selectores de cuenta muestran los últimos 4 del código
    (`Nómina · •••• 8901`, igual que la lista de cuentas): gasto, ingreso, meta, préstamo familiar, préstamo con interés, abono de
    préstamo, pago de tarjeta y cuenta de débito de una tarjeta nueva; también el nombre de la cuenta de débito en la lista y en la
    edición de tarjetas. La etiqueta se arma **en el servidor** (`withAccountLabels`): al navegador no llega el código completo.
    Sin migración nueva.
- ✅ **Cuadrar saldo (hecho 2026-12-26, a pedido del usuario; modelo: Opus).** En Cuentas, cada tarjeta tiene «Cuadrar saldo»: se escribe
  el saldo real y la app registra la diferencia como un movimiento, así el saldo lo sigue moviendo la base y siempre se puede explicar.
  - Tipo del movimiento (`lib/accounts/reconcile.ts`): si hay de más, `adjustment`; si hay de menos, `transfer_out`, porque la base solo
    admite montos positivos y `adjustment` siempre suma. Ninguno cuenta como gasto ni ingreso. Si la persona dice que fue un gasto
    olvidado, se guarda como `expense` y sí cuenta. **Sin migración.**
  - Los ajustes llevan `reference = 'balance_adjustment'`; en la misma pantalla se ven los últimos 5 y se pueden deshacer.
  - No registra nada si ya cuadra o si el saldo cambió con la pantalla abierta; enviar dos veces el formulario no ajusta dos veces.
- ✅ **Conciliar con el banco (hecho 2026-12-27, a pedido del usuario; modelo: Sonnet).** Se marcan los movimientos que salen en el estado
  de cuenta, a mano o leyendo el CSV del banco, hasta que la diferencia es cero. **Sin migración.** Detalle en `mod-02`, CU-06.

### MOD-04 — Gastos
- Registro manual rápido (≤ 3 taps)
- OCR de recibos con **Gemini 2.5 Flash multimodal** (subir foto → JSON estructurado)
- Categorización automática (Gemini Flash-Lite por costo)
- Categorías predefinidas (8 grupos × 5 subcategorías del doc)
- Edición masiva, búsqueda, filtros
- Adjuntar foto en Supabase Storage

### MOD-15 — Tarjetas de crédito
- Día de corte y día de pago
- Saldo actual, límite, % uso
- Cálculo de pago para no generar intereses
- Estados de cuenta importables (PDF parseado por Gemini)
- **Hecho en código (2026-12-23, rama `feat/tarjetas-debito-credito`, sin desplegar): tarjeta de débito o de crédito, y saldo calculado.**
  La base ya estaba lista (migraciones `20261224…`). Qué cambió: el formulario «Nueva tarjeta» pide el tipo (Crédito/Débito) y muestra
  solo lo que corresponde; crédito pide la «deuda que ya tiene la tarjeta (opcional)» en vez del saldo actual, que se calcula solo;
  débito pide la cuenta asociada y no lleva límite, corte ni saldo propio (la lista muestra el saldo de la cuenta). Un gasto con
  tarjeta de débito se guarda como gasto de la cuenta asociada; con crédito, como cargo a la tarjeta. Alertas, calendario, Neto y
  tablero cuentan solo las de crédito; el pago de tarjeta no aplica a débito; los préstamos con tarjeta ofrecen solo crédito. Tipos
  de `database.ts` regenerados de la base remota. El banco ya se elige de un catálogo editable (ver Configuración, abajo).
  Texto original del pedido: Hoy solo existe
  la de crédito: el formulario exige límite, día de corte y día de pago, y el usuario que registró una de débito tuvo que
  inventarlos. Pedido: poder indicar si la tarjeta es **Débito o Crédito**. La de débito no tiene día de corte, día de pago ni
  límite, y se asocia a una cuenta bancaria para conocer su saldo sin pedirlo. La de crédito conserva esos datos y su saldo sale
  de los movimientos hechos con esa tarjeta. Los bancos pasan a ser un catálogo editable (ver Configuración, abajo).
  - **Hallazgos de la revisión (2026-12-23):**
    - **El saldo de crédito ya se calcula solo.** El disparador `update_credit_card_balance` (migración
      `20260709000300_credit_card_charge_support.sql`) suma cada cargo (`cc_charge`), interés y comisión, y resta cada pago
      (`cc_payment`) y reembolso, y se corrige al editar o borrar el movimiento. Lo que no puede deducir es la deuda que la
      tarjeta ya tenía antes de usar la app: ese es el «Saldo actual (si ya tiene deuda)» del formulario, que hoy se guarda en el
      mismo `current_balance` y no queda separado, así que no se puede recalcular ni auditar.
    - **El límite no entra en el saldo:** el disponible (`límite − saldo`) y el % de uso ya son columnas calculadas.
    - **Un gasto con tarjeta es siempre `cc_charge`** (`lib/expenses/actions.ts`) y ese tipo no toca ninguna cuenta bancaria:
      correcto para crédito, incorrecto para débito, donde el dinero sale de la cuenta.
    - `credit_cards` exige `credit_limit`, `cut_day` y `payment_due_day` (`not null`): una tarjeta de débito no cabe sin migración.
    - **Pantallas que asumen crédito y habría que adaptar:** lista de tarjetas (uso, disponible, corte y pago), pago de tarjeta,
      alertas del tablero (`lib/dashboard/alerts.ts`), calendario (`lib/calendar/aggregate.ts`, usa el día de pago), contexto de
      Neto (`lib/finn/context.ts`), suma de deuda del tablero, las vistas de patrimonio (pasivo `credit_cards`) y los selectores
      de tarjeta de gastos y préstamos.
  - **Diseño propuesto** (**Opus/Fable**, requiere migración y se escribe antes de implementar):
    - `credit_cards.card_type` (`credit` | `debit`; las existentes quedan `credit`). Crédito exige límite, corte y pago; débito
      los prohíbe y exige `account_id` (CHECK en la base).
    - **Débito:** un gasto con esa tarjeta se guarda como `expense` con `account_id` = la cuenta vinculada y `card_id` = la
      tarjeta. El disparador de cuentas ya descuenta el saldo y el de tarjetas ignora ese tipo. El saldo que se muestra es el de
      la cuenta; no se pide ni se guarda aparte.
    - **Crédito:** guardar la deuda previa en una columna propia (`opening_balance`, opcional, el único dato que se escribe) y que
      `current_balance = opening_balance + movimientos`; la migración deduce `opening_balance` de los datos actuales sin cambiar
      ningún saldo existente. El campo del formulario pasa a llamarse «Deuda que ya tiene la tarjeta (opcional)».
    - Las vistas de patrimonio cuentan solo las tarjetas de crédito como pasivo.
  - **Implementación** (**Sonnet**): selector Débito/Crédito en «Nueva» y «Editar tarjeta» que muestra u oculta los campos;
    adaptar las pantallas de la lista de hallazgos; pruebas unitarias y pgTAP (restricciones y saldo de débito y de crédito).
  - **Reglas:** la migración se aplica a la base remota solo con aprobación; ninguna tarjeta existente cambia de saldo.
- ✅ **Hecho (2026-12-23, rama `feat/cuotas-sin-intereses`; anotado a pedido del usuario): compras a cuotas sin intereses (tasa 0).** Ejemplo: un ventilador de $90
  comprado con tarjeta y pagado en 3 cuotas de $30 sin interés. El banco **reserva los $90 del límite** pero **solo cobra cada cuota
  en su corte**, y las cuotas se comportan como un pago recurrente del mismo valor durante el plazo. Aplica a compras propias y a
  los préstamos familiares entregados con tarjeta («Compra con tarjeta para el familiar»).
  - **Hallazgos de la revisión (2026-12-23):**
    - **La reserva del límite ya sale bien:** el cargo suma los $90 al saldo de la tarjeta, el disponible baja $90 y el patrimonio
      cuenta $90 de deuda (es deuda real, sin interés).
    - **Lo que sale mal:** la app trata **todo** el saldo como exigible en el próximo pago: «Para no generar intereses» y el pago
      mínimo (5 % del saldo) en `tarjetas/[id]/pago`, el evento de pago del calendario (`lib/calendar/aggregate.ts`) y la alerta de
      vencimiento (`lib/dashboard/alerts.ts`). Con una compra a cuotas mostraría $90 cuando ese mes solo toca $30. Falta separar la
      **deuda total** de lo **ya facturado**.
    - **No sirve el módulo de gastos recurrentes** para esto: sumaría un gasto de $30 cada mes encima de los $90 de la compra y se
      duplicaría en presupuesto y reportes. Las cuotas son el calendario de cobro del banco, no gastos nuevos: el gasto se
      reconoce **una vez, el día de la compra, por el total** (decisión a confirmar).
    - Los estados de cuenta (`cc_statements`) se registran a mano desde Tarjetas (`mod-15-tarjetas.md` §5.8).
  - **Diseño propuesto** (**Opus/Fable**, requiere migración y se escribe antes de implementar):
    - Tabla `cc_installment_plans` (usuario, tarjeta, transacción de la compra, descripción, total, número de cuotas, valor de la
      cuota, tasa anual = 0 por defecto —deja lista la variante con interés, fuera de alcance—, primer corte en que se factura,
      estado activa/completada/cancelada), con RLS por usuario.
    - **Las cuotas ya facturadas se calculan, no se guardan:** cuántos cortes (`cut_day`) pasaron desde el primer corte, con tope
      en el número de cuotas. Sin trabajo diario y sin columnas que se desactualicen; función pura con pruebas (cortes 29–31 y
      meses cortos).
    - **Exigible ahora** = saldo − lo que falta por facturar (cuotas restantes × valor de la cuota). El pago sin intereses, el
      mínimo, el evento del calendario y la alerta usan «exigible ahora». Disponible y utilización siguen con el saldo total,
      porque el límite sigue reservado.
    - **Registro:** en el gasto con tarjeta, opción «Pagar en cuotas sin intereses» con el número de cuotas (la última absorbe el
      redondeo) y el primer corte propuesto según el día de corte, editable (algunos bancos facturan la primera en el mismo
      ciclo). Crea el cargo por el total y el plan en una sola operación; lo mismo desde el préstamo familiar con tarjeta.
    - **Préstamo familiar:** sigue por el total (los $90 por cobrar al familiar) y el plan queda enlazado por la transacción: el
      detalle muestra «Financiado en 3 cuotas de $30 con [tarjeta]; faltan N». Lo que el familiar te debe y lo que tú le debes al
      banco son calendarios distintos.
    - Cancelar o devolver la compra cancela el plan (el reembolso ya baja el saldo).
  - ✅ **Implementación** (**Sonnet**): formularios de gasto y de préstamo, plan y cálculo de lo facturado, y adaptar lista de
    tarjetas (pendiente por facturar), pago, calendario, alertas y contexto de Neto; pruebas unitarias y pgTAP. **Sin migración
    nueva** (la tabla ya estaba aplicada). Cómo quedó:
    - **Cálculo** en `packages/shared/src/utils/installments.ts` (funciones puras, en centavos): `splitInstallments` (la última
      cuota absorbe el redondeo), `billingDate` (cada cuota un mes después con el día de la primera; en meses cortos, el último
      día, sin arrastrar el ajuste), `proposedFirstBillingDate`, `planProgress`, `pendingToBill` y `dueNow`. Se factura una cuota
      el día de su corte (ese mismo día ya cuenta). Entre 2 y 60 cuotas en la app (la base acepta hasta 120).
    - **Registro:** casilla «Pagar en cuotas sin intereses» (número de cuotas con atajos 3/6/12/24, primer corte propuesto según el
      día de corte y editable, y un resumen en vivo) en el gasto con tarjeta de crédito y en el préstamo familiar «compra con
      tarjeta». El cargo se registra por el total y el plan se guarda enseguida; si el plan falla, la compra se deshace. Si falla
      el registro del préstamo, también se deshace el cargo (antes quedaba suelto). El retiro de efectivo con tarjeta, la tarjeta
      de débito, pagar con cuenta y vincular un gasto que ya existe no admiten cuotas.
    - **Exigible ahora** = saldo − lo que falta por facturar. Lo usan el pago de la tarjeta («Para no generar intereses» y pago
      mínimo, que ahora es el % de lo exigible, con piso de $10 y tope en lo que se debe), el evento de pago del calendario (se
      calcula a la fecha de pago y se omite si es 0), la alerta de vencimiento y el contexto de Neto (`due_now` y
      `pending_installments`). El disponible, la utilización y el patrimonio siguen con el saldo total.
    - **Pantallas:** Tarjetas muestra «exigible ahora / por facturar en cuotas» y la sección «Compras a cuotas sin intereses»
      (avance, próxima cuota, `Cancelar cuotas`); el gasto y el préstamo muestran «Financiado en N cuotas de $X…; faltan M». Una
      compra con cuotas activas no deja cambiar su monto, moneda ni tarjeta (hay que eliminarla y registrarla de nuevo). Eliminar
      la compra cancela el plan; eliminar el préstamo no (la compra sigue).
    - ✅ **Hecho (2026-12-24, rama `feat/editar-plan-cuotas`, sin migración nueva): editar el número de cuotas y el primer corte
      de un plan activo.** «Editar cuotas» en la lista de Tarjetas y en el resumen del gasto y del préstamo abre
      `/app/tarjetas/planes/[id]/editar`. El total de la compra no cambia: el monto de cada cuota se recalcula (la última absorbe
      el redondeo) y la vista previa dice cuántas cuotas quedarían facturadas a hoy y cómo cambia lo que falta por facturar (las
      facturadas no se guardan: salen de las fechas). El primer corte no puede ser anterior a la compra; las fechas que no existen
      (2027-13-45) y los montos que no alcanzan para tantas cuotas (la última saldría en 0 o negativa) se rechazan, también al
      crear. Solo planes activos; no mueve el saldo ni el cupo de la tarjeta.
    - ✅ **Hecho (2026-12-24, PR 28, sin migración: la base ya aceptaba `completed`): los planes terminados se marcan `completed`.**
      Al leer los planes activos (`fetchActivePlans`), los que ya facturaron todas sus cuotas pasan a `completed` en una sola
      escritura y dejan de devolverse; si la escritura falla no pasa nada (un plan terminado no aparta cupo) y se reintenta en la
      siguiente lectura. Sin efecto visible: el avance sigue saliendo de las fechas; solo evita que la lista de planes activos
      crezca con compras ya pagadas. Un plan completado **se puede corregir** (si el primer corte estaba mal anotado): al guardar,
      el estado se recalcula con las fechas nuevas y vuelve a `active` si todavía faltan cuotas; uno cancelado no se edita. Al
      anular o eliminar la compra se cancelan los planes activos **y** los completados (así «cancelado» sigue significando
      «compra anulada»). Modelo: **Sonnet**.
    - 📐 **Diseñado (2026-12-24, sin implementar): cuotas con interés** — diseño completo en `docs/modules/mod-15-tarjetas.md` §5.7
      (ejemplo $1,200 al 24 % en 12 cuotas: cuota $113.47, intereses $161.67). Modelo: el cargo es por el **capital** y el interés se
      registra (`interest_paid`) cuando el banco factura cada cuota, con una tabla de registros única por cuota para que sea
      idempotente; el saldo y el cupo coinciden con el banco. Pasos: 1) matemática pura sin migración (**Sonnet**); 2) migración +
      función de registro + pgTAP (**Opus/Fable** revisa el dinero, **Sonnet** escribe; aprobación y respaldo antes de aplicar);
      3) alta con vista previa y lectura (**Sonnet**); 4) editar/cancelar y casos de borde (**Sonnet** + revisión de **Opus**);
      5) comisión, primer periodo, «cuota real del banco», liquidación anticipada (**Sonnet/Haiku**). Antes del paso 2 conviene
      validar los supuestos con una compra real a cuotas con interés (monto, tasa, cuotas y la primera cuota del estado de cuenta).
    - ✅ **Hecho (2026-12-24, PR 30, sin migración): paso 1 de las cuotas con interés** — la matemática pura
      (`installmentSchedule`, `planProgress` con tasa, `planInterest`, `effectiveAnnualRate`), contrastada con los préstamos
      (280 combinaciones, mismos centavos) y sin cambios para planes sin intereses; aún no se ve en ninguna pantalla ni se guarda nada.
      Siguiente: paso 2 (migración + función de registro + pgTAP), que solo se aplica a la base con aprobación y respaldo, y antes
      conviene validar los supuestos con una compra real (monto, tasa, cuotas y la primera cuota del estado de cuenta).
    - ✅ **Hecho (2026-12-24, PR 31; sin validar los supuestos con una compra real, por decisión del usuario): paso 2 de las cuotas con
      interés, aplicado a la base remota con aprobación y respaldo:** migración `…150000_cc_installment_interest` (relaja `chk_plan_amounts`
      solo con tasa > 0; acepta un `interest_paid` solo de la tarjeta; tabla `cc_installment_interest_postings` única por plan y cuota;
      función `post_installment_interest`) con 49 pruebas pgTAP.
    - ✅ **Hecho (2026-12-24, sin migración): paso 3 de las cuotas con interés — alta, vista previa y lectura (**Sonnet**).** En el
      formulario de gasto con tarjeta (y préstamo con tarjeta) se elige «Sin intereses / Con intereses», se escribe la tasa anual y se ve
      al instante la cuota, el interés total y la tasa efectiva. Los intereses de cada cuota se registran en la tarjeta (`interest_paid`)
      cuando el banco factura, al abrir Tarjetas, el pago, el calendario, el panel o Neto, y un plan solo se completa con todo su
      interés registrado. Tarjetas muestra tasa, capital por facturar e intereses. **Aún no:** comisión/seguro/primer periodo (paso 5), y
      confirmar los supuestos con un estado de cuenta real. Detalle en `mod-15-tarjetas.md` §5.7.
    - ✅ **Hecho (2026-12-24, sin migración): paso 4 de las cuotas con interés — editar, cancelar y eliminar la compra (**Sonnet**, con revisión
      independiente de los casos que mueven dinero).** Un plan con intereses se edita (cuotas, primer corte y tasa) solo mientras no se haya
      registrado su primer interés; cancelar registra antes el interés ya facturado y lo conserva; eliminar la compra quita también sus
      intereses registrados (la deuda de la tarjeta baja capital e intereses y, al registrarla de nuevo, no se duplica). **Paso 5, aplazado por el
      usuario (2026-12-24), cada punto con su visto bueno:** comisión/seguro, interés del primer periodo, «cuota real del banco», liquidación anticipada y un
      candado en la base para cerrar la ventana de milisegundos entre revisar y guardar una edición (migración).
    - ✅ Intereses y comisiones según el estado de cuenta del banco: `mod-15-tarjetas.md` §5.8 (en producción desde el 2026-12-25).
  - **Reglas:** la migración se aplica a la base remota solo con aprobación; las tarjetas y compras existentes no cambian.

### MOD-13 — Préstamos familiares: mejoras pedidas (anotado 2026-12-23)
- **Pedido del usuario** (al registrar un préstamo a un familiar con dinero que a su vez pidió prestado en una cooperativa):
  1. No hay dónde indicar el **crédito del que salió el dinero**: ni una referencia (número de crédito) ni **a quién se le pidió
     prestado** (un banco, una cooperativa, un amigo, el propietario…), para vincular el préstamo familiar con esa deuda.
  2. La **categoría de destino** y la **modalidad de entrega** del formulario deben poder editarse, igual que los tipos de ingreso
     y los bancos.
  - **Supuesto (a confirmar):** «a quien le pedimos prestado» es el **acreedor de una deuda propia** (módulo Deudas), no el deudor del
    préstamo familiar. Si se refería a otra cosa, ajustar antes de implementar.
- **Hallazgos de la revisión (2026-12-23):**
  - **Vínculo con una deuda propia: no existe.** `family_loans` no tiene relación con `debts`. Hoy solo hay una categoría de texto
    «Deudas / créditos» y las notas libres. `debts` guarda el acreedor como **texto libre** (`creditor`), el tipo en un enum de 5
    valores y no tiene columna de **número de referencia** del crédito (solo `contract_url` y `notes`).
  - **Categoría de destino:** es una lista fija de 12 textos (`LOAN_CATEGORIES`) **copiada** en `prestamos/nuevo/loan-form.tsx` y
    `prestamos/[id]/editar/page.tsx`, guardada como texto libre en `family_loans.category` (sin restricción en la base). No usa la
    tabla `categories` y el movimiento va con `category_id = null` a propósito (no es gasto personal y no debe contar en el
    presupuesto), así que **no se reutilizan las categorías de gasto** de Configuración. Al ser texto, pasarla a catálogo editable
    **no obliga a convertir datos**: los textos existentes se conservan.
  - **Modalidad de entrega: no se puede dejar totalmente libre.** `family_loans.delivery_method` tiene un CHECK con 7 valores y cada
    valor **activa lógica**: tarjeta (compra o retiro) exige elegir tarjeta y genera cargo de crédito; el resto exige cuenta de
    origen y genera salida por transferencia (`lib/loans/actions.ts`). Es el mismo caso que los tipos de cuenta.
- **Diseño propuesto** (**Opus/Fable**; requiere migración y se escribe antes de implementar):
  - ✅ **Crédito de origen (hecho 2026-12-23, rama `feat/vinculo-prestamo-credito`):** `family_loans.funded_by_debt_id` (opcional, FK a `debts`, `on delete set null`). En el formulario:
    «¿Con qué crédito lo financiaste? (opcional)» con las deudas activas y la opción «Registrar un crédito nuevo…» para crearlo sin
    salir. Vista del préstamo: muestra el crédito, su acreedor y referencia. Vista de la deuda: lista los préstamos familiares
    financiados con ella y lo que falta por cobrar. No cambia el patrimonio neto (la deuda y el préstamo por cobrar ya se cuentan
    cada uno por su lado), solo los relaciona.
  - ✅ **Referencia (hecho 2026-12-23):** `debts.credit_reference` (texto opcional: número de crédito o de contrato), visible en la lista y en el detalle.
    Se escribe en el formulario de la deuda (alta y edición) y en el alta rápida «Registrar un crédito nuevo» del préstamo. El servidor
    solo acepta un crédito activo del usuario (al editar, también el que el préstamo ya tenía aunque se haya pagado); la base lo
    refuerza con la guarda de mismo dueño. La deuda recién creada desde el préstamo queda como préstamo personal con el saldo igual al
    monto; el plazo y la cuota se completan al editarla.
  - ✅ **Hecho (2026-12-24, rama `feat/credito-desde-deuda`): elegir o cambiar el crédito desde la deuda.** En el detalle de la deuda,
    la tarjeta «Préstamos familiares financiados con esta deuda» ahora tiene **«Quitar»** en cada préstamo y **«Vincular un préstamo a
    este crédito»** (lista de préstamos activos que aún no usan este crédito: primero los que no tienen crédito y luego los que hoy
    usan otro, con «hoy con «…»»; al vincularlos pasan a este). Solo se vincula a un crédito **activo** del usuario y solo préstamos
    **activos**; «Quitar» solo actúa si el préstamo sigue financiado con ese crédito (una pantalla vieja no desvincula uno que ya se
    movió a otro). Eliminar el crédito (borrado lógico) no desvincula los préstamos. Sin migración nueva.
  - **Acreedores y deudores:** ya no una lista de acreedores sino el **directorio de contactos** descrito abajo; `debts.creditor_id`
    se reemplaza por `debts.contact_id` (opcional) y `debts.creditor` (texto) se conserva, rellenado desde el contacto.
  - ✅ **Categoría de destino (hecho 2026-12-23):** catálogo editable (mismo mecanismo genérico del diseño de Configuración), sembrado con
    las 12 actuales; selector con «Agregar categoría de destino» en el formulario de nuevo préstamo y en el de edición, y pantalla en
    Configuración (`/app/configuracion/categorias-de-prestamo`). `family_loans.category` sigue siendo el texto (copia que la base
    actualiza al renombrar; la lee el portal del deudor).
  - ✅ **Modalidad de entrega (hecho 2026-12-23):** las 7 formas internas siguen fijas porque llevan lógica. Lo editable es **cómo se
    llaman y cuáles se muestran** (ocultar Bitcoin si no se usa, renombrar «Débito») y **agregar modalidades propias que se apoyan en
    una de las internas** («Funciona como…»; p. ej. «Giro por remesadora» → transferencia). Se guarda la interna en
    `delivery_method` (de ella dependen la tarjeta o cuenta de origen y el aviso del retiro con tarjeta) y el nombre elegido aparte
    (`delivery_mode_id`); en el préstamo ya registrado la modalidad no se cambia. Pantalla: `/app/configuracion/modalidades-de-entrega`.
- **Implementación** (**Sonnet**): selector de crédito y alta rápida; detalle de préstamo y de deuda con el vínculo; catálogos en
  Configuración con la pantalla reutilizable; pruebas unitarias y pgTAP (RLS de `contacts`, FK y `set null`).
- **Directorio de contactos** (pedido 2026-12-23: «como los favoritos de las apps de los bancos», para deudores y acreedores que se repiten,
  empezando por los familiares). Hoy el deudor se escribe de cero en cada préstamo (`person_name`, `relationship`, `person_email`;
  en la cartera `borrower_name`, `borrower_phone`, `borrower_email`) y el acreedor de una deuda es texto libre.
  - **Datos que pide el formulario del contacto:** nombre completo, parentesco, correo y celular son los mínimos; dirección es
    opcional. El parentesco es **obligatorio para deudores y opcional para acreedores** (pueden ser solo amigos o instituciones).
  - **Propuesta de campos** (**a confirmar**): clase (deudor, acreedor o ambos); tipo (persona o institución: el banco o la
    cooperativa solo llevan nombre o razón social, sin parentesco, y su correo y celular son opcionales); nombre completo;
    alias para encontrarlo rápido; parentesco (lista editable: esposo/a, hijo/a, padre, madre, hermano/a, tío/a, primo/a, amigo/a,
    compañero de trabajo, propietario, vecino, otro); correo; celular; dirección (opcional); notas; favorito (aparece primero) y
    archivado. **No se pide documento de identidad** (dato sensible que no hace falta para cobrar); si hiciera falta, que sea
    opcional y en otra fase.
  - **Diseño** (**Opus/Fable**, requiere migración): tabla `contacts` con RLS por usuario y `on delete cascade` con la cuenta;
    `family_loans.contact_id`, `loan_portfolio.contact_id` y `debts.contact_id` opcionales (`on delete set null`). Los textos
    actuales (`person_name`, `person_email`, `borrower_*`, `creditor`) **se conservan** y se rellenan desde el contacto al guardar,
    así lo ya registrado, el portal y los recordatorios siguen funcionando sin cambios.
  - **Seguridad:** el correo de un préstamo es la **llave del portal del deudor** (la RLS compara `person_email` con el correo de su
    sesión). Por eso cambiar el correo de un contacto **no se propaga solo** a préstamos ya existentes: pregunta y muestra cuáles
    préstamos afectaría, y el correo sigue pasando por la normalización actual. El contacto guarda datos de terceros: solo el
    dueño los ve, se borran con su cuenta y no se usan para escribirles sin que el préstamo tenga activados los recordatorios.
  - ✅ **Hecho (2026-12-23, rama `feat/contactos`):** pantallas **Configuración → Contactos** (`/app/configuracion/contactos`: agregar,
    buscar sin acentos por nombre, alias, correo o celular, editar, favorito y ocultar; **no hay borrado**, solo ocultar) y
    **Parentescos** (`/app/configuracion/parentescos`, catálogo editable); selector con «Agregar contacto» dentro de **nuevo préstamo
    familiar, nuevo préstamo con interés (cartera) y nueva deuda**: el servidor lee nombre, parentesco, correo y celular **del contacto**
    (no de lo que llegue escrito), guarda `contact_id` y deja los textos de siempre; el botón «Crear contactos desde mis préstamos y
    deudas» usa `create_contacts_from_existing()` (sin duplicar; quien debe y además es acreedor queda como «ambos»). Cambiar el correo de un
    contacto **no** toca los préstamos: la pantalla del contacto lista los que quedaron con otro correo y los actualiza solo si se marca
    la casilla de confirmación. Sin migración nueva.
  - ✅ **Hecho (2026-12-23, rama `feat/contacto-en-edicion`): elegir, cambiar o quitar el contacto al *editar*** un préstamo familiar,
    un préstamo con interés (cartera) o una deuda. El selector sale con el contacto actual elegido; con un contacto elegido los datos
    se muestran de solo lectura y el servidor los **vuelve a leer del contacto** al guardar (nombre, relación y correo; teléfono en la
    cartera; acreedor en la deuda). «Escribir a mano» **desvincula** (`contact_id` en null) y conserva lo escrito. Se acepta el contacto
    que el registro ya tenía aunque se haya archivado o cambiado de rol después (así guardar sin tocar ese campo no falla); uno
    distinto se valida como nuevo (activo, del usuario y del rol). **Seguridad del portal:** como el correo del préstamo es la llave
    del portal, el formulario **avisa antes de guardar** cuando el correo del contacto es otro que el guardado («el anterior dejará de
    ver el préstamo en su portal») o cuando el contacto no tiene correo. Guardar un préstamo vinculado lo sincroniza con los datos
    actuales de su contacto (antes solo cambiaba si se usaba la casilla de la pantalla del contacto). Sin migración nueva.
  - ✅ **Hecho (2026-12-26, rama `feat/sugerir-contacto`): sugerir guardar a quien se escribe a mano** en nuevo préstamo familiar,
    préstamo con interés, deuda y MiCartera → Registrar. Casilla «Guardar a … en mis contactos» ya marcada; si se parece a un contacto
    (mismo correo, nombre o alias) ofrece usar ese y la casilla queda sin marcar. El contacto se guarda con el registro y queda
    vinculado (`lib/contacts/save-new.ts`); si no se puede guardar, el préstamo se registra igual, sin contacto. Sin parentesco elegido
    queda «Otro». El parentesco del préstamo familiar se elige ahora del catálogo. Avisa cuando no hay correo para los recordatorios.
    En MiCartera, dar el correo activa los recordatorios de ese préstamo; saltarlo los deja apagados. Con un contacto que ya tiene
    correo, pregunta si se los manda. Sin IA ni migración.
  - ✅ **Hecho (2026-12-26, rama `feat/cobrar-whatsapp`): «Cobrar por WhatsApp»** en el detalle de un préstamo familiar o con interés por
    cobrar. Abre wa.me con el recordatorio escrito (saldo y fecha acordada, o la cuota próxima o las vencidas); lo envía el usuario, la
    app no manda nada ni tiene costo. El celular sale del contacto o del préstamo con interés; sin él, WhatsApp pregunta a quién.
    Texto y número en `lib/loans/whatsapp.ts`. Sin IA ni migración.
  - **Pantallas (diseño original):** «Contactos» en Configuración (listar, buscar, agregar, editar, favorito, archivar; no se elimina si tiene
    préstamos o deudas); en los formularios de préstamo familiar, cartera y deuda, un selector de contactos con **«Agregar
    contacto…» sin salir del formulario**, que rellena nombre, parentesco y correo; botón «Crear contactos desde mis préstamos y
    deudas» (sin duplicar por nombre y correo) para no volver a escribir lo ya registrado.
  - **Implementación** (**Sonnet**): tabla y acciones con pruebas unitarias y pgTAP (RLS, `set null`, no eliminar en uso),
    selector reutilizable y alta rápida; reutiliza la regla de renombrar catálogos en uso.
- **Reglas:** la migración se aplica a la base remota solo con aprobación; los préstamos y deudas existentes no cambian.

### Configuración de la app y catálogos configurables (transversal)
- **Estado (2026-12-23):** ✅ hechos el **menú de Configuración** (`/app/configuracion`, entrada en la barra lateral) y la
  **administración de categorías de gasto** (`/app/configuracion/categorias`: agregar, renombrar las propias, ocultar y mostrar,
  sin migración). Ocultar una categoría no borra nada: los gastos anteriores conservan su categoría, y los selectores de gastos,
  suscripciones y presupuestos más la clasificación automática de Neto dejan de ofrecerla (la que ya tiene asignada un gasto,
  suscripción o presupuesto que se edita sigue apareciendo). ✅ Hechos también (rama `feat/catalogos-bancos-ingresos`): **bancos** y
  **tipos de ingreso** editables, con su pantalla en Configuración (`/app/configuracion/bancos` y `/tipos-de-ingreso`: agregar,
  renombrar —también los que ya están en uso, y lo registrado muestra el nombre nuevo— y ocultar/mostrar) y «Agregar banco» /
  «Agregar tipo de ingreso» dentro de los formularios de cuentas, tarjetas e ingresos; la lista y el detalle de ingresos muestran el
  nombre que el usuario le puso al tipo. Un tipo propio se apoya en uno de los 8 valores internos («Se cuenta como…»), así que los
  reportes por tipo siguen cuadrando. El clasificador de Neto (`buildClassifyIncomePrompt`) acepta los tipos del usuario
  (`user_types`) y `resolveUserIncomeType` devuelve el elegido. ✅ Ya hay pantalla que lo llame (PR 27, sin migración): el
  formulario de ingresos (crear y editar) tiene el botón «✨ Sugerir tipo con IA», que ejecuta la acción de servidor
  `classifyIncomeType` (`lib/income/classify.ts`): Neto elige SOLO entre los tipos activos del usuario, el elegido queda
  seleccionado, se muestra con su confianza y su razón, y el usuario puede cambiarlo; si el modelo nombra algo fuera de la lista no se
  sugiere nada. Es un botón (no automático al escribir) para que la IA y su costo se usen solo cuando el usuario lo pide, igual que la
  sugerencia de categoría de gastos. Modelo: **Sonnet**. Quedan fuera, por decisión de diseño pendiente (**Opus/Fable** si se aborda):
  el límite diario por plan de la especificación (§7.4, hoy no existe en ningún flujo de IA) y guardar las correcciones del usuario
  para medir qué tan bueno es el clasificador (§7.3). Sin migración nueva (la base ya estaba aplicada). ✅ También la **categoría de destino** y la **modalidad de entrega** de los préstamos (rama
  `feat/catalogos-prestamos`). ✅ También el **directorio de contactos** y los **parentescos** (rama `feat/contactos`).
  ✅ También el **vínculo préstamo–crédito** y la **referencia del crédito** (rama `feat/vinculo-prestamo-credito`, sin migración nueva).
  ✅ También las **cuotas sin intereses** (rama `feat/cuotas-sin-intereses`, sin migración nueva) y **elegir o cambiar el contacto al
  editar** préstamos, cartera y deudas (rama `feat/contacto-en-edicion`, sin migración nueva), **vincular o quitar préstamos desde la
  deuda** (rama `feat/credito-desde-deuda`, sin migración nueva), los **últimos 4 del código en los selectores de cuenta** (rama
  `feat/ultimos-digitos-cuenta`) y **editar las cuotas de un plan ya creado** (rama `feat/editar-plan-cuotas`).
  ✅ Hechos (PR 22; **la migración `20261224110000` se aplicó a la base remota el 2026-12-24**, con aprobación y copia previa):
  **tipos de meta**, **tipos de activo**
  y **tipos de deuda/pasivo** (las deudas y los pasivos manuales comparten un solo catálogo, porque usan el mismo enum). Es el mismo
  paso «expandir» de los tipos de ingreso: el enum se queda y un trigger lo mantiene coherente con el tipo elegido (`goal_type_id`,
  `asset_type_id`, `liability_type_id`). Un tipo propio se apoya en un valor interno («Se parece a…»); ninguna lógica ni reporte
  depende de esos valores, solo son etiquetas. Al editar una meta ya se puede cambiar su tipo (PR 26, sin migración: la acción lo resuelve contra el catálogo del usuario y acepta el que la meta ya tenía aunque esté oculto; un formulario abierto antes del cambio no lo trae y entonces no se toca). Modelo: **Sonnet**.
  ✅ Hechos (PR 23; **la migración `20261224120000` se aplicó a la base remota el 2026-12-24**, con aprobación y copia previa):
  **categorías de gasto de viaje** (`trip_expense_category`, columna `trip_expenses.category_id`; mismo paso «expandir» y mismo
  trigger `sync_enum_catalog`; 8 por usuario, y una propia se apoya en una interna).
  ✅ Hechos (PR 24; **la migración `20261224130000` se aplicó a la base remota el 2026-12-24**, con aprobación y copia previa):
  **tipos de espacio compartido** (`space_kind`, columna `collab_spaces.kind_id`; 5 por usuario). A diferencia de los demás, el espacio
  lo ven todos sus miembros y el catálogo es de cada usuario. Diseño: el tipo es del catálogo del **dueño** del espacio; una política de
  solo lectura (`can_read_space_kind`, SECURITY DEFINER) deja a los miembros activos y a los invitados leer **únicamente** el tipo de los
  espacios a los que pertenecen (renombrarlo se ve en todos, sin exponer el resto del catálogo), y una guarda nueva
  (`enforce_collab_kind_owner`) impide que un miembro use ese tipo en un espacio propio. Cambia además `sync_enum_catalog` para leer el
  dueño de `owner_id` cuando la tabla no tiene `user_id`.
  ✅ Hechos (PR 25; **la migración `20261224140000` se aplicó a la base remota el 2026-12-24**, con aprobación y copia previa):
  **preferencias de viaje**
  (`trip_preference`, 8 por usuario, **sin columna ni enum nuevos**: una preferencia solo vive dentro del itinerario ya generado,
  `trips.ai_itinerary`). Diseño: el **nombre del elemento es la frase que lee Neto** (sin campo aparte ni comportamiento), así que renombrar
  o agregar una preferencia cambia lo que se le pide al modelo; los nombres sembrados son las frases que ya se le enviaban («Naturaleza y aire
  libre», «Gastronomía local», «Aventura y deportes», «Relajación y descanso»), por lo que 4 etiquetas del formulario ganan palabras. El
  formulario del itinerario pasa a enviar **ids** (casillas múltiples con «Agregar…» y «Administrar…»: `CatalogChecklist`), el servidor los
  valida contra el catálogo del usuario (`resolveCatalogItems`) y guarda en el itinerario los nombres y los ids con los que se pidió. Los
  itinerarios anteriores traen códigos («playas»): se reconocen con `LEGACY_TRIP_PREFERENCE_LABELS`. Modelo sugerido: ya hecho con
  **Sonnet**; el texto de cada frase para el modelo (si algún día se quiere distinto del nombre visible) sería una decisión de diseño
  (**Opus/Fable**).
  Pendientes (la base ya está lista y aplicada el 2026-12-23): el resto de
  catálogos. Para activar otro catálogo en la pantalla reutilizable: entrada en `lib/catalogs/config.ts`, página en Configuración con
  `CatalogAdmin` y `CatalogSelect` en su formulario.
- **Pedido original (anotado 2026-12-23).** Los tipos de ingreso («Ingreso laboral», «Freelance», …) no deben ser
  fijos: el usuario tiene que poder **editarlos y agregar nuevos, también desde la misma pantalla del formulario**. Además debe
  existir un **menú de Configuración** de la app donde se vayan colgando todos los aspectos configurables, y lo mismo vale para
  cualquier otra función que use un catálogo que deba poder configurarse.
- **Hallazgos de la revisión del código (2026-12-23):**
  - **Tipos de ingreso:** hoy son un enum de Postgres `income_type` con 8 valores, repetido en 4 sitios: el enum
    (`supabase/migrations/20260630120000_extensions_and_enums.sql`), el esquema `packages/shared/src/schemas/income.ts`, la lista
    `INCOME_TYPES` con las etiquetas (`ingresos/nueva/income-form.tsx`) y el clasificador de Neto
    (`packages/finn/src/prompts/classify-income.ts`). Ninguna otra lógica depende de un valor concreto, así que pasarlo a catálogo
    no rompe reportes. Pero `income_entries.type` es `not null` y de tipo enum: **requiere migración**.
  - **Categorías de gasto:** ya eran un catálogo en base de datos (`categories`: del sistema, propias y «ocultar» las del sistema,
    con RLS) pero no había pantalla para administrarlas (ya existe, ver Estado). No necesitó migración.
  - **Menú de Configuración:** no existía (solo `/app/perfil`); ya existe.
  - **Bancos** (pedido 2026-12-23: editables igual que los tipos de ingreso): la lista está fija en el código (`SV_BANKS`, copiada
    en `tarjetas/nueva` y `tarjetas/[id]/editar`, más «Otro») y en cuentas el banco es texto libre. `bank_name` es texto en
    `accounts` y en `credit_cards`; pasarlo a catálogo exige decidir si se agrega `bank_id` (así renombrar un banco actualiza
    sus cuentas y tarjetas) o se conserva el texto. Mismo mecanismo que los tipos de ingreso; se decide una sola vez en el diseño.
  - **Préstamos familiares** (pedido 2026-12-23): categoría de destino (12 textos copiados en dos pantallas) y modalidad de entrega
    (7 valores con lógica), más los deudores y acreedores, hoy escritos de cero en cada préstamo o deuda (texto libre). Detalle en MOD-13.
  - **Otras listas fijas en formularios, candidatas a catálogo:** ya no queda ninguna de las identificadas. (Ya hechas: tipos de meta,
    de activo y de deuda/pasivo, tipos de espacio compartido, preferencias de viaje, categorías de gasto de viaje y de préstamo.) Tipos de inversión y de
    cuenta: revisar caso por caso, porque algunos activan lógica (p. ej. cripto trae precios, tarjeta e inversión tienen su propio flujo).
  - **No deben ser configurables** (mueven cálculos): frecuencias de recurrencia, modos de presupuesto, estados, roles, estrategias
    de deuda y plan de suscripción.
- **Propuesta por fases:**
  1. **Diseño** (**Opus/Fable**): una tabla por catálogo o una genérica `catalog_items(kind, …)`; si los valores por defecto se
     siembran por usuario (todo editable) o son del sistema más los propios (como `categories`); migración de `income_entries.type`
     en dos pasos (agregar y rellenar, luego retirar el enum) sin perder datos; RLS con pruebas pgTAP; cómo recibe el clasificador de
     Neto el catálogo del usuario. Queda escrito antes de implementar.
  2. ✅ **Menú de Configuración** (**Sonnet**): ruta `/app/configuracion` con una tarjeta por tema, entrada en `app-nav.tsx` y una
     pantalla reutilizable para administrar un catálogo (listar, renombrar, agregar, archivar, ordenar).
  3. ✅ **Categorías de gasto** (**Sonnet**): administrarlas desde Configuración sobre la tabla existente. Sin migración.
  4. ✅ **Tipos de ingreso** (**Sonnet**; migración revisada con **Opus**): migración, selector con «Agregar tipo…» dentro del propio
     formulario de ingresos, administración en Configuración, y actualizar clasificador y pruebas.
  5. ✅ **Bancos** (**Sonnet**; migración revisada con **Opus**, junto con la tarjeta de débito): catálogo editable, selector con
     «Agregar banco…» en los formularios de cuentas y tarjetas, y administración en Configuración.
  6. ✅ **Contactos, categoría de destino, modalidad de entrega de préstamos y vínculo préstamo–crédito** (**Sonnet**; migración
     revisada con **Opus**): ver MOD-13, arriba.
  7. **Resto de catálogos** (**Sonnet**, ajustes menores con **Haiku**): uno por uno con la pantalla reutilizable.
- **Reglas:** toda migración se aplica a la base remota solo con aprobación del usuario. Lo que ya está en uso no se borra, se
  archiva (como las cuentas). Los datos existentes conservan su clasificación al migrar.
- **Editar catálogos que ya están en uso** (pedido 2026-12-23, con la pantalla «Nueva suscripción» de ejemplo): un elemento que ya
  tiene movimientos, suscripciones, préstamos o presupuestos asociados **se puede renombrar y cambiar, no solo ocultar**, y se
  puede **agregar o editar desde el mismo formulario** donde se usa. Reglas para todos los catálogos:
  - **Renombrar:** si el dato referencia el elemento por **id** (categorías, y los catálogos nuevos), el historial muestra el
    nombre nuevo sin tocar nada. Si lo guarda como **texto** (categoría de destino del préstamo, `bank_name` en cuentas y
    tarjetas, `creditor` en deudas), renombrar **actualiza también esos textos del usuario** en la misma operación; mejor aún,
    pasarlos a referencia por id en el diseño.
  - **Eliminar:** solo si no está en uso; si lo está, se archiva (deja de ofrecerse y lo ya registrado lo conserva).
  - **Duplicados:** no se aceptan dos elementos con el mismo nombre (sin distinguir mayúsculas ni acentos). Renombrar a un nombre
    existente ofrece **combinar** (pasa lo asociado al otro y archiva este).
  - **Elementos del sistema** (las categorías predefinidas, que son filas compartidas): no se modifican; el usuario las
    **renombra solo para él** con una tabla de ajustes por usuario (`user_category_overrides`: usuario, categoría, nombre) y la
    app muestra ese nombre. La tabla ya existe (migración `…100700`, aplicada con el paquete del 2026-12-23).
    ✅ **Hecho (2026-12-24, rama `feat/renombrar-categorias-del-sistema`, sin migración nueva):** en Configuración → Categorías de
    gasto, cada categoría o grupo predefinido tiene «Renombrar» (solo cambia para ese usuario) y, si ya lo renombró, «Volver a …». Escribir
    el nombre original equivale a restaurarlo. El nombre no puede repetir el de otra categoría hermana **tal como el usuario la ve**
    (también al crear o renombrar las propias). El nombre propio se muestra en gastos (lista, detalle, nuevo, editar), presupuesto
    (detalle, nuevo, editar), suscripciones (nueva, editar), el selector de grupos de «Agregar categoría», la sugerencia de Neto y la
    búsqueda del asistente FINN. Se lee con `lib/categories/names.ts` (`applyCategoryNames`, `fetchCategoryNameOverrides`): cualquier
    pantalla nueva que muestre el nombre de una categoría debe pasar por ahí.
  - **Alta desde el formulario:** ✅ hecho (2026-12-23, **sin migración**) para las categorías de gasto. «Agregar categoría» en el
    selector de gastos y suscripciones (nuevo y editar) elige el grupo o crea uno nuevo, y en el presupuesto crea un grupo nuevo; todo
    sin salir de la pantalla ni perder lo escrito, y deja la categoría ya seleccionada. Un grupo nuevo se crea con una subcategoría del
    mismo nombre, porque los gastos solo se registran en subcategorías. Componente reutilizable `components/category-quick-add.tsx`
    y acción `createCategoryQuickAction`.
  - **Administrar desde el formulario:** ✅ hecho (2026-12-24, rama `feat/administrar-desde-formularios`, **sin migración**). Junto a
    «Agregar…» de cada selector hay un enlace «Administrar …» a su pantalla de Configuración: «Administrar categorías» en gastos,
    suscripciones y presupuesto, y «Administrar bancos / tipos de ingreso / categorías de destino / modalidades de entrega /
    parentescos» en los selectores de catálogo (cuentas, tarjetas, ingresos, préstamos, contactos). Se abre en **otra pestaña** para no
    perder lo escrito, y al volver a la pestaña del formulario se refrescan las listas (`router.refresh()` conserva lo escrito), así
    que lo que se agregó, renombró u ocultó ya aparece. Componente `components/manage-link.tsx`; lo agregado desde el propio
    formulario se suma sin repetirse (`lib/merge-by-id.ts`). El selector de contactos también ofrece «Administrar contactos».
  - **Suscripciones** (la captura del pedido): «Categoría» usa las categorías de gasto, así que ya se puede ocultar o agregar
    desde Configuración (y desde el formulario), y renombrar las predefinidas solo para el usuario (p. ej. «Videojuegos / Hobbies»).
    «Frecuencia» **no** pasa a catálogo: cada valor decide cómo se calcula el próximo cobro y el gasto mensual equivalente
    (ver «No deben ser configurables»).

### Paquete de migración: catálogos, contactos, tarjetas y cuotas (escrito y aplicado a la base remota el 2026-12-23)
- **Estado:** escrito en `supabase/migrations/20261224100000…20261224100800` (9 archivos) con sus pruebas en
  `supabase/tests/database/catalogos_tarjetas_contactos.test.sql`. **Aplicado a la base remota el 2026-12-23** con la aprobación del usuario
  (ver «Aplicación y verificación») y la app **no usa todavía** nada de esto: es solo la base de datos.
- **Qué contiene** (cada archivo cubre un tema, en este orden):

  | Archivo | Qué hace |
  |---|---|
  | `…100000_catalog_items` | Tabla genérica `catalog_items` (bancos, tipos de ingreso, categoría de destino y modalidad de entrega de préstamos, parentesco) con RLS; siembra por usuario; `ensure_my_catalogs()` para repararla desde la app |
  | `…100100_contacts` | Directorio `contacts` (deudores/acreedores, persona o institución, sin documento de identidad), `contact_id` en `family_loans`, `loan_portfolio` y `debts`, y la función «Crear contactos desde mis préstamos y deudas» |
  | `…100200_catalog_links` | `bank_id` (cuentas y tarjetas), `category_id` y `delivery_mode_id` (préstamos): enlaza lo existente y sincroniza texto ⇄ catálogo; renombrar actualiza los textos |
  | `…100300_card_types` | Tarjeta de **débito o crédito**, `debit_account_id`, `opening_balance`; el patrimonio cuenta solo las de crédito |
  | `…100400_cc_installment_plans` | `cc_installment_plans`: compras a cuotas sin intereses |
  | `…100500_loan_debt_links` | `debts.credit_reference` y `family_loans.funded_by_debt_id` |
  | `…100600_income_type_catalog` | `income_entries.income_type_id` (paso 1 «expandir»; el enum se conserva) |
  | `…100700_category_overrides` | `user_category_overrides`: renombrar una categoría del sistema solo para el usuario |
  | `…100800_same_owner_guards_new_refs` | Extiende las guardas «mismo dueño» a las referencias nuevas |
- **Decisiones tomadas al escribirla** (más concretas que el diseño de arriba; corregir si alguna no convence):
  1. **Una tabla genérica `catalog_items(kind, code, label, behavior, …)` con siembra por usuario**: cada usuario tiene su copia y todo
     es editable, sin filas «del sistema» que ocultar. `kind`, `code`, `behavior` y dueño no cambian después de creado el elemento.
  2. **Texto y catálogo conviven y se sincronizan con triggers** (`bank_name`⇄`bank_id`, `category`⇄`category_id`,
     `delivery_method`⇄`delivery_mode_id`, `type`⇄`income_type_id`). Por eso la migración es compatible con la app actual y puede
     aplicarse **antes** de publicar la app nueva; el id manda y el texto es una copia que se actualiza al renombrar.
  3. **Modalidad de entrega:** `delivery_method` sigue siendo el valor interno (las 7 formas con lógica); el nombre que ve el usuario
     sale de `delivery_mode_id`. Una modalidad propia («Depósito en ventanilla») declara en qué forma interna se apoya.
  4. **Tarjeta de débito:** la cuenta va en una columna nueva `debit_account_id` y no en `account_id`, porque esa columna es la
     «cuenta espejo» opcional del crédito con `ON DELETE SET NULL`, incompatible con una cuenta obligatoria.
  5. **Saldo de crédito:** `current_balance = opening_balance + movimientos`. `opening_balance` se dedujo de los datos actuales sin
     mover ningún saldo (probado con datos de ejemplo). Si la app actual escribe `current_balance` al crear o editar una tarjeta,
     el trigger lo absorbe en `opening_balance`.
  6. **Tipos de ingreso:** solo el paso «expandir». Un tipo propio se apoya en uno de los 8 valores del enum (`behavior`) para que los
     reportes por enum sigan cuadrando. «Contraer» (quitar `type` y el enum) queda para una migración posterior, cuando ninguna
     pantalla lea el enum: es irreversible y no debe ir junto con el cambio.
  7. **Cuotas:** solo se guarda el acuerdo; las cuotas ya facturadas se calculan en la app desde los cortes (ver diseño de cuotas).
  8. **Contactos:** cambiar el correo de un contacto no toca los préstamos existentes (ese correo es la llave del portal del deudor).
  9. **Parentescos sembrados (13):** esposo/a, hijo/a, padre, madre, hermano/a, abuelo/a, tío/a, primo/a, amigo/a, compañero/a de
     trabajo, propietario/a, vecino/a, otro. Bancos sembrados: los 7 de la lista actual más «Otro».
- **Por confirmar con el usuario:** (a) que el gasto de una compra a cuotas se reconozca **una sola vez, por el total, el día de la
  compra** (así quedó implementado; presupuesto y reportes no cambian); (b) que el primer corte de las cuotas se proponga según el
  día de corte de la tarjeta y sea editable (así quedó; si la compra cae justo en el día de corte, se propone ese mismo día); (c) la lista de
  parentescos y de bancos sembrados; (d) cuándo hacer «contraer» de tipos de ingreso.
- **Cómo se validó** (sin Docker, en un Postgres local desechable con simulación de lo que trae Supabase): las 59 migraciones se
  aplican de cero; 109 comprobaciones nuevas pasan (RLS entre usuarios, restricciones, triggers, saldos, cuotas, contactos) y la
  prueba de aislamiento existente no cambia de resultado; se simuló la actualización de una base **con datos** (saldos de tarjeta y
  de cuenta idénticos antes y después, bancos y categorías propios conservados, enlaces correctos). El CI correrá las mismas
  pruebas con pgTAP real al abrir el PR.
- **Aplicación y verificación (hecho 2026-12-23):** revisión de los 9 archivos; PR #9 con el CI en verde (`supabase db reset` +
  `supabase test db`, 197 pruebas); copia previa de las tablas afectadas (cuentas, tarjetas, préstamos familiares, ingresos y
  movimientos con tarjeta) a un archivo local fuera del repositorio; aplicación a la base remota archivo por archivo (cada uno en su
  transacción) y registro en `supabase_migrations.schema_migrations` (ahora 59). Comprobado después: saldos de tarjetas y cuentas
  idénticos a la copia; `current_balance = opening_balance + movimientos` en todas las tarjetas; todas las tarjetas son de crédito;
  todos los usuarios tienen su catálogo sembrado; cuentas, tarjetas, préstamos e ingresos existentes quedaron enlazados a su elemento
  de catálogo, con los textos originales intactos; RLS activo en las 4 tablas nuevas; las funciones nuevas no son ejecutables por
  `anon`.
- **Siguiente (**Sonnet**):** implementar y desplegar la app nueva, adaptando la tarjeta (`credit_limit`, `cut_day` y
  `payment_due_day` pasan a poder ser nulos) y regenerando `packages/shared/src/types/database.ts`. Mientras tanto la app actual
  sigue funcionando porque los textos y el catálogo se sincronizan.
- **Riesgos conocidos:** el relleno de datos actualiza `updated_at` de las cuentas, tarjetas, préstamos e ingresos existentes; un
  banco o categoría escritos a mano que no estén en la lista sembrada pasan a ser elementos propios del usuario (no se pierden); no
  hay migración inversa, pero como todo es aditivo basta con dejar de usar lo nuevo.

## Sub-fase 1.2 — Visión y control (Semanas 8-11)

### MOD-01 — Dashboard principal
- 8 widgets personalizables (drag & drop con `dnd-kit`)
- Patrimonio neto live, flujo del mes, alertas, metas, presupuesto, liquidez, FINN brief, FlowScore
- KPIs visibles directamente
- ✅ **Hecho (2026-12-24, sin migración): panel de movimientos en el inicio** — KPIs, viñetas, gráficos y resumen que se filtran, agrupan y
  cambian de período juntos (semana a año, o fechas propias), pensado para el celular. Reemplaza a «Flujo del mes» y corrige que los gastos
  no incluían las compras con tarjeta de crédito. Diseño y reglas en `docs/modules/mod-01-dashboard.md` §2.2.
  - **Hecho (2026-12-25):** sumas completas con más de 1,000 movimientos en todas las pantallas. Se midió con 12,000 y no hizo falta
    pasarlas a SQL (`mod-01-dashboard.md` §2.2.3).
- ✅ **Hecho (2026-12-24, sin migración): deudas propias y para familiares o amigos separadas** en inicio, deudas, estrategia, tarjetas,
  gastos, calendario, patrimonio, metas, préstamos, alertas y Neto. Regla y pantallas en `docs/modules/mod-16-deudas-propias.md` §5.
  - **Hecho (2026-12-24, migración `20261224160000`):** marcar pasivos manuales para un familiar o amigo,
    completos o en parte, y poder editarlos.
  - **Hecho (2026-12-25, migración `20261226110000`):** una meta puede seguir una deuda concreta y avanzar sola (`mod-05-metas.md` §6).
- Realtime subscriptions de Supabase para actualizar al instante

### Revisión general (2026-12-24)

Corregido:

- [x] Next.js 15.5.31 y procesador de imágenes cerrado (`docs/seguridad.md` §3)
- [x] Tabla de renta del Decreto Ejecutivo 10 de 2025: exento hasta $550 (`mod-00-ingresos.md` §4.2)
- [x] «Hoy» es el día de El Salvador, no el de UTC: usar siempre `todayIn()` de `@flowfinance/shared/utils`
- [x] La alerta de liquidez cuenta las compras con tarjeta, con el mismo criterio que el panel

- [x] Límite diario para todas las funciones de IA, que empieza a la medianoche de El Salvador (`docs/seguridad.md` §3)
- [x] Dependencias con avisos de seguridad: de 33 avisos quedan 4, que piden cambiar de versión mayor
- [x] Simulador de deudas: contaba un mes de más y no pasaba el sobrante a la siguiente deuda (`mod-16` §3)
- [x] Importar movimientos desde el CSV del banco (`mod-04-gastos.md` CU-14)
- [x] Guía de primeros pasos en el inicio (`mod-01-dashboard.md` CU-01b)
- [x] Los enlaces de los correos (confirmar cuenta, contraseña, portal del deudor) abrían una dirección interna del servidor
- [x] Verificación en dos pasos, avisos de error por correo y pantallas de error (`docs/seguridad.md` §1)
- [x] `zod` 4, con sus mensajes en español
- [x] Configuración → Mis datos: descarga de todo lo registrado en un archivo
- [x] Las tipografías se sirven desde la app; la visita ya no contacta a Google
- [x] El asistente se llama MiCartera (antes Neto), con icono animado; el módulo «Mi Cartera» (MOD-14) se muestra como «Préstamos con interés»
- [x] Modelos gratuitos de IA evaluados y descartados para usuarios reales (`docs/modelos-ia.md`); la IA solo usa proveedores que no entrenan con los datos
- [x] La categoría de un gasto se sugiere primero del historial del usuario, sin IA
- [x] Categorías, suscripciones y recibos con Gemma 4 26B y Haiku de respaldo (`docs/modelos-ia.md`)
- [x] El chat aplica los límites de cada plan: Free 5 al día y 15 al mes, Starter 5 al día y 30 al mes. Antes no había tope mensual y Starter tenía 30 al día
- [x] En conversaciones largas, MiCartera recibía los primeros 20 mensajes en lugar de los últimos
- [x] Estimación anual del impuesto sobre la renta de El Salvador (`docs/modules/mod-19-fiscal.md`)
- [x] La portada ya no promete lo que no se puede asegurar (seguridad «imposible de romper», control fiscal «multi-país»)
- [x] Procedimiento ante una vulneración de datos (`docs/vulneracion-de-datos.md`)
- [x] El segundo paso se exige también en la base de datos (`docs/seguridad.md` §1)
- [x] Estados de cuenta de tarjetas (`mod-15-tarjetas.md` §5.8)
- [x] Eliminar la cuenta desde la app (Configuración → Mis datos). Antes, borrar un usuario con movimientos fallaba en la base
- [x] Apagar la inteligencia artificial (Configuración → Inteligencia artificial)
- [x] El registro de borrados caduca a los doce meses
- [x] La limpieza de archivos sobrantes ya no borra recibos en uso si falla la lectura o hay más de 1,000. No está programada en el servidor
- [x] Metas ligadas a una deuda, que avanzan solas con cada pago (`mod-05-metas.md` §6)
- [x] Gastos, ingresos, presupuestos, suscripciones y MiCartera ya no se quedan en los primeros 1,000 movimientos
- [x] MiCartera contaba como gastos del mes solo los pagados desde una cuenta, sin las compras con tarjeta
- [x] ISSS, AFP, renta y otros descuentos por separado en cada salario. Antes, editar un salario borraba su detalle
- [x] Las correcciones de la estimación de renta se guardan por año
- [x] Quien solo usa el portal puede eliminar su acceso
- [x] Comprobantes de gastos deducibles por año, gastos de la actividad y documentos del año
- [x] Recordatorio de la declaración de renta en marzo y abril
- [x] Páginas de privacidad y términos, aceptación en el registro y permiso aparte para la IA (ocultos hasta tener los datos)
- [x] Invitar a alguien: compartir el enlace de la app (`/app/invitar`)
- [x] MiCartera con cara, a color según mujer u hombre (opcional, en Perfil) y botón flotante animado
- [x] Contraseñas: mínimo de 8 también en Supabase y rechazo de las filtradas (`docs/seguridad.md`)
- [x] AFP sin tope de cotización en la calculadora de salario (`mod-00-ingresos.md` §4.2)
- [x] CAPTCHA (Turnstile) en los formularios públicos, apagado hasta tener las claves (`docs/seguridad.md` §2)
- [x] Candados de los módulos Plus, apagados (`MD/FLOWFINANCE-SPEC.md` §6)
- [x] Plus por periodos prepagados, 3 meses de cortesía y candados también en la base (`MD/FLOWFINANCE-SPEC.md` §6)
- [x] Cobro de Plus con Wompi y transferencia, apagado hasta poner las llaves: pantalla de pago, aviso firmado, Cobros, comprobante, vencimiento y devoluciones (`docs/pagos.md` §6)
- [x] Planes Gratis y Plus: cupos mensuales, página de precios, pantalla «Tu plan» y encuesta (`MD/FLOWFINANCE-SPEC.md` §6)
- [x] Patrimonio: historial semanal automático, gráfica de 12 meses y «Guardar hoy» sin error al repetirlo (`mod-17-patrimonio.md`)
- [x] Presupuesto: repetir el del mes anterior, y contar lo ya gastado al crearlo a mitad de mes (`mod-03-presupuesto.md`)

Pendiente, en orden sugerido:

| Tarea | Modelo |
|---|---|
| Instalar las copias automáticas de la base y ensayar una restauración (preparado en `docs/respaldos.md`) | Opus |
| Revisar la app contra la reforma a la Ley de Protección de Datos Personales (D. L. 659, en vigor desde septiembre de 2026): los plazos, el aviso de privacidad y el ámbito (`docs/legal/README.md`, «Reforma de 2026»; el delegado ya se quitó) | Opus (lectura de la ley), Sonnet (cambios) |
| Publicar términos y privacidad (las páginas y el consentimiento ya están, ocultos): datos del responsable en el servidor y revisión legal (`docs/legal/README.md`) | Haiku (servidor) |
| Encender el CAPTCHA: crear las claves de Turnstile y seguir `docs/seguridad.md` §2 (la app ya trae la casilla, apagada) | Haiku |
| Revisar los salarios calculados con la tabla de renta anterior: abrir cada uno, «Calcular deducciones SV» y comparar con la boleta (usuario) | Haiku |
| Deducción de $1,600: ya está en la calculadora (2026-12-27); comparar con una boleta real (usuario, `mod-19-fiscal.md` §5) | Haiku |
| Encender el cobro: aviso de 30 días, 3 meses de cortesía y candados (`docs/pagos.md` §7) | Haiku |
| Trámites para cobrar: contador, cuenta de Banco Agrícola y afiliación a Wompi (usuario, `docs/pagos.md` §1) | Haiku |
| Activar Wompi: llaves en el servidor, línea de nginx y prueba en modo de desarrollo (`docs/pagos.md` §7). Con el contador, cuánto conservar los pagos | Sonnet |
| Otro medio de pago (PayPal, Blink, Pagadito o n1co) cuando se decida usarlo | Fable/Opus |

### Reportes: agrupar por fuente y categoría, tasa cero y exportar (2026-12-24)

- [x] Gastos y préstamos por fuente y categoría, o al revés (`mod-04-gastos.md` CU-08b, `mod-13-prestamos-familiares.md` §6.1)
- [x] Compras a tasa cero y con intereses identificadas en listas, filtros, resúmenes y reportes
- [x] Exportar a PDF y Excel desde todas las listas y reportes (`mod-01-dashboard.md` §2.2.1)

Mejoras propuestas, en orden de valor para el esfuerzo que piden:

| # | Mejora | Qué resuelve | Modelo |
|---|---|---|---|
| 1 ✅ | Estado de cuenta por persona, para enviar (`mod-13` §6.2) | Compras, abonos y saldo de un familiar en un PDF | Sonnet |
| 2 ✅ | Cuotas comprometidas por mes (`mod-16` §5.6) | Cuánto de los próximos meses ya está gastado en cuotas y cuándo se libera | Sonnet |
| 3 ✅ | Costo de los intereses (`mod-16` §5.6) | Cuánto se paga en intereses por tarjeta y crédito, y cuánto se ahorró con tasa cero | Opus (reglas), Sonnet (pantalla) |
| 4 | Vistas guardadas ✅ 2026-12-24 | Volver con un toque a «Tarjeta X por categoría, trimestre» | Sonnet |
| 5 | Límite por fuente ✅ 2026-12-24 | Avisar al pasar de un monto al mes en una tarjeta | Sonnet |
| 6 | Reporte mensual por correo ✅ 2026-12-24 | Recibir el PDF del mes sin entrar | Opus (envío y privacidad), Sonnet (resto) |
| 6b | Estado de cuenta mensual por correo a cada deudor ✅ 2026-12-24 | La persona recibe su PDF sin que haya que enviárselo | Opus (envío y privacidad), Sonnet (resto) |
| 7 | Exportar el plan para salir de deudas ✅ 2026-12-24 | Llevar el calendario de pagos a Excel | Haiku |
| 8 | Exportar pasivos manuales ✅ 2026-12-24 | Única lista de deudas que no tenía botón | Haiku |

### MiCartera: modo «Registrar» (2026-12-26)

Diseño en `docs/modules/mod-08-finn.md` §5.1.

- [x] Avisos de errores del servidor por correo encendidos en producción (`ERROR_ALERT_TO`, 2026-12-27)
- [x] Registrar por botones, texto o voz: gastos, préstamos y abonos (Sonnet)
- [ ] Probar la comprensión con frases reales de usuarios y ajustar (Haiku). Probado el 2026-12-27 con 41 frases ficticias, todas bien
  tras ajustar «un cora», «pesos» y el abono a quien le fió
- [x] Ingresos y deudas nuevas propias (2026-12-26, Sonnet)

### MOD-03 — Presupuesto híbrido
- 3 modos: zero-based, flexible, 50/30/20
- Flujo de creación en 5 pasos según doc
- 8 categorías con subcategorías
- 10 KPIs en tiempo real
- Alertas configurables por umbral (50%, 80%, 100%, sobregirado) — **hecho (2026-12-27):** cada categoría elige avisar al 50, 70, 80 o
  90 % (80 por defecto); el aviso al gastarlo todo sale siempre. Se ve en Inicio y en los avisos del teléfono
- Rollover automático mes a mes — **hecho (2026-12-26)** para sobrantes: casilla al crear, repetir o editar el presupuesto

### MOD-17 — Patrimonio neto
- Cálculo automático: activos (cuentas + inversiones + cartera) − pasivos (tarjetas + deudas + préstamos recibidos)
- Snapshot semanal con `pg_cron`
- Gráfica histórica 12 meses

## Sub-fase 1.3 — Inteligencia + monetización (Semanas 12-16)

### MOD-08 — FINN básico (Gemini 2.5 Flash)
- Daily brief generado cada mañana 7am vía `pg_cron` + Edge Function — **hecho (2026-12-26)** como «Tu resumen de hoy» en Inicio, sin IA ni envío a las 7am
- Chat libre con context-window de últimos 30 días del usuario
- Function calling: FINN puede consultar tablas, no inventar
- Sistema de prompts versionado en `packages/finn/prompts/`
- Tools que FINN puede invocar: `get_budget_status`, `get_recent_transactions`, `get_account_balance`, `calculate_savings_rate`
- Personalidad y capacidades de FINN escaladas por plan (ver `docs/modules/mod-08-finn.md`): Free "FINN Básico" · Starter "Tu Compañero" · Pro "Tu Asesor Personal" (ejecuta acciones, memoria de contexto) · Elite "Tu Socio Estratégico" (+ protocolo de bienestar financiero)

### Onboarding conversacional con FINN
- Reemplazar wizard estático por conversación guiada
- FINN pregunta: ¿cuánto ganas?, ¿qué tarjetas tienes?, ¿metas?, etc.
- Crea registros en BDD mientras conversa

### Monetización
Stripe no opera en El Salvador. Planes, cobro con Wompi y reglas de cambio: `MD/FLOWFINANCE-SPEC.md` §6 (propuesta).

### Seguridad y UX final MVP
- WebAuthn (biometría web con Touch ID / Windows Hello) — **hecho (2026-12-26, Opus):** entrar con huella o rostro, encendido en producción; falta probarlo en un teléfono real (`docs/seguridad.md` §1 y §2)
- 2FA por TOTP — **hecho (2026-12-25)**
- Modo privacidad (oculta montos con blur) — **hecho (2026-12-26):** botón «Ocultar montos», recordado en cada aparato; los campos que se están llenando y los precios de los planes se ven siempre
- Exportación de datos en CSV y PDF
- PWA instalable

### Lanzamiento beta cerrada
- 20-50 usuarios beta seleccionados
- Form de feedback in-app
- Métricas: activación (primera transacción), retención D7/D30, NPS

**Entregable Fase 1:** Producto vendible con primeros usuarios pagando. 7 módulos funcionales + FINN básico + cobro + PWA.

---

# FASE 2 — Expansión y móvil (Meses 5-8)

> **Objetivo:** módulos diferenciadores LATAM, app móvil nativa, ML propio, Open Banking.

## 2.1 Infraestructura adicional
- [ ] Levantar VPS Hostinger con FastAPI + Celery + Redis + Postgres-réplica (para ML)
- [ ] Docker Compose con servicios: `api`, `worker`, `beat`, `redis`
- [ ] Nginx reverse proxy `api.flowfinance.app`

## 2.2 Módulos
- **MOD-05** Metas financieras (con aportes automáticos desde ingresos)
- **MOD-06** Suscripciones recurrentes (detección automática vía Gemini sobre transacciones)
- **MOD-07** Inversiones (CETES, Cetesdirecto, acciones, cripto vía CoinGecko)
- **MOD-13** Préstamos familiares sin interés (exclusivo LATAM)
- **MOD-14** Mi Cartera — préstamos con interés (cálculo de IRR, amortización)
- **MOD-16** Deudas propias (estrategia bola de nieve vs avalancha)
- **MOD-18** WanderFinance — planificador de viajes con Gemini (itinerario IA)
- **MOD-20** Calendario maestro (vencimientos, ingresos esperados, pagos)

## 2.3 Simulador de 24 escenarios
- Cálculos en FastAPI (Python con NumPy)
- 24 escenarios: ¿qué pasa si pierdo trabajo?, ¿si pago tarjeta hoy?, ¿si invierto X?, etc.
- Cada simulación se guarda en `simulations` con `computed_impacts` JSONB
- FINN explica el resultado en lenguaje natural

## 2.4 ML propio
- Categorización con scikit-learn entrenado con datos del usuario (privado por usuario)
- Predicción de gasto mensual con Prophet
- Detección de anomalías (gastos atípicos)

## 2.5 App móvil React Native
- Expo SDK más reciente, EAS Build
- Offline-first con SQLite local + sync con Supabase
- Push notifications con Expo Notifications
- Biometría (Face ID, fingerprint)
- Widget nativo iOS/Android (liquidez del día)
- Dictado de voz con Gemini multimodal (audio → transacción)

## 2.6 Open Banking
- **Belvo** para México (sandbox primero)
- Conexión OAuth, sync de transacciones cada 6h
- Conciliación automática con transacciones manuales

**Entregable Fase 2:** App móvil en stores, 15 módulos totales, ML propio, Open Banking funcional.

---

# FASE 3 — Diferenciación (Meses 9-12)

> **Objetivo:** features que ningún competidor tiene + expansión multi-país.

## 3.1 Módulos finales
- **MOD-09** Gamificación completa (FlowScore, logros, rachas, niveles)
- **MOD-10** Reportes & analítica avanzada (custom reports, exportar a Excel/PDF)
- **MOD-11** Finanzas colaborativas (parejas, familias, roomies)
- **MOD-12** Salud financiera & alertas inteligentes
- **MOD-19** Control fiscal & deducibles (RFC, CFDI, pre-llenado declaración anual MX)

## 3.2 FINN proactivo
- **WhatsApp Business API** (vía proveedor como Twilio o Gupshup)
- FINN escribe al usuario: "tu tarjeta cierra en 3 días", "tu meta va atrasada"
- Comandos por WhatsApp: registrar gasto, consultar saldo

## 3.3 Features innovadores
- Benchmark anónimo (comparar tus métricas vs. usuarios similares)
- Modo asesor B2B (asesor financiero ve N clientes)
- Marketplace transparente (recomendación de tarjetas/inversiones sin comisiones ocultas)
- Tu Yo Ideal (visualización a 5/10/20 años)
- Aniversario financiero anual con resumen tipo "Spotify Wrapped"

## 3.4 Multi-país
- Colombia (Belvo CO), Argentina (Belvo AR), España (TrueLayer), Brasil (Belvo BR)
- i18n completo (es-MX, es-CO, es-AR, es-ES, pt-BR)
- Catálogos fiscales por país
- Multi-moneda con tipo de cambio histórico

**Entregable Fase 3:** Producto completo según doc maestro, presencia en 5 países.

---

# FASE 4 — Optimización y crecimiento (Mes 13+)

- Optimización de costos Gemini (caching, RAG con embeddings, prompt compression)
- A/B testing de pricing
- Programa de referidos
- Integraciones contables (Conduit, Bind ERP, Aspel)
- API pública para terceros
- Marketplace de plantillas de presupuesto

---

## Decisiones técnicas confirmadas (2026-06-29)

| Decisión | Elección |
|---|---|
| Hosting web frontend | **Hostinger VPS desde día 1** (Docker + Nginx + Let's Encrypt) |
| Metodología por módulo | **Spec-first** — `docs/mod-XX-nombre.md` redactado y aprobado ANTES de codear |
| Nombre y dominio | **FlowFinance** (dominio lo compra el usuario) |
| Base de datos | **Supabase** (cloud) — Postgres + Auth + RLS + Storage + Edge Functions |
| Asistente IA | **Gemini 2.5 Flash** (conversación, multimodal) + **Flash-Lite** (clasificación, daily brief) |

## Decisiones técnicas pendientes

| Decisión | Opciones | Recomendación |
|---|---|---|
| ORM/SQL | Drizzle · Prisma · Supabase client puro | **Drizzle** (type-safe, ligero, compatible RLS) |
| Validación | Zod | **Zod** (estándar TS) |
| Estado cliente | Zustand + React Query | Confirmado |
| Tests | Vitest + Playwright | Confirmado |
| Email | Resend con React Email | Confirmado |
| Push notifications | Web Push (Fase 1.3) + Expo Notifications (Fase 2) | Confirmado |
| Analytics | PostHog cloud free tier · Plausible self-hosted en VPS | **PostHog cloud** (cambiar a self-hosted si crece) |
| Sistema de logs en VPS | Docker logs + Loki + Grafana · solo Docker logs · journald | **Docker logs + rotación** (simple), Loki en Fase 2 si hace falta |
| Backup BDD | Supabase backup automático (incluido) + dump diario manual a VPS | Confirmado |

---

## Riesgos y mitigaciones

| Riesgo | Probabilidad | Mitigación |
|---|---|---|
| MVP toma >4 meses | Alta | Cortar features antes que extender tiempo. MOD-17 Patrimonio es candidato a recorte si urge. |
| Costo Gemini se dispara | Media | Flash-Lite para tareas simples · prompt caching · límites por plan estrictos |
| OCR no funciona bien con recibos mexicanos | Media | Probar con 50 recibos reales en Semana 4. Plan B: tesseract OCR + post-proceso |
| Usuarios no confían en app de finanzas nueva | Alta | Sección de seguridad muy visible · open source partes no críticas · auditoría externa Fase 3 |
| Wompi no cubre algún caso (avisos de cobro, ventas fuera del país) | Media | Paddle como respaldo |
| Schema necesita cambios mayores | Media-alta | Diseño revisado por 2da persona antes de Fase 1 |

---

## Métricas de éxito por fase

**Fase 1 (MVP):**
- Activación: ≥40% de signups registran ≥1 transacción
- Retención D7: ≥30%
- Retención D30: ≥20%
- Conversión free → paid: ≥3%
- NPS ≥30

**Fase 2:**
- DAU/MAU ≥20%
- Sesiones móvil/web: ≥50/50
- Open Banking adoption: ≥50% de Pro users

**Fase 3:**
- ARR: $50K USD/mes
- Presencia en 3+ países
- Churn mensual <5%

---

## Próximos pasos inmediatos (esta semana)

1. ✅ Plan validado (2026-06-29)
2. ✅ Hosting: Hostinger VPS desde día 1
3. ✅ Dominio: FlowFinance (usuario lo compra)
4. ✅ Metodología: spec-first por módulo
5. **Comprar dominio FlowFinance** (`.app` recomendado para webapps, `.mx` si quieres anclar mercado MX)
6. **Acceso al VPS Hostinger** — IP, credenciales SSH, plan contratado
7. **Crear cuenta Google AI Studio** y generar API key Gemini
8. **Crear proyectos Supabase** dev y prod (free tier alcanza para arrancar)
9. Cuando los 4 anteriores estén listos → **arrancar Fase 0.1**

---

## Especificaciones técnicas pendientes (a redactar antes de cada módulo)

Cada módulo necesita su `docs/mod-XX-nombre.md` con:
- Casos de uso completos
- Endpoints (path, método, request/response)
- Tablas y campos involucrados
- RLS policies específicas
- Edge cases y validaciones
- Fórmulas exactas (cuando aplique)
- Mockups o wireframes (Figma o descripción visual)
- Plan de tests (unit + integration)

**Las specs se redactan justo antes de empezar cada módulo, no todas al inicio** — para incorporar aprendizajes de módulos anteriores.
