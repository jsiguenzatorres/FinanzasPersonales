# MOD-01 — Dashboard Principal

> **Versión:** 1.0 — **APROBADA** (2026-06-30)
> **Fase:** 1 (MVP — Sub-fase 1.2, semanas 8-11)
> **Tablas core:** consume todas — `users`, `accounts`, `credit_cards`, `transactions`, `budgets`, `goals`, `net_worth_snapshots`, `flow_scores`, `finn_insights`, `alerts`, `notifications`
> **Status:** Primera pantalla que el usuario ve cada día. Define la percepción diaria del producto.

---

## Decisiones cerradas (2026-06-30)

1. ✅ **Layout móvil: Neto Brief sticky-below-header**. Visible al scroll inicial; se libera contenido debajo cuando el usuario ya lo leyó.
2. ✅ **Regeneración manual del Daily Brief: 3/día en Free, ilimitado en Pro+**. Cada regeneración es llamada Gemini con costo real.
3. ✅ **Widget FlowScore en MVP con score básico + badge "Beta"** para setear expectativa. Gamificación completa en Fase 3.
4. ✅ **Sparkline Net Worth: 6 meses** (responsivo al comportamiento reciente). 12 meses en módulo dedicado.
5. ✅ **PWA offline: mostrar datos stale con badge "Sin conexión — datos de hace X horas"**. UX degradada pero funcional.

---

## 1. Propósito y alcance

### 1.1 Qué hace
Presenta una vista **360°** del estado financiero del usuario en tiempo real: 8 widgets personalizables, KPIs, semáforo de salud financiera y el brief diario de Neto. Optimizado para: leer en 30 segundos y decidir qué acción tomar hoy.

### 1.2 Qué NO hace
- No captura datos (redirige a MOD-00, 04, 15).
- No programa ni envía reportes (eso es MOD-10, Fase 3). Explorar los movimientos y exportar lo que se ve sí: §2.2 y §2.2.1.
- No permite edición de widgets más allá de orden/visibilidad.
- No es una pantalla de configuración.

### 1.3 Alcance MVP vs Fase 2/3

| Feature | MVP | Fase 2 | Fase 3 |
|---|---|---|---|
| 8 widgets predefinidos | ✅ | — | — |
| Drag & drop reorder | ✅ | — | — |
| Ocultar/mostrar widgets | ✅ | — | — |
| Realtime updates (Supabase Realtime) | ✅ | — | — |
| Neto Daily Brief automático | ✅ | Personalización tono | — |
| Top 5 alertas del día | ✅ | ML priority | — |
| KPIs live | ✅ | — | — |
| Widgets personalizados por usuario | ❌ | ✅ | — |
| Modo compacto móvil (bottom nav) | ✅ | — | — |
| Deep links a módulos (tap widget → detalle) | ✅ | — | — |
| Dashboard alternativo por perfil (Free/Pro/Elite) | ❌ | ✅ | — |
| Panel de movimientos: filtrar, agrupar y cambiar el tiempo (§2.2) | ✅ con vistas guardadas | — | — |
| Widget marketplace (comunidad) | ❌ | ❌ | ✅ |

---

## 2. Los 8 widgets predefinidos

Los 8 widgets del doc maestro, todos activos por default:

### 2.1 💎 Patrimonio Neto Live
- **Fuente:** vista `v_net_worth_current` (MOD-17).
- **Muestra:** número grande, delta semanal absoluto y %, mini-sparkline 6 meses.
- **Deep link:** `/app/patrimonio`.
- **Refresh:** cada 60 seg o al detectar cambio en transaction.

### 2.2 📊 Panel de movimientos (reemplaza a «Flujo del Mes», 2026-12-24)

KPIs, viñetas, gráficos y resumen que responden **todos a la misma selección**. Pensado primero para el celular.

**Qué puede elegir el usuario**

