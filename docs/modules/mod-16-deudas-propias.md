# MOD-16 — Deudas Propias

> **Versión:** 1.1 — **APROBADA** (2026-07-20)
> **Fase:** 2
> **Tablas core:** `debts`, `debt_payments`, `v_net_worth_current` (se modifica)
> **Status:** El esqueleto de base de datos ya existe (migración `20260630121600`) — sin código de aplicación todavía.

---

## 1. Propósito y alcance

### 1.1 Qué hace
Trackea deudas propias del usuario (préstamos personales, hipoteca, auto, estudiantil, otras) y calcula un simulador de estrategia de pago: **bola de nieve** (ataca primero la deuda con el saldo más pequeño — victorias rápidas, motivación) vs. **avalancha** (ataca primero la de tasa de interés más alta — matemáticamente óptima, ahorra más en intereses).

### 1.2 Qué NO hace (v1) — y una aclaración de alcance importante
- **No incluye deuda de tarjetas de crédito.** `debts.type` técnicamente permite `credit_card` (mismo enum `liability_type` que usa Patrimonio), pero esa deuda YA se trackea en el módulo Tarjetas (MOD-15, del MVP) y ya suma a patrimonio neto por su cuenta. Registrar la misma tarjeta también aquí duplicaría el pasivo en el patrimonio. La UI no lo bloquea a nivel de base de datos, pero el formulario y la copia dejan claro que esto es para préstamos personales/hipoteca/auto/estudiantil — tarjetas van en Tarjetas.
- **No genera una tabla de amortización pre-calculada** como Mi Cartera (MOD-14). Ahí el usuario ES quien presta y controla los términos exactos; aquí el usuario ES quien debe, y normalmente ya tiene una tabla de su banco — solo necesita trackear el saldo y simular estrategia. Cada abono estima el interés del período con una fórmula simple (`saldo_actual * tasa_anual / 12`), no sigue un cronograma fijo.
- El simulador de estrategia (§3) es una calculadora que corre **en el momento**, no un job en segundo plano — se recalcula cada vez que se visita la página, con los saldos actuales.

### 1.3 Alcance v1 vs. después

| Feature | v1 | Después |
|---|---|---|
| CRUD de deudas (préstamo personal, hipoteca, auto, estudiantil, otra) | ✅ | — |
| Registrar abono (con estimación de interés/capital) | ✅ | — |
| Simulador bola de nieve vs. avalancha vs. orden personalizado | ✅ | — |
| Deudas suman a patrimonio neto como pasivo | ✅ | — |
| Alerta de próximo pago | ✅ | — |
| Refinanciar con recálculo de términos | ❌ | ✅ si hace falta |
| Integración con tarjetas de crédito en el mismo simulador | ❌ | ✅ Fase 3, evaluar sin duplicar patrimonio |

---

## 2. Registrar un abono — estimación simple

A diferencia de Mi Cartera (MOD-14, con tabla de amortización exacta), aquí no hay cronograma pre-generado. Al registrar un abono:

```
interest_portion = round(current_balance * (interest_rate_annual / 100 / 12), 2)
principal_portion = amount - interest_portion   (si amount < interest_portion, todo es interés, principal_portion = 0)
current_balance -= principal_portion
```

Si `current_balance` llega a 0, `status` pasa a `'paid'`.

---

## 3. Simulador de estrategia — diseño

Página aparte (`/app/deudas/estrategia`) que corre esta simulación con los saldos actuales:

1. **Toma** todas las deudas activas (`saldo`, `tasa anual`, `pago mínimo mensual`) + un monto extra mensual que el usuario indica que puede destinar a pagar deuda más rápido de lo mínimo.
2. **Para cada estrategia** (bola de nieve: ordena por saldo ascendente; avalancha: ordena por tasa descendente), simula mes a mes: cada mes se destina la misma cantidad (todos los mínimos más el extra). Primero se paga el mínimo de cada deuda, y lo que sobra va a la de mayor prioridad; si con eso se salda, lo que queda pasa a la siguiente ese mismo mes (el efecto "bola de nieve" real, aplica a ambas estrategias por igual, es el mecanismo de acumulación, no el nombre).
3. **Muestra lado a lado**: meses hasta quedar libre de deudas, interés total pagado, para que el usuario compare y decida.
4. **Al confirmar una estrategia**, se guarda `debts.strategy` (mismo valor en todas las deudas activas del usuario) y `debts.payoff_priority` (1, 2, 3... según el orden calculado) — así el dashboard y Neto pueden mostrar "tu próxima deuda a atacar" sin re-simular cada vez.
5. **Exporta cada estrategia** a PDF o Excel (`lib/debts/payoff-report.ts`): orden de ataque, cuándo se termina cada deuda, pagos e intereses mes a mes y comparación con la otra estrategia. El Excel trae además cada pago de cada deuda. El mes 1 del plan es el siguiente al actual.

