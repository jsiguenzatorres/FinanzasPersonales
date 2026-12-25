# Feature — Recordatorios de Cobro por Correo

> **Versión:** 1.0 — **APROBADA** (2026-10-01)
> **Toca:** `family_loans` (MOD-13), `loan_portfolio` (MOD-14), tabla `notifications` (ya existía en el esquema, sin usar)
> **Tipo:** Feature transversal, no un módulo numerado nuevo.

---

## 1. Propósito

Hoy, el titular solo se entera de que un préstamo (familiar o con interés) está vencido cuando
entra a la app — y tiene que escribirle él mismo a la persona para cobrar. Esta feature envía
recordatorios automáticos **por correo directamente a quien debe**, sin que el titular tenga que
hacer nada:

- **Preventivo:** 3 días y 2 días antes de la fecha de pago acordada.
- **Posterior:** cada 5 días mientras el préstamo siga `active` y vencido, hasta que se marque
  como pagado (o se detiene si se marca `written_off`/`restructured`/`defaulted` — ya no tiene
  sentido seguir insistiendo automáticamente en esos estados).
- El titular recibe copia oculta (BCC) de cada correo enviado, para saber qué se mandó y cuándo.

Aplica a **ambos** tipos de préstamo que el usuario le da a terceros:
- `family_loans` (Préstamos Familiares, MOD-13) — sin interés.
- `loan_portfolio` (Mi Cartera, MOD-14) — con interés, por cuotas.

## 2. Hallazgo clave: tabla `notifications` ya existía

El esquema de Supabase ya tenía una tabla `notifications` genérica, nunca conectada a nada:

```
channel: 'in_app' | 'email' | 'push' | 'whatsapp' | 'sms'
status: 'pending' | 'sent' | 'delivered' | 'read' | 'failed'
kind: alert_kind (incluye 'loan_overdue', ya anticipado)
related_entity_id / related_entity_type
scheduled_for, sent_at, delivered_at, failed_reason
title, body, action_label, action_url, metadata (jsonb)
```

Se usa como la bitácora de cada recordatorio enviado (o fallido), en vez de inventar columnas
sueltas de "último recordatorio" en cada tabla de préstamos. Esto también deja la puerta abierta
a mover ahí, más adelante, las demás alertas que hoy solo se calculan al vuelo en el dashboard
(`apps/web/src/lib/dashboard/alerts.ts`) — pero eso es trabajo futuro, no parte de esta feature.

## 3. Cambios de esquema

- `family_loans`: agrega columna `person_email text null` (no existía; `loan_portfolio` ya tenía
  `borrower_email`/`borrower_phone`).
- Ninguna otra migración — la tabla `notifications` ya está lista tal cual.

## 4. Lógica de elegibilidad (por préstamo activo, corre 1 vez al día)

Para `family_loans` la fecha de referencia es `agreed_payment_date`. Para `loan_portfolio` es la
fecha de vencimiento de la **próxima cuota no pagada**, derivada de la columna `amortization`
(jsonb) con `packages/shared/src/utils/amortization.ts`.

```
days_until = fecha_referencia - hoy

si days_until == 3 o days_until == 2  → recordatorio preventivo (una vez por cada hito)
si days_until <= 0                     → recordatorio de vencido, cada 5 días desde el último
```

Para no duplicar envíos el mismo día, antes de enviar se verifica si ya existe una fila en
`notifications` con `related_entity_id = <id del préstamo>` y `metadata->>'trigger'` igual al
hito correspondiente (`preventive_3d`, `preventive_2d`, u `overdue`) creada **hoy**. Para el caso
`overdue`, además se exige que la última notificación de ese tipo tenga más de 5 días.

Se omite cualquier préstamo sin correo de contacto (`person_email` / `borrower_email` nulo) —
no hay a quién escribirle.

## 5. Disparo

Vercel Cron (`vercel.json`) llama una vez al día (8:00am hora El Salvador = 14:00 UTC) a
`GET /api/cron/loan-reminders`, protegido con el header `Authorization: Bearer $CRON_SECRET`.
La ruta recorre todos los préstamos activos con correo de contacto, evalúa elegibilidad, inserta
la notificación en estado `pending`, envía el correo vía Resend, y actualiza el estado a `sent`
o `failed` (con `failed_reason`).

## 6. Envío de correo

Vía Resend (`RESEND_API_KEY` / `EMAIL_FROM`, ya reservados en `.env.local` desde el inicio del
proyecto pero sin usar). Mientras `RESEND_API_KEY` sea el placeholder, el envío real falla
silenciosamente y queda registrado como `failed` en `notifications` — el usuario necesita una
cuenta real de Resend con un dominio verificado para que esto funcione en producción.

Asunto y cuerpo en español latino, tono amable y directo, con el monto, la fecha, y quién
presta (para que la persona sepa de qué trata sin tener que adivinar).

## 7. Seguridad, límites y baja (agregado 2026-12-23)

Los recordatorios salen desde el dominio verificado de la plataforma hacia correos que escribe cada
titular, así que se agregaron estas protecciones:

- **Contenido escapado.** Los nombres del titular y del deudor se escapan antes de ir al HTML del
  correo (`escapeHtml` en `lib/reminders/email.ts`); en el asunto se quitan saltos de línea y se
  recorta el largo. Un nombre con etiquetas ya no puede meter enlaces ni texto propio en un correo
  que parece oficial.