| Control | Opciones |
|---|---|
| De quién | Propio (al entrar), familiares o amigos, o todo. Solo aparece si hay préstamos familiares |
| Período | Semana, mes, bimestre, trimestre, cuatrimestre, semestre, año o fechas propias; ‹ › para moverse |
| Filtros | Categoría, grupo, fuente utilizada (cuenta o tarjeta), forma de pago (un solo pago, cuotas a tasa cero, cuotas con intereses), comercio, necesidad o deseo, día de la semana, persona, espacio, gasto o ingreso. Varios valores de una variable se suman; variables distintas se cruzan |
| Medida | Gastos, ingresos o balance (tocando el KPI); número de movimientos y gasto promedio |
| Agrupar por | Las mismas variables de los filtros |
| Resumen | Segundo nivel («Detallar por»), que se intercambia con el primero en un toque, y columnas («Comparar en columnas»), incluido el período |
| División del tiempo | La que conviene al período, o la que elija (por día, semana, mes…) |

**Qué muestra**
1. **KPIs:** gastos, ingresos, balance y tasa de ahorro, con el cambio contra el período anterior.
2. **Lo más importante:** hasta tres viñetas (balance, categoría que más cambió, proyección de cierre, mayor gasto). Tocar una aplica su filtro.
3. **Evolución:** columnas por división de tiempo; tocar una muestra su valor y permite ver solo ese período.
4. **Por variable:** barras de mayor a menor; tocar una filtra todo el panel.
5. **Resumen:** tabla agrupada; tocar una cifra abre los movimientos que la suman, y cada uno lleva a su edición.

**Reglas**
- **Gasto** = `expense` + `cc_charge` + `fee` + `interest_paid` − `refund`. Pagar la tarjeta o transferir no es gasto: la compra ya se contó.
  El KPI anterior solo sumaba `expense` y dejaba fuera las compras con tarjeta de crédito.
- Intereses y comisiones sin categoría salen como «Intereses y comisiones». El presupuesto no los cuenta, así que ahí puede haber diferencia.
- En «Propio» se descuenta lo prestado a familiares (`family_loans.linked_amount`, o todo el movimiento si es nulo).
- En «Familiares o amigos», gasto es lo comprado o prestado a cada persona e ingreso es lo que ha abonado (regla en `mod-16-deudas-propias.md` §5).
- **Ingreso** = `income_entries` cobrados, por monto neto. Los abonos de préstamos no son ingreso propio.
- Moneda base del usuario: monto × `fx_rate`. Lo que no tiene tasa no se suma y se avisa cuántos movimientos son.
- La semana empieza el lunes; los períodos de varios meses son los del calendario (C1 = ene–abr).
- Un período en curso se compara con **los mismos días** del anterior; uno terminado, completo contra completo.
- La proyección es lineal (`gasto / días transcurridos × días totales`) y solo aparece pasado el 25 % del período.
- «Hoy» es el día en la zona horaria del usuario, no en UTC.

**Cómo está hecho (sin migración)**
- Motor puro y probado: `packages/shared/src/utils/periods.ts` y `pivot.ts`; suma en centavos, así las partes siempre cuadran con el total.
- `apps/web/src/lib/dashboard/panel/`: `load` (consultas paginadas de 1,000 filas), `facts`, `insights` y `state`.
- Pantalla: `apps/web/src/components/panel/`. Se carga desde enero del año pasado; más atrás se pide al navegar.
- La selección vive en la dirección de la página: recargar o volver la conserva. Los comercios van con una clave, no con su nombre.
- Colores de serie `--panel-expense` / `--panel-income` (terracota y azul): verde y rojo se confunden con daltonismo.

#### 2.2.1 Exportar a PDF o Excel (todas las listas y reportes)

El botón de exportar saca **lo que está en pantalla**: el mismo período, los mismos filtros y el mismo orden.
Está en inicio, cuentas, ingresos, gastos, tarjetas, préstamos, mi cartera, deudas, metas, suscripciones, inversiones,
patrimonio, calendario, viajes y presupuesto.

| Formato | Qué lleva |
|---|---|
| PDF | Logo, título, filtros, cifras, gráficos y tabla. Tamaño carta; se acuesta solo si la tabla es ancha |
| Excel | Una hoja por tabla: montos y fechas como números y fechas reales, filtros, grupos plegables, encabezado fijo. Suma hojas con la evolución y los movimientos de detrás de las cifras |