**Nota de diseño:** el esquema tiene `strategy` a nivel de fila (`debts.strategy`), pero conceptualmente la estrategia es una decisión de portafolio completo, no por deuda individual — por eso se escribe el mismo valor a todas las deudas activas al confirmar, en vez de permitir que cada una tenga una estrategia distinta (no tendría sentido: "bola de nieve" en una deuda y "avalancha" en otra no es una estrategia coherente).

---

## 4. Integración con patrimonio neto

`debts.current_balance` (WHERE `status = 'active'`) se suma a `v_net_worth_current` como un **nuevo bucket de pasivo** (`personal_debts`, distinto de `credit_cards`/`overdrafts`/`manual` que ya existen) — es dinero que el usuario debe, reduce su patrimonio neto.

## 5. Deudas propias y adquiridas para familiares o amigos (2026-12-24)

El usuario usa sus tarjetas y créditos también para otras personas. La app separa **lo propio** de **lo adquirido para familiares o amigos** en reportes, metas y filtros, para cualquier tipo de deuda.

### 5.1 La regla
> De una deuda es **de familiares** lo que la persona **todavía le debe al usuario**, sin pasar de lo que **sigue pendiente** de esa compra o de ese crédito. **Lo demás es propio.** Una deuda sin préstamo familiar vinculado es propia. En los pasivos manuales, que no se vinculan a un préstamo, manda lo que marcó el usuario.

Propio + familiares siempre es igual al total (se suma en centavos).

| Deuda | Cómo se sabe para quién es | Parte de familiares |
|---|---|---|
| Crédito o préstamo (`debts`) | `family_loans.funded_by_debt_id` | Cada préstamo responde por su proporción (`monto del préstamo / monto original del crédito`) del saldo, con tope en lo que la persona debe |
| Tarjeta | `family_loans.transaction_id` → compra → tarjeta | Lo pendiente de esa compra × la parte prestada (`linked_amount`), con tope en lo que la persona debe |
| Compra a cuotas | La misma compra | Capital pendiente × la parte prestada, con el mismo tope |
| Próximo pago de la tarjeta | La misma compra | Lo que debe la persona se asigna primero a las cuotas sin facturar; solo el resto entra al pago |
| Pasivo manual | `manual_liabilities.person_name`: el usuario marca para quién es | `family_amount`, o todo el monto si es nulo |
| Sobregiro | No hay vínculo | Siempre propio |

### 5.2 Casos que conviene conocer
- **La persona ya pagó, pero el usuario aún no abona al banco:** esa parte pasa a ser propia. El dinero ya lo tiene el usuario.
- **Pagos a la tarjeta:** el banco no dice qué compra cubre cada pago. Se supone que cubren primero las compras más antiguas; las cuotas sin facturar siempre siguen pendientes.
- **Préstamo con compra y crédito a la vez:** cuenta solo en el crédito, para no restarlo dos veces.
- **Pasivo manual:** no registra abonos. Si la persona va pagando, el usuario baja su parte al editarlo. No crea un préstamo ni cambia el patrimonio, que sigue sumando el pasivo completo. Si además hay un préstamo familiar por lo mismo, no se vinculan: el préstamo cuenta como hecho con dinero propio.
- **Moneda distinta** entre el préstamo y la deuda: no se descuenta.
- **No se pudieron leer los préstamos:** la pantalla lo avisa; nunca muestra todo como propio en silencio.

### 5.3 Dónde se ve

| Pantalla | Qué separa |
|---|---|
| Inicio | Panel de movimientos (Propio / Familiares o amigos / Todo, y variable «Persona») y resumen de lo que se debe |
| Deudas, detalle y estrategia | Totales, por persona, filtro y simulación solo de esa parte |
| Tarjetas | Deuda, próximo pago y compras a cuotas |
| Gastos y calendario | Filtro; el calendario muestra solo la parte elegida de cada pago |
| Patrimonio | «De quién es lo que debes», por tipo de deuda; en Pasivos manuales, «¿Para quién es?», filtro y totales |
| Metas | Monto objetivo con las propias, las de familiares o todas; reporte si hay una meta de pagar deudas |
| Préstamos | Con qué se financió cada uno: tarjeta, crédito o dinero propio |
| Alertas y Neto | Cuánto del pago o del saldo es de familiares |