- **Enlace de baja en cada correo.** El deudor no tiene cuenta, así que la baja va firmada con HMAC
  (`lib/reminders/unsubscribe.ts`, llave derivada de `CRON_SECRET`; rotar ese secreto invalida los
  enlaces ya enviados). La ruta `/api/recordatorios/baja` responde:
  - `GET`: página con un botón de confirmar (no apaga nada, porque los escáneres de correo abren
    los enlaces).
  - `POST`: pone `reminders_enabled = false` en ESE préstamo. También es lo que usa el botón
    "Cancelar suscripción" de Gmail/Outlook (encabezados `List-Unsubscribe` y
    `List-Unsubscribe-Post`, RFC 8058).
  Si no se puede generar el enlace (falta `NEXT_PUBLIC_APP_URL` o `CRON_SECRET`), el cron responde
  500 y no envía nada.
- **Tope por titular.** Máximo 25 recordatorios por titular y por corrida diaria
  (`lib/reminders/limits.ts`). Lo que queda fuera no se registra en `notifications`, así que se
  evalúa de nuevo al día siguiente. La respuesta del cron incluye `capped` con cuántos quedaron
  fuera.
- **Correos normalizados.** `person_email` y `borrower_email` se guardan en minúsculas y sin
  espacios (esquemas de `packages/shared` y trigger `normalize_debtor_email` en la base). Es
  requisito del portal del deudor, que compara por igualdad exacta con el correo de la sesión.

## 8. Correos mensuales (agregado 2026-12-24)

Los primeros **5 días del mes** (en la zona horaria de cada usuario) la misma tarea diaria envía, después de los
recordatorios, los correos del mes que terminó. No hay un cron nuevo. Código: `apps/web/src/lib/monthly/`.

| Correo | A quién | Qué lleva |
|---|---|---|
| Estado de cuenta | Cada persona con correo que le debe al usuario (o que terminó de pagarle ese mes). Copia oculta al usuario | Resumen en el correo y PDF: saldo, movimiento del mes, saldo por fuente y categoría, detalle fuente → categoría → compra, próximos pagos y abonos (MOD-13 §6.2) |
| Reporte mensual | El propio usuario, si tuvo movimientos ese mes | PDF: gastos propios y de familiares, por fuente y categoría, ingresos, quién le debe y las cuotas de los próximos 6 meses |

**Reglas del estado de cuenta**
- Un correo por dirección, y solo con los préstamos que tienen **ese** correo. Un préstamo sin correo podría ser de otra
  persona con el mismo nombre, así que no se incluye; la pantalla del estado de cuenta lo avisa.
- El PDF dice el nombre de la tarjeta, cuenta o crédito de donde salió el dinero (pedido del usuario). Nunca lleva notas,
  números de cuenta ni datos de otras personas.
- No se envía si el usuario lo apagó (para todos o para esa persona), si la persona se dio de baja o si están apagados los
  avisos de todos sus préstamos. **La baja de la persona no la puede deshacer el usuario:** la base solo le permite cambiar
  `enabled`.
- Se controla en Configuración → **Correos automáticos**. Los dos envíos nacen encendidos.

**Una sola vez por mes.** Antes de enviar se reserva el mes (`statement_recipients.last_sent_period`,
`user_settings.monthly_report_period`) con una actualización condicional; si el correo falla se libera y se intenta al día
siguiente. Además Resend recibe una llave de idempotencia por destinatario y mes.

**Aislamiento.** La tarea usa la llave de administrador, que no pasa por RLS. Por eso los reportes leen con
`readAsOwner(admin, userId)` (`lib/supabase/as-owner.ts`): agrega el filtro de dueño a cada consulta, solo permite leer una
lista cerrada de tablas y rechaza el resto. Una prueba comprueba que todas las consultas de los reportes van filtradas.

**Límites.** 25 estados por usuario y corrida, 35 segundos por corrida y 600 ms entre correos; lo que falte sale al día
siguiente. Cada envío queda en `notifications` (`debtor_statement`, `monthly_report`). La respuesta de la tarea trae
`monthly` con enviados, fallidos y si quedó algo pendiente.

### Portal del deudor

El deudor ya no lee las tablas de préstamos ni el perfil del titular: las políticas SELECT por
correo se eliminaron (`20261223120100_portal_deudor_funcion_segura.sql`) porque RLS filtra filas, no
columnas, y dejaban leer notas, cuentas de origen, teléfono, `tax_id`, etc. El portal lee con la
función `public.portal_get_statement()`, que identifica al deudor por el correo **confirmado** de
`auth.users` y devuelve solo los campos que muestra la pantalla (lista cerrada, validada por una
prueba). El nombre del titular llega dentro de la respuesta como `lender_name`.

### Pruebas

`supabase/tests/database/aislamiento_rls.test.sql` (pgTAP, corre con `supabase test db` en el job
de SQL del CI) prueba con dos usuarios, una deudora invitada y una con correo sin confirmar que:
nadie ve ni modifica datos ajenos, nadie se sube `plan` ni `is_superadmin`, los archivos son por
carpeta, y el portal devuelve solo la lista de campos prevista. También exige RLS en toda tabla de
`public` y `search_path` fijo en toda función `SECURITY DEFINER`.