- **El archivo se crea en el dispositivo**; los datos no pasan por ningún servicio externo.
- En el celular se elige entre enviarlo (WhatsApp, correo…) o guardarlo. En computadora se descarga.
- Monedas distintas nunca se suman: hay un total por cada una. El calendario no lleva total porque mezcla entradas y salidas.
- Si la letra del PDF no puede dibujar el símbolo de una moneda, sale su código (`CRC 1,200.00`).
- Un texto que empieza con `=` se guarda como texto, nunca como fórmula.

**Cómo está hecho:** cada pantalla describe su reporte con los tipos de `apps/web/src/lib/reports/types.ts` (cifras,
gráficos, tablas) y `ExportButton` hace el resto. `pdf.ts` usa jsPDF; `xlsx.ts` escribe el archivo directamente sobre
`fflate`. Ambos se descargan solo al exportar, así no pesan en las páginas.

#### 2.2.2 Vistas guardadas (2026-12-24)

En el panel del inicio y en Gastos → Por fuente y categoría, «Guardar esta vista» le pone nombre a lo que se está viendo
(período, agrupación y filtros) y queda como un botón arriba del reporte. «Mis vistas» las abre o las borra.

- Un período en curso se guarda como «este mes», no como una fecha: la vista siempre muestra el actual.
- Guardar con un nombre que ya existe la reemplaza. Hasta 20 por pantalla.
- Tabla `saved_views` (solo el dueño); guarda lo mismo que va en la dirección de la página. Código: `lib/saved-views/` y
  `components/panel/saved-views.tsx`.

#### 2.2.3 Con muchos movimientos (2026-12-25)

La API entrega 1,000 filas como máximo por consulta y no avisa si faltan. Toda lectura que pueda pasar de ahí usa
`readAllPages` (`lib/read-all-pages.ts`), que pide las páginas de cuatro en cuatro y falla si alguna no llega: mejor un
error que un total incompleto.

- Se midió el panel con 12,000 movimientos: arma los datos en 81 ms y envía 576 KB comprimidos. Con 30,000 envía 1.4 MB.
  Por eso **no se movieron las sumas a SQL**: habría que mantener la regla de qué cuenta como gasto en dos lugares. Conviene
  revisarlo si alguien pasa de unos 30,000 en dos años.
- Las listas de gastos e ingresos muestran 200 y un botón «Ver más», sin partir un día. El total y el archivo exportado
  llevan todo; por eso la lista de gastos aún envía unos 465 KB comprimidos con 12,000 movimientos.

### 2.3 🔔 Top 5 Alertas del Día
- **Fuente:** `finn_insights` y `notifications` con prioridad alta + no dismissed + no expired.
- **Muestra:** 5 items ordenados por `priority DESC, created_at DESC`.
- **Cada item:** ícono, título, `action_label`, botón acción (pagar / registrar / revisar / ignorar).
- **Interacción:** tap ejecuta `action_payload.type = 'navigate'` o marca como dismissed.

### 2.4 🎯 Metas Top 3
- **Fuente:** `goals` WHERE `status = 'active'` ORDER BY `priority DESC, target_date ASC` LIMIT 3.
- **Muestra por cada meta:** nombre, barra progreso, % completado, fecha estimada, badge "¿alcanza a tiempo?" calculado con ritmo actual.
- **Deep link:** `/app/metas` (Fase 2 real).
- **MVP:** placeholder si MOD-05 no está activo aún, solo muestra "Configura tus metas".

### 2.5 📊 Semáforo Presupuesto
- **Fuente:** `budget_categories` del budget activo.
- **Muestra:** mini-grid 3x3 con categorías coloreadas por `status`. Contador global "3 verdes · 2 amarillas · 1 roja".
- **Deep link:** `/app/presupuesto`.

### 2.6 💵 Liquidez Libre Hoy
- **Fórmula:**
  ```
  liquidez_libre = SUM(accounts.balance WHERE type IN ('checking','savings','cash','digital_wallet'))
                 - SUM(compromisos_fijos_pendientes_del_mes)
                 - SUM(aportes_meta_programados_pendientes)
  ```
  Donde:
  - `compromisos_fijos_pendientes` = `recurrings WHERE kind IN ('expense','cc_charge') AND next_run_date BETWEEN today AND end_of_month`
  - `aportes_meta_programados_pendientes` = `goals WHERE monthly_contribution > 0 AND status = 'active'` (menos ya contribuidos este mes)
