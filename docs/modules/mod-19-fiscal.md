# MOD-19 — Impuesto sobre la renta (El Salvador)

> **Versión:** 1.1 (2026-12-25). Reemplaza el diseño para México, Colombia, España y Argentina de `MD/FLOWFINANCE-SPEC.md` §3.13.
> **Pantalla:** Ingresos → Impuesto (`/app/ingresos/renta`). **Sin tablas nuevas**: las correcciones van en `tax_records`.
> **Código:** `packages/shared/src/utils/sv-income-tax.ts` (ley), `apps/web/src/lib/tax/` (datos y reporte).

## 1. Qué hace

Estima cuánto pagaría o le devolverían al usuario en el año, con sus ingresos y gastos registrados, y dice si le toca declarar.
Se exporta a PDF y Excel. **Es una orientación: no presenta la declaración ni es asesoría fiscal.**

Solo para usuarios de El Salvador, personas naturales domiciliadas, y desde 2026.

## 2. Reglas de la ley

| Regla | Valor | Fuente |
|---|---|---|
| Tabla anual | Hasta $6,600: exento · hasta $9,142.86: 10 % + $212.12 · hasta $22,857.14: 20 % + $720 · más: 30 % + $3,462.86 (el porcentaje, sobre el exceso del tramo) | Art. 37, reformado por el D. L. 293 de 2025 |
| Asalariado de hasta $9,100 al año | Deducción fija de $1,600, sin comprobantes; no está obligado a declarar | Art. 29 n.º 7 |
| Gastos médicos y colegiatura | Hasta $800 cada uno; asalariados de más de $9,100 y personas con rentas diversas | Art. 33 |
| AFP | No es renta gravada | D. E. 10 de 2025, art. 1-d |
| ISSS | Se deduce | D. E. 10 de 2025, art. 1-d |
| Solo salarios, con retención exacta | No declara, salvo que gane más de $60,000 | Art. 38 |
| Otras rentas | Declara si la renta imponible pasa de $6,600 o si le retuvieron | Art. 92 n.º 1 y 4 |
| Plazo | Cuatro meses después del cierre: 30 de abril | Art. 48 |
| Aguinaldo de 2026 | Exento hasta $1,500 | D. L. 673 de 2026 (según prensa y la Asamblea; texto no leído) |
| Quincena 25 | Exenta para el trabajador; se paga desde enero de 2027 | D. L. 499 de 2026 (según Deloitte; texto no leído) |
| Intereses de depósitos | Exentos con saldo promedio menor de $25,000; si no, 10 % aparte | Arts. 4 n.º 5 y 27 |