El filtro de las páginas va en la dirección: `?de=propias` o `?de=familiares`.

En **estrategia**, de una deuda compartida se simula solo la parte elegida del saldo y de la cuota. Al confirmar, las demás deudas activas quedan después en el orden de ataque.

### 5.4 Cómo está hecho
- Motor puro y probado: `packages/shared/src/utils/debt-ownership.ts`.
- Base: solo los pasivos manuales necesitaron columnas nuevas (`person_name`, `contact_id`, `family_amount`), en `20261224160000_manual_liability_family.sql`. **Se aplica antes de publicar la app que las lee.**
- Carga y armado: `apps/web/src/lib/debts/` (`ownership`, `overview`, `scope`). Componentes: `apps/web/src/components/debts/`.

### 5.5 Metas que siguen una deuda (2026-12-25)
Una meta de pagar deudas puede seguir una deuda concreta y avanza sola con su saldo (`mod-05-metas.md` §6). Cuenta el saldo
completo: en una deuda compartida no separa la parte propia de la de familiares.

### 5.6 Lo que viene por pagar (hecho 2026-12-24)

`/app/deudas/compromisos` tiene dos vistas, ambas con el control Propio / Familiares o amigos / Todo, un bloque por
moneda y exportación. No guardan nada: se calculan de lo ya registrado.

**Cuotas por mes.** Cuánto de los próximos 6 o 12 meses (o de todo el plazo) ya está comprometido, por tarjeta o crédito,
compra o persona, y cuándo termina cada una.
- Cuotas de tarjeta: solo las que el banco aún no factura; las facturadas ya están en el saldo.
- Créditos: el saldo, la tasa y la mensualidad anotados, hasta terminar de pagar. Sin mensualidad no se proyecta y se
  avisa; si la mensualidad no alcanza para terminar en 10 años, también.
- No incluye el saldo de compras de un solo pago.

**Costo de intereses.**
- Pagado en 12 meses: intereses de tarjeta (`interest_paid`) más la parte de intereses de cada abono a créditos. Cada uno
  se reparte según para quién fue la compra o el crédito; el interés de una tarjeta que no viene de una compra a cuotas
  es propio.
- Por pagar: los intereses que van dentro de los pagos proyectados.
- Ahorro a tasa cero: lo que habría costado esa compra al mismo plazo con la tasa registrada en **esa** tarjeta. Si la
  tarjeta no tiene tasa no se supone una: la compra se cuenta aparte y se avisa.

Motor: `packages/shared/src/utils/commitments.ts`; carga y armado en `apps/web/src/lib/commitments/`.

## 6. Campos (ya existen, sin cambios de esquema)

| Campo | Tipo | Notas |
|---|---|---|
| `name` / `creditor` | text | "Préstamo Banco Agrícola", "Banco Agrícola" |
| `type` | enum `liability_type` | `personal_loan, mortgage, auto_loan, student_loan, other` en la práctica (ver §1.2 sobre `credit_card`) |
| `original_amount` / `current_balance` | numeric | |
| `interest_rate_annual` | numeric | anual, no mensual (distinto de Mi Cartera que usa tasa mensual) |
| `term_months` / `monthly_payment` | numeric | informativos, de referencia del banco |
| `next_payment_date` / `next_payment_amount` | date / numeric | para la alerta del dashboard |
| `strategy` | enum `debt_strategy` | `snowball, avalanche, custom` — se escribe al confirmar el simulador |
| `payoff_priority` | smallint | orden calculado por el simulador |

## 7. Decisiones cerradas (2026-07-20)

1. ✅ **Tarjetas fuera de este módulo** — solo aclaración en la UI, sin bloqueo a nivel de base de datos.
2. ✅ **Estimación automática de interés/capital** — saldo × tasa anual / 12.
3. ✅ **Simulador tal cual §3** — bola de nieve/avalancha con monto extra mensual, comparación lado a lado, confirmar escribe la estrategia a todas las deudas activas.
4. ✅ **Alerta condicional en dashboard** — próximo pago.
5. ✅ **`get_debts` se agrega en este mismo corte** — mismo patrón que los módulos anteriores.