- **Muestra:** número grande, badge "USD equivalente" si multi-moneda, tooltip explicativo.
- **Deep link:** `/app/cuentas`.

### 2.7 🤖 Neto Daily Brief
- **Fuente:** `finn_insights` WHERE `kind = 'daily_brief' AND DATE(created_at) = today`.
- **Generación:** job `finn-daily-brief` corre a las 6:50am hora del usuario (`user_settings.finn_daily_brief_at`).
- **Muestra:** párrafo generado por Gemini 2.5 Flash con:
  - Saludo con nombre
  - Estado de liquidez
  - 1-2 alertas relevantes del día
  - 1 acción concreta recomendada
- **Ejemplo real del doc maestro:**
  > "Buenos días, Juan. Hoy tienes **$3,840 de liquidez libre** — $400 menos que la semana pasada. **Restaurantes lleva 89%** de su límite con 12 días del mes por delante. Tu Visa cierra en **6 días con $4,200**. Tu hermano Carlos lleva 47 días sin abonarte. **Acción del día:** Escríbele hoy y limita a $300 el gasto en restaurantes."

### 2.8 🏆 FlowScore + Racha
- **Fuente:** `flow_scores` último snapshot + `streaks` activos.
- **Muestra:** score 0-1000, nivel, círculo animado, racha actual "18 días sin sobregirar", próximo logro a desbloquear.
- **Deep link:** `/app/flowscore` (marketing/gamif, Fase 3).
- **MVP:** score básico calculado; gamif completo en Fase 3.

---

## 3. Casos de uso

### CU-01 — Primera visita del usuario al Dashboard
**Actor:** Usuario que acaba de completar onboarding + tiene ≥1 cuenta y ≥1 ingreso.
**Flujo:**
1. Redirect desde `/onboarding/complete` → `/app`.
2. Sistema carga los 8 widgets con datos reales del user.
3. Neto Daily Brief (primera vez) se genera on-the-fly (no cron todavía).
4. Se muestra hint "Puedes reordenar widgets manteniéndolos presionados".

### CU-01b — Primeros pasos (hecho 2026-12-24)

Tarjeta al principio del inicio con cuatro pasos: agregar una cuenta, registrar un ingreso, registrar un gasto y crear el
presupuesto. Cada uno se marca solo cuando ya hay datos. Desaparece al completarlos o al ocultarla
(`users.onboarding_done`). Código en `apps/web/src/components/welcome-guide.tsx`.

### CU-02 — Vista diaria (usuario recurrente)
**Actor:** Abre la app cada mañana.
**Flujo:**
1. Landing en `/app`.
2. Neto Daily Brief ya generado por cron a las 6:50am.
3. Widgets renderizan primero con caché local (last known); actualiza en background con Realtime.
4. Usuario lee brief, ve alertas, tap en acción.

### CU-03 — Reordenar widgets
**Actor:** Usuario en desktop o móvil quiere poner FlowScore primero.
**Flujo:**
1. Long-press o click drag en widget.
2. Arrastra a nueva posición; grid se reorganiza en real time con `dnd-kit`.
3. Al soltar, sistema guarda nuevo orden en `user_settings.dashboard_widgets`.
4. `dashboard_widgets` = `[{id: 'net_worth', visible: true, order: 1}, ...]`.

### CU-04 — Ocultar widget
**Actor:** No quiere ver metas hasta configurar la primera.
**Flujo:**
1. Menú del widget → "Ocultar".
2. Sistema actualiza `dashboard_widgets` con `visible: false` para ese widget.
3. Widget desaparece; menú "Restaurar widgets" lo trae de vuelta.

### CU-05 — Tap en alerta
**Actor:** Ve "Tu Visa cierra en 3 días con $856".
**Flujo:**
1. Tap → navega a `/app/tarjetas/[visa_id]`.
2. Detalle de tarjeta con opción "Registrar pago".
3. Al registrar pago, alerta desaparece del Top 5.

### CU-06 — Realtime update
**Actor:** Registra un ingreso en otra pestaña o dispositivo.
**Flujo:**
1. Insert en `income_entries` dispara evento.
2. Supabase Realtime notifica.
3. Widgets afectados (Liquidez, Flujo del Mes, Patrimonio) refetch automáticamente.
4. Sin recarga de página.