Textos leídos el 2026-12-25: [ley consolidada hasta mayo de 2025](https://transparencia.mh.gob.sv/downloads/pdf/DC5811.pdf),
[D. L. 293](https://www.jurisprudencia.gob.sv/DocumentosBoveda/R/2/1990-1999/1991/12/10A04F.HTML),
[D. E. 10](https://www.contaportable.com/wp-content/uploads/2025/05/DECRETO-No-10-ejecutivo-ano-2025-Tablas-de-retencion-vigentes.docx),
[quincena 25](https://www.deloitte.com/latam/es/services/tax/perspectives/sv-20ene26-ley-especial-quincena-25-beneficio-laboral-2026-el-salvador.html),
[aguinaldo](https://www.asamblea.gob.sv/node/14127).
**Revisar cada enero**; el aguinaldo exento se fija año por año.

Los saltos entre tramos (de $466.41 a $720 al pasar de $9,142.86) están en la ley, no son un error de la app.

## 3. De dónde sale cada dato

- **Ingresos:** los cobrados en el año y en dólares, por su monto bruto. Laboral, freelance, negocio y alquiler vienen marcados;
  abonos de préstamos, rendimientos, eventuales y otros vienen sin marcar, y el usuario decide.
- **ISSS, AFP y renta retenida:** lo registrado en cada salario (`income_entries.deductions`, desde el 2026-12-25). «Otros
  descuentos» no cuenta como renta.
- **Salarios sin ese detalle:** el ISSS y la AFP se calculan por mes con las tasas de `sv-payroll.ts`, y el resto de lo descontado se
  toma como renta. Para corregirlo basta editar el ingreso y escribir los tres montos.
- **Otros ingresos:** la retención es la diferencia entre bruto y neto.
- **Aguinaldo y quincena 25:** por el nombre del ingreso.
- **Gastos médicos:** categorías Médico, Farmacia y Dentista. **Colegiatura:** Colegiatura / Universidad. Sin reembolsos ni la parte
  prestada a otra persona.
- **Gastos de la actividad:** los que el usuario marca al abrir un gasto (`transactions.is_tax_deductible`). Uno marcado no se cuenta
  también como médico o colegiatura.

El usuario puede corregir lo retenido, lo exento, los gastos de su actividad, los médicos y la colegiatura, y marcar qué ingresos
cuentan. **Se guarda por año** en `tax_records`, una fila por corrección con `fiscal_period = 'ajuste'` (`lib/tax/adjustments.ts`).
Solo se guarda lo corregido: lo demás sigue saliendo de los registros. Un monto corregido no cambia si después se registran más
ingresos; «Volver a lo calculado» lo quita.

## 4. Supuestos

- El límite de $9,100 se compara con el salario **menos la AFP**, porque la AFP no es renta gravada. La ley dice «renta obtenida»
  sin aclararlo.
- En un salario sin detalle, si el descuento incluye algo más (un préstamo, una cooperativa), la app lo toma como renta retenida. Por eso la pantalla
  pide compararlo con la constancia de retención.
- No calcula ganancias de capital (art. 42), dividendos ni pago a cuenta de negocios.

## 5. Por confirmar

La calculadora de salario (`calculateSvPayrollDeductions`) aplica la tabla mensual sin restar la deducción de $1,600 en el tramo II.

**Lo que dice la norma (leído el 2026-12-27):** el [D. E. 10, art. 1, literal e](https://www.jurisprudencia.gob.sv/DocumentosBoveda/D/2/2020-2029/2025/04/10A052.PDF)
dice que el tramo II **no** trae la deducción y que, para quien gana hasta $9,100 al año, debe considerarse al calcular la
retención. El literal f pide lo mismo en los recálculos de junio y diciembre. La tabla mensual de la app coincide con la del decreto.

**Lo que falta antes de cambiar la calculadora:**

- Si el límite de $9,100 se mide sobre el salario bruto o después de ISSS y AFP. Con $800 al mes el bruto anual pasa de
  $9,100 y lo que queda después de cotizaciones no.
- Ver en una boleta de pago real cómo lo aplica el patrono. Con $800 al mes, la retención sería de $34.47 sin la deducción y
  de $21.14 con ella.

## 6. Comprobantes por año

**Pantalla:** Impuesto → Comprobantes (`/app/ingresos/renta/comprobantes?anio=`). Se exporta a PDF y Excel.

- Lista los gastos deducibles del año y dice cuáles no tienen factura y por cuánto. Se adjunta desde ahí o desde el gasto.
- Un gasto tiene comprobante si se registró leyendo un recibo (`receipt_url`) o si tiene una imagen o un PDF adjunto. Una nota de voz no cuenta.
- La constancia de retención y otros papeles que no son de un gasto van en «Documentos del año»: `attachments` con
  `entity_type = 'tax_year'` y el año en `entity_id` (`lib/tax/receipts.ts`).
- **La falta de comprobante no cambia la estimación**, solo se avisa.
- Los archivos cuentan para el límite del plan: el gratuito permite 10 en total y Plus 1,000 (`packages/shared/src/config/plans.ts`).
  Las fotos leídas como recibo se guardan con su gasto y no cuentan.

## 7. Recordatorio de la declaración

- Del 1 de marzo al 30 de abril, en Inicio. La última semana sale como urgente.
- En el reporte mensual que se envía por correo en los primeros días de marzo y de abril, a quien lo tiene activado. No hay un correo aparte.
- Solo a quien vive en El Salvador y registró ingresos cobrados el año anterior. No calcula si está obligado a declarar: lo lleva a la
  pantalla que lo dice.
- Se quita con «Ya presenté mi declaración», que se guarda en `tax_records` con `fiscal_period = 'declarada'` (`lib/tax/filing.ts`).

## 8. Lo que sigue

| Tarea | Modelo |
|---|---|
| Revisar cada enero la tabla, el aguinaldo exento y el plazo (§2) | Sonnet |