### CU-07 — Estados vacíos del dashboard
**Actor:** Onboarding incompleto o sin datos.
**Flujo:**
1. Cada widget detecta ausencia de datos y muestra CTA específico:
   - Sin cuentas → "Crea tu primera cuenta"
   - Sin ingresos → "Registra un ingreso"
   - Sin budget → "Crea tu presupuesto"
   - Sin metas → "Define una meta"
2. Neto Daily Brief adapta el mensaje: "Aún no tienes suficientes datos para un análisis completo. Empieza registrando..."

### CU-08 — Widget "Metas Top 3" con menos de 3 metas
**Flujo:** Muestra las que existen + card "Crear meta" al final.

### CU-09 — Modo móvil compacto
**Actor:** Usuario en teléfono.
**Layout:**
- Neto Brief primero (full width)
- Grid 1 columna con widgets apilados
- Bottom nav con 5 tabs: Home · Gastos · Presupuesto · Neto · Más

### CU-10 — Alerta sin acción del usuario en 24h
**Flujo:**
1. Cron detecta alerta con `created_at < now() - 24h` y `dismissed_at IS NULL AND acted_at IS NULL`.
2. Aumenta prioridad si sigue relevante (ej. vencimiento se acerca).
3. Repite notificación en canales configurados.

### CU-11 — Deep link desde notificación
**Actor:** Recibe push "Presupuesto de Restaurantes al 100%".
**Flujo:**
1. Tap → app abre en `/app` con Dashboard cargado.
2. Widget "Semáforo Presupuesto" resaltado con animación breve.
3. Tap resalta → `/app/presupuesto`.

### CU-12 — Neto Daily Brief manual (refresh)
**Actor:** Usuario quiere re-generar brief.
**Flujo:**
1. Tap ⋯ del widget Neto → "Regenerar".
2. Llama Edge Function `finn-daily-brief?force=true`.
3. Rate limited: máximo 3 regeneraciones/día en Free.

---

## 4. Modelo de datos

### 4.1 `user_settings.dashboard_widgets`
JSONB en `user_settings`:
```json
[
  { "id": "net_worth",       "visible": true,  "order": 1 },
  { "id": "finn_brief",      "visible": true,  "order": 2 },
  { "id": "monthly_flow",    "visible": true,  "order": 3 },
  { "id": "alerts_top5",     "visible": true,  "order": 4 },
  { "id": "budget_semaphore","visible": true,  "order": 5 },
  { "id": "goals_top3",      "visible": false, "order": 6 },
  { "id": "liquidity_today", "visible": true,  "order": 7 },
  { "id": "flow_score",      "visible": true,  "order": 8 }
]
```
Se llena por default en `handle_new_user()`; usuario lo edita después.

### 4.2 Vista `v_dashboard_summary`
Vista SQL que agrega los datos principales en una sola query (optimización):
```sql
create or replace view public.v_dashboard_summary
with (security_invoker = true)
as
select
  auth.uid() as user_id,
  (select net_worth from public.v_net_worth_current) as net_worth,
  (select delta_amount from public.net_worth_snapshots
    where user_id = auth.uid()
    order by snapshot_date desc limit 1) as net_worth_delta_week,
  /* ... otros KPIs consolidados ... */
;
```

---

## 5. Reglas de negocio

### 5.1 Cálculo de liquidez libre

```sql
create or replace function calculate_liquidity_today(p_user_id uuid)
returns numeric(15,2) language plpgsql stable as $$
declare
  v_liquid numeric := 0;
  v_commitments numeric := 0;
  v_goal_pending numeric := 0;
  v_base char(3);
begin
  select currency_default into v_base from public.users where id = p_user_id;

  -- Suma cuentas líquidas
  select coalesce(sum(public.to_base_currency(balance, currency, p_user_id, current_date)), 0)
    into v_liquid
    from public.accounts
   where user_id = p_user_id
     and is_archived = false
     and type in ('checking', 'savings', 'cash', 'digital_wallet')
     and balance > 0;

  -- Compromisos fijos pendientes hasta fin de mes
  select coalesce(sum(amount), 0) into v_commitments
    from public.recurrings
   where user_id = p_user_id
     and is_active = true
     and kind in ('expense', 'cc_charge')
     and next_run_date between current_date and (date_trunc('month', current_date) + interval '1 month' - interval '1 day')::date;

  -- Metas: aportes programados no cubiertos este mes
  select coalesce(sum(g.monthly_contribution - coalesce(gc.contributed_this_month, 0)), 0)
    into v_goal_pending
    from public.goals g
    left join (
      select goal_id, sum(amount) as contributed_this_month
        from public.goal_contributions
       where user_id = p_user_id
         and contribution_date >= date_trunc('month', current_date)
       group by goal_id
    ) gc on gc.goal_id = g.id
   where g.user_id = p_user_id
     and g.status = 'active'
     and g.monthly_contribution > 0;

  return round(v_liquid - v_commitments - v_goal_pending, 2);
end;
$$;
```

### 5.2 Generación del Daily Brief

**Prompt (Gemini 2.5 Flash):**
```
Eres Neto, asistente de finanzas personales.

Genera un párrafo de "brief diario" para el usuario, en español SV, cálido y directo.

Contexto del usuario:
- Nombre: {display_name}
- Fecha: {today}
- Liquidez libre: ${liquidity}
- Delta vs semana pasada: ${liquidity_delta_week}
- Categorías presupuesto en riesgo: {budget_risks}
- Vencimientos próximos: {upcoming_bills}
- Alertas prioritarias: {top_alerts}
- FlowScore: {flow_score}
- Racha días: {streak}

REGLAS:
- Máximo 4 oraciones.
- Termina con UNA acción concreta clara ("Acción del día: ...").
- Sé específico con montos y días.
- No des consejos de inversión.
- Menciona lo relevante, no todo.

Output: sólo el texto del brief. Sin encabezados.
```

Costo: ~$0.001 por brief. 1 diario por user activo. 1000 users activos = $1/día = $30/mes.

### 5.3 Selección de Top 5 Alertas

```sql
select * from public.finn_insights
 where user_id = auth.uid()
   and dismissed_at is null
   and (expires_at is null or expires_at > now())
 order by priority desc, created_at desc
 limit 5;
```

Priority buckets:
- 10 = crítico (vencimiento hoy)
- 7-9 = alto (vencimiento 3-5 días, presupuesto sobregirado)
- 4-6 = medio (categoría warning, sync FX pendiente)
- 1-3 = bajo (recordatorio conciliar, sugerir meta)

### 5.4 Realtime subscription

Frontend suscribe a canales:
- `postgres_changes` en `transactions` filtrado por `user_id`
- `postgres_changes` en `finn_insights`
- `postgres_changes` en `budget_categories`

Al detectar cambio, invalida caché de React Query correspondiente y refetch.

---

## 6. API / Endpoints

| # | Tipo | Path | Descripción |
|---|---|---|---|
| 1 | Supabase view | `v_dashboard_summary` SELECT | KPIs agregados |
| 2 | Edge Function GET | `/functions/v1/dashboard-data` | Todos los widgets en una llamada |
| 3 | Edge Function POST | `/functions/v1/finn-daily-brief?force=true` | Regenerar brief |
| 4 | Supabase client | `user_settings.dashboard_widgets` UPDATE | Persistir orden |
| 5 | Supabase Realtime | Canal `dashboard-<user_id>` | Updates live |

### 6.1 Response: `dashboard-data`
```typescript
GET /functions/v1/dashboard-data
Response 200:
{
  as_of: '2026-06-30T14:23:45Z',
  currency: 'USD',
  net_worth: { value: 12340.56, delta_week: 450.30, sparkline: [...] },
  monthly_flow: {
    income_confirmed: 1800,
    expenses_executed: 980,
    projection_close: 1470,
    semaphore: 'green'
  },
  alerts_top5: [ { id, title, priority, action_label, action_url }, ... ],
  goals_top3: [ { id, name, progress_pct, on_track }, ... ],
  budget_semaphore: { green: 4, yellow: 1, red: 1 },
  liquidity_today: 3840,
  finn_brief: { text: '...', generated_at, model },
  flow_score: { total: 680, level: 'apprentice', streak: 18, next_achievement: '...' },
  widget_config: [ ... ]
}
```

---

## 7. UI / UX

### 7.1 Layout desktop
```
┌────────────────────────────────────────────────────┐
│ Sidebar   │   Dashboard                            │
│ (nav)     │                                        │
│           │  ┌────────────┐ ┌────────────┐        │
│           │  │ Neto Brief │ │ Alertas 5  │        │
│           │  │            │ │            │        │
│           │  └────────────┘ └────────────┘        │
│           │                                        │
│           │  ┌────────┐ ┌────────┐ ┌────────┐    │
│           │  │NetWorth│ │Liquidez│ │FlowScore│   │
│           │  └────────┘ └────────┘ └────────┘    │
│           │                                        │
│           │  ┌────────────┐ ┌────────────┐        │
│           │  │Presupuesto │ │  Flujo Mes │        │
│           │  └────────────┘ └────────────┘        │
└────────────────────────────────────────────────────┘
```

### 7.2 Layout móvil
- Header: greeting + avatar
- Neto Brief full width (siempre visible arriba)
- Widgets apilados 1 columna
- Bottom nav: Home · Gastos · Presupuesto · Neto · Más
- FAB "+Gasto" flotante

### 7.3 Componentes
- Grid con `dnd-kit` para drag & drop
- Recharts para sparklines y mini-charts
- Framer Motion para transiciones suaves
- Skeleton loaders durante carga inicial
- Realtime indicator (dot verde cuando conectado)

### 7.4 Estados de widget
- Loading: skeleton
- Empty: CTA acción
- Error: retry button
- Ok: contenido normal

---

## 8. Reportes del módulo

MOD-01 no tiene reportes propios — es el agregador. Los reportes de profundidad viven en cada módulo.

---

## 9. RLS

Todas las tablas consultadas tienen RLS owner. Vista `v_dashboard_summary` con `security_invoker = true` respeta RLS de subyacentes.

---

## 10. Validaciones

| Campo | Regla |
|---|---|
| `user_settings.dashboard_widgets` | JSON array, max 20 widgets (para futuros), IDs válidos del catálogo |
| Widget order | Enteros ≥1, sin duplicados |

---

## 11. Edge cases

| Caso | Manejo |
|---|---|
| Usuario sin datos (todos widgets vacíos) | Cada widget muestra su CTA de setup |
| Neto Brief falla (Gemini down) | Fallback texto estático: "Empieza tu día revisando tu presupuesto y gastos recientes." |
| Realtime desconectado | Badge "Reconectando..."; refetch manual via pull-to-refresh |
| Usuario cambia currency_default | Widgets recalculan al reload |
| Widget con error (crash) | Error boundary aísla; resto del dashboard sigue funcionando |
| Layout con 8 widgets ocultos | Mensaje "Todos los widgets están ocultos. Restaura desde ⋯" |
| Móvil con conexión lenta | Muestra caché local + skeleton para lo nuevo |
| PWA offline | Muestra last-known desde IndexedDB con badge "Sin conexión" |

---

## 12. Plan de tests

### 12.1 Unit
- `calculateLiquidityToday(accounts, recurrings, goals)`
- `filterTopAlerts(insights, notifications, limit=5)`
- `computeMonthlyFlowProjection(spent, days_elapsed, days_total)`
- Widget reducers/selectors

### 12.2 Integration
- Vista `v_dashboard_summary` con datos varios
- Function `calculate_liquidity_today()` con casos edge
- `dashboard-data` endpoint retorna correcto para RLS
- Realtime channels emiten al cambiar tablas

### 12.3 E2E
- Onboarding → dashboard aparece con datos
- Registrar gasto en otra tab → dashboard actualiza sin reload
- Drag widget → orden persiste tras reload
- Ocultar widget → no aparece
- Deep link desde alerta → navegación correcta
- Neto Brief force regenerate → nuevo texto

### 12.4 Performance
- `dashboard-data` responde <400ms P95 con caché
- Renderizado inicial <1.5s P75
- Realtime latencia <500ms

---

## 13. Telemetría

### 13.1 Eventos
- `dashboard_viewed`
- `widget_reordered` props: `widget_id`, `from`, `to`
- `widget_hidden` / `widget_shown`
- `alert_clicked` props: `alert_kind`
- `finn_brief_regenerated`
- `dashboard_deep_link` props: `widget_source`, `target`

### 13.2 KPIs
- % usuarios activos que abren dashboard diariamente: ≥60%
- % que interactúan con al menos 1 widget (tap): ≥50%
- Tiempo promedio en dashboard: ≥15 seg (indicador de lectura)
- % de alertas del Top 5 con acción tomada: ≥40%
- % de reordenamiento de widgets: ~10-20% (feature valorada pero no masiva)

---

## 14. Out of scope (MVP)

- ❌ Widgets personalizados por usuario (Fase 2)
- ❌ Widget marketplace (Fase 3)
- ❌ Dashboards alternativos por rol (Fase 3 con MOD-11 asesor B2B)
- ❌ Comparativas con benchmarks anónimos (Fase 3)
- ❌ Comandos de voz "¿cuánto tengo hoy?" (Fase 2 con dictado)
- ❌ Widget de crypto tracker separado (BTC ya está en liquidez si aplica)
- ❌ Modo oscuro/claro toggle (default oscuro; theming completo Fase 2)

---

## 15. Dependencias

### 15.1 Bloqueadores
- ⏳ MOD-00, 02, 04, 15, 17 activos (fuentes de datos)
- ⏳ MOD-03 activo (semáforo presupuesto)
- ⏳ MOD-08 Neto básico (para Daily Brief)
- ⏳ Supabase Realtime configurado

### 15.2 Orden recomendado
1. Vista `v_dashboard_summary` + function `calculate_liquidity_today`
2. Edge Function `dashboard-data` (agregador)
3. Grid layout con `dnd-kit`
4. 8 widgets uno por uno (empezando por Neto Brief y NetWorth)
5. Realtime subscriptions
6. Deep links a módulos
7. Estados vacíos por widget
8. Modo móvil optimizado + bottom nav
9. Tests
10. Performance tuning

### 15.3 Estimación
- Vista + function: 1 día
- Endpoint agregador: 0.5 día
- Grid + dnd-kit: 1 día
- 8 widgets: 3 días (0.4 día c/u)
- Realtime: 1 día
- Deep links + estados vacíos: 1 día
- Mobile layout: 1 día
- Tests: 1 día
- **Total estimado:** ~9.5 días (~2 semanas con buffer)

---

## 16. Decisiones resueltas (2026-06-30)

| # | Decisión | Resolución | Implicación |
|---|---|---|---|
| 1 | Layout móvil Neto Brief | ✅ Sticky-below-header | CSS `position: sticky; top: <header-height>` |
| 2 | Regenerar Daily Brief | ✅ 3/día Free · Ilimitado Pro+ | Rate limit por plan en Edge Function |
| 3 | FlowScore widget MVP | ✅ Sí con badge "Beta" | Score básico visible, tooltip explica limitación |
| 4 | Sparkline Net Worth | ✅ 6 meses | Query `net_worth_snapshots` últimos 24 puntos |
| 5 | PWA offline | ✅ Datos stale + badge | IndexedDB cache; badge muestra `Hace X horas` |

---

## 17. Artefactos entregables

- ✅ Esta spec aprobada
- ⏳ Vista `v_dashboard_summary` en nueva migración
- ⏳ Function `calculate_liquidity_today()` en nueva migración
- ⏳ Edge Function `dashboard-data`
- ⏳ 8 componentes React (uno por widget) con tests
- ⏳ Grid con drag & drop
- ⏳ Realtime channels configurados
- ⏳ Layouts desktop + móvil
- ⏳ Tests E2E de flujos críticos
- ⏳ Eventos PostHog activos

---

## 18. Conexión con otros módulos

| Módulo | Rol en Dashboard |
|---|---|
| **MOD-00** | Ingresos alimentan Flujo del Mes y Liquidez |
| **MOD-02** | Cuentas alimentan Liquidez y Net Worth |
| **MOD-03** | Presupuesto alimenta Semáforo |
| **MOD-04** | Gastos actualizan Flujo del Mes en realtime |
| **MOD-15** | Tarjetas alimentan Alertas (vencimientos) |
| **MOD-17** | Patrimonio en widget dedicado |
| **MOD-05 (Fase 2)** | Metas alimentan widget Top 3 Metas |
| **MOD-08 Neto** | Daily Brief + insights → Top 5 Alertas |
| **MOD-12 Salud (Fase 3)** | Complementa semáforo global |
| **FlowScore** | Widget dedicado |
