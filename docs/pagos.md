# Cobrar Plus: trámites y medios de pago

Guía para empezar a cobrar **$4.99 al mes o $39.99 al año**. Consultado el **2026-12-26**.

Supone que quien cobra es una **persona natural domiciliada en El Salvador**. Si se cobra con una sociedad, cambian los
documentos y las obligaciones.

- ✔ = leído en la página o el texto oficial (ver [Fuentes](#fuentes)).
- ⚠ = sin confirmar: pregúntalo antes de decidir.

No es asesoría legal ni tributaria. Los puntos de las secciones 2 y 3 los debe confirmar un contador y un abogado.

---

## 1. Ruta recomendada

| # | Paso | Quién | Listo |
|---|---|---|---|
| 1 | Reunirte con un contador (sección 2) | Tú | ☐ |
| 2 | Tener cuenta en Banco Agrícola a tu nombre | Tú | ☐ |
| 3 | Afiliarte a Wompi (sección 4.1) | Tú | ☐ |
| 4 | Poner tus datos en las páginas de privacidad y términos ([`legal/README.md`](legal/README.md)) | Tú y abogado | ☐ |
| 5 | Conectar Wompi a la app y probar en modo de desarrollo (sección 6) | Claude | ☐ |
| 6 | Avisar a los usuarios 30 días antes | Tú | ☐ |
| 7 | Encender el cobro (sección 7) | Tú | ☐ |

**Empieza solo con Wompi y transferencia.** Cada medio más es más código, más pagos que cuadrar y otro nombre en la política
de privacidad. Los demás se agregan cuando alguien los pida.

**Sin prisa:** la app sigue en acceso anticipado y la idea es cobrar cuando unas 30 personas la usen cada semana y al menos 10
digan que pagarían (`MD/FLOWFINANCE-SPEC.md` §6).

---

## 2. Antes de cobrar: impuestos y registro

### IVA

⚠ La Ley del IVA (art. 28) excluye de ser contribuyente a la persona natural que cumpla **las dos** condiciones:

- ventas menores de ₡50,000 (**$5,714.29**) en los doce meses anteriores, y
- activo total menor de ₡20,000 (**$2,285.71**).

Las cifras salen de un resumen de búsqueda sobre la ley y la DGII; no pude abrir el texto oficial. Confírmalas.

| Si te toca | Consecuencia |
|---|---|
| **No ser contribuyente** | No cobras IVA ni emites factura electrónica. Hay que **quitar «IVA incluido»** de los precios de la app |
| **Ser contribuyente** | Registro (NRC), declaración mensual y **factura electrónica (DTE)** por cada venta |

La factura electrónica se revisa en [factura.gob.sv](https://factura.gob.sv/conozca-fecha-para-ser-emisor/) con tu DUI o NIT.
✔ Hacienda ofrece un sistema gratuito para quien emite hasta 500 documentos al mes.

### Qué preguntarle al contador

1. ¿Soy o seré contribuyente de IVA con esta venta? ¿Y con mis otros ingresos y bienes?
2. ¿Debo inscribirme como comerciante o sacar matrícula en el CNR?
3. ¿Cómo declaro la renta de estas ventas? ¿Hay pago a cuenta mensual?
4. ¿Qué comprobante entrego a quien paga?
5. ¿Cómo registro las comisiones y las retenciones que descuenta el proveedor de pagos?
6. ¿Cuánto tiempo debo guardar el registro de cada pago? Hoy, al eliminar una cuenta, sus pagos anotados se borran.

---

## 3. Lo que exige la ley al vender por internet

✔ Ley de Protección al Consumidor (LPC, reformada en 2019) y Ley de Comercio Electrónico (LCE, Decreto 463).

| Obligación | Artículo | En la app |
|---|---|---|
| Publicar nombre, **NIT**, dirección, teléfono y correo | LPC 21-A c · LCE 25 | Las páginas legales tienen los datos **menos el NIT** |
| Términos con medios de pago, retracto y devolución de pagos | LPC 21-A d | Falta el apartado de cobro |
| Mostrar el resumen y el total antes de pagar | LPC 21-B a · LCE 16 | Falta: va con la pantalla de pago |
| Enviar el comprobante por correo | LCE 17 | Falta |
| **Retracto de 8 días** y devolver el dinero en 15 | LPC 13-A | Falta escribir la regla |
| Devolver el cobro si no se prestó el servicio o se cobró mal | LPC 13-D | Falta escribir la regla |
| Darse de baja con la misma facilidad; se hace efectiva en 10 días | LPC 13-B | Sin renovación automática no hay nada que cancelar |
| **No renovar solo** sin consentimiento por escrito | LPC 4 o · 18 k | Se vende por periodos prepagados |
| Avisar 30 días antes de que termine el contrato (⚠ en un plan de un mes coincide con la compra: preguntar al abogado) | LPC 13-B | Falta el correo de aviso |
| Informar qué certifica la seguridad del sitio | LPC 21-A b | Falta en los términos |
| Advertir que solo pague el titular de la tarjeta | LPC 21-A e | Falta en la pantalla de pago |

**Propuesta para el retracto** (confirmarla con el abogado): devolver el total a quien lo pida dentro de los 8 días, sin
preguntas. La ley condiciona el retracto a que el servicio no se haya empezado a usar, pero con estos montos discutirlo cuesta
más que devolverlo.

---

## 4. Los medios de pago

### Comparación

| Medio | Comisión en $4.99 | En $39.99 | Activa Plus solo |
|---|---|---|---|
| Transferencia (Transfer365) | $0 | $0 | No, se anota a mano |
| **Wompi** | $0.17 | $1.40 | Sí |
| Bitcoin con Blink | ~0.5 % al pasar a dólares | igual | Sí |
| Pagadito | ~$0.50 + impuesto | ~$2.25 + impuesto | ⚠ |
| PayPal | $0.57 | $2.46 | Sí |
| n1co | ⚠ no publicada | ⚠ | ⚠ |

Son cuentas con la tarifa publicada; las retenciones de impuestos van aparte. **El pago anual rinde más** con cualquier
proveedor que cobra un fijo.

### 4.1 Wompi (Banco Agrícola): el primero

**Cómo funciona:** el cliente paga con tarjeta en un enlace; Wompi avisa a la app y deposita el neto en tu cuenta de Banco
Agrícola.

**Requisitos** ✔
- Persona natural o empresa domiciliada en El Salvador.
- Cuenta de depósito **en Banco Agrícola a tu nombre**, con los datos al día. Si no la tienes: cuenta digital en la banca móvil
  o en agencia (2210-0000).
- ⚠ Antigüedad de la cuenta: una página no pide mínimo y otra pide **6 meses**.
- ⚠ Documentos: no los publican. Lleva DUI y NIT.

**Pasos** ✔
1. Regístrate en [wompi.sv](https://wompi.sv/) como «persona natural» con tu correo.
2. Activa la cuenta (hasta 24 horas).
3. En el panel, agrega tu cuenta en «Mis Cuentas Bancarias».
4. Crea un «aplicativo» con la dirección de la app y ponlo «En Vivo».
5. Ahí se obtienen el **App ID** y el **API Secret**. **No me los pegues en el chat:** van en el servidor.

**Costo y plazos:** 3.5 % por cobro, sin mensualidad. Descuentan además retenciones de ley. ⚠ El depósito es diario o al día
hábil siguiente, y el primero tarda 1 día hábil o 7 días según la página. En contracargos pueden retener hasta 120 días.

**Pregunta antes** (WhatsApp o teléfono 2514-7000, soporte@wompi.sv):
1. ¿Qué antigüedad de cuenta y qué documentos piden hoy?
2. ¿Aceptan una venta de suscripción digital?
3. ¿Qué retenciones aplican a una persona natural sin IVA y cuánto queda de $4.99?
4. ¿Se puede pagar en bitcoin desde el mismo enlace y cuánto cuesta?
5. ¿Cómo se devuelve un cobro (retracto)?

### 4.2 Transferencia o Transfer365: sirve sin integrar nada

**Cómo funciona:** la persona te transfiere, te manda el comprobante y tú anotas el pago (sección 7).

**Necesitas** ✔ una cuenta en un banco del país. Con Transfer365 basta el celular ligado a la cuenta; no tiene costo entre
bancos y funciona todos los días a toda hora.

**Cuidado:** activa Plus solo cuando veas el dinero en tu cuenta, no con la captura. Pide que pongan su correo en el concepto.

### 4.3 PayPal: para quien paga desde fuera

**Cómo funciona:** el cliente paga con su cuenta o tarjeta; el dinero queda en PayPal y lo retiras a tu banco.

**Costo** ✔ (tabla del 2026-05-28): **5.40 % + $0.30** por cobro. Retiro a un banco salvadoreño: **0.50 %, mínimo $10 por
retiro**: conviene juntar y retirar pocas veces. Existe una tarifa de micropagos (6.50 % + $0.05) para casos aprobados.

**Pasos**
1. Abre una cuenta **Empresa** en [paypal.com/sv](https://www.paypal.com/sv/home).
2. Confirma el correo, completa tus datos y vincula tu banco.
3. ⚠ No pude leer sus requisitos (la página rechaza consultas automáticas): ten a mano DUI, NIT y referencia bancaria.

**Pregunta antes:** ¿una cuenta salvadoreña puede usar Suscripciones y avisos automáticos (webhooks)? ¿Retienen fondos a
cuentas nuevas? ¿Cuánto tarda el retiro?

### 4.4 Bitcoin

**Cómo funciona:** el cliente paga por Lightning; llega a tu monedero y puedes pasarlo a dólares. No hay cobro recurrente: solo
periodos prepagados, mejor el anual. ⚠ Aceptarlo es voluntario desde 2025.

Antes de integrarlo, **revisa si la opción de bitcoin de Wompi te basta**: es la misma integración.

**Con [Blink](https://dashboard.blink.sv)** (salvadoreña) ✔
1. Regístrate con tu número de teléfono.
2. Crea una llave de API con permisos de lectura y recepción. **Nunca de envío** en el servidor.
3. Costo: 0.50 % al pasar a dólares.
4. ⚠ Pregunta (support@blink.sv): ¿hay cuenta de comercio y qué verificación pide?, ¿cómo saco los dólares a un banco
   salvadoreño?, ¿qué límites hay?

**BTCPay Server** no cobra comisión, pero hay que mantener un servidor propio. No lo recomiendo para esta etapa.

### 4.5 Pagadito

**Cómo funciona:** el cliente paga con tarjeta; se abona a tu cuenta Pagadito (hasta 15 días o lo que te fijen) y de ahí lo
retiras. Es una empresa de Panamá que atiende en El Salvador. Anuncia cobros recurrentes.

**Documentos como persona natural** ✔: identidad, documento tributario, comprobante de domicilio, referencia bancaria y validar
una tarjeta.

**Pasos**
1. Regístrate en [pagadito.com/registrar](https://www.pagadito.com/registrar).
2. Entrega los documentos.
3. Para cobrar en la web piden validar la integración; hay ambiente de pruebas en
   [sandbox.pagadito.com](https://sandbox.pagadito.com).

**Costo** ✔: apertura $1; $0.25 + 5 % + impuesto por cobro; retiro $0.29 o $0.60; $50 por contracargo sin reclamo. ⚠ Otra
página suya dice que la comisión se fija a cada comercio.

**Contacto:** +503 2264-7032 · WhatsApp +503 7720-2990 · soporte@pagadito.com

**Pregunta antes:** comisión exacta, si avisan cada cobro a la app con referencia propia, y si aceptan sin registro de IVA.

### 4.6 n1co

**Cómo funciona:** el cliente paga con tarjeta y depositan el neto en tu cuenta. Empresa salvadoreña (N1CO Technologies, S.A.
de C.V.).

**Documentos** (según su sitio; confírmalos): DUI, NIT, comprobante de cuenta bancaria, recibo de agua, luz o teléfono de menos
de dos meses, logo y redes. Tarjeta de IVA si declaras IVA.

**Pasos**
1. Llena el [formulario para comercios](https://n1co.com/comercios/n1cobusiness/sv).
2. Un asesor te contacta; entregas documentos y aceptas los términos.
3. Te dan las credenciales.

**Costo:** sin mensualidad; comisión que se acuerda contigo y un cargo por la verificación de la tarjeta en línea. La cuenta se
inactiva tras 90 días sin transacciones.

**Contacto:** +503 2303-1000 · WhatsApp +503 2408-6126

**Pregunta antes:** comisión exacta, si la API avisa cada cobro con referencia propia, y si hay ambiente de pruebas.

### 4.7 Descartados

- **Stripe:** El Salvador no está en su lista de países.
- **Paddle** (5 % + $0.50): solo tendría sentido para vender fuera, y habría que preguntar si aceptan esta app.

---

## 5. Preguntas para cualquier proveedor

1. ¿Aceptan a una persona natural y una suscripción digital?
2. ¿Cuánto me queda exactamente de un cobro de $4.99 y de uno de $39.99, con retenciones?
3. ¿Cuándo llega el dinero a mi banco?
4. ¿Avisan a mi app cada pago, con una referencia mía y una firma que se pueda comprobar?
5. ¿Hay ambiente de pruebas?
6. ¿Cómo se devuelve un cobro y qué cuesta un contracargo?
7. ¿Con cuánto aviso cambian las comisiones y cómo doy de baja la cuenta?

---

## 6. Lo que hay que programar al conectar un proveedor

Ya está hecho: Plus por periodos, el registro de pagos que no suma dos veces el mismo cobro, los 3 meses de cortesía y los
candados.

Falta, y lo hace Claude cuando tengas la cuenta:

- Pantalla de pago con resumen, total y aviso del titular de la tarjeta.
- Aviso de pago del proveedor, comprobando la firma, que llame a `add_plus_months`.
- Comprobante por correo y aviso 30 días antes de que venza.
- NIT en las páginas legales y apartado de cobro, retracto y devoluciones en los términos.
- El proveedor en la política de privacidad.
- Pruebas en el modo de desarrollo antes de cobrar de verdad.

---

## 7. Encender el cobro y anotar pagos

En el SQL Editor de Supabase. Requiere la migración `20261229000000_plus_periods_and_locks` aplicada.

**Encender**, en este orden:

1. 30 días antes, avisar a los usuarios.
2. El día que se empieza a cobrar, dar los 3 meses a quienes ya estaban (solo funciona una vez):

   ```sql
   select public.grant_launch_gift();
   ```

3. Después, poner los candados (con `false` se quitan):

   ```sql
   update public.app_flags set enabled = true where name = 'plus_locks';
   ```

**Anotar un pago** por transferencia (número de comprobante, meses y monto):

```sql
select public.add_plus_months(id, 'transfer', 'COMPROBANTE-123', 1, 4.99)
  from public.users where email = 'persona@ejemplo.com';
```

**Devolver un pago:** devuelve el dinero y quita el tiempo a mano. Esto le quita **todo** el Plus que le quede. El pago queda
anotado; guarda aparte el comprobante de la devolución.

```sql
update public.users set plus_until = now() where email = 'persona@ejemplo.com';
```

---

## Fuentes

- Ley de Protección al Consumidor (reformada 2019):
  [Defensoría del Consumidor](https://www.defensoria.gob.sv/wp-content/uploads/2019/05/LPC.pdf)
- Ley de Comercio Electrónico, Decreto 463:
  [Asamblea Legislativa](https://www.asamblea.gob.sv/sites/default/files/documents/decretos/BAA0E931-E117-487D-8900-A1D9876D5FBE.pdf)
- Ley del IVA, art. 28:
  [texto en Aduanas](https://sitio.aduana.gob.sv/wp-content/uploads/download-manager-files/DC5100_LEY_DE_IMPUESTO_A_LA_TRANSFERENCIA_DE_BIENES_MUEBLES_Y_A_LA_PRESTACION_DE_SERVICIOS_-IVA.pdf) (sin abrir),
  [resumen de Consortium Legal](https://consortiumlegal.com/2026/05/11/sujetos-excluidos-iva-obligaciones-contribuyente/)
  (sin abrir)
- Factura electrónica: [factura.gob.sv](https://factura.gob.sv/)
- Wompi: [preguntas frecuentes](https://wompi.sv/soporte/faq), [términos](https://wompi.sv/TerminosCondiciones/Comercio),
  [avisos](https://docs.wompi.sv/webhook/validar-webhook)
- PayPal: [comisiones](https://www.paypalobjects.com/marketing/ua/pdf/row/row-es-merchant-fees-28-may-2026.pdf)
- Transfer365: [BCR](https://www.bcr.gob.sv/transfer-365/)
- Blink: [documentación](https://dev.blink.sv/)
- Pagadito: [condiciones](https://www.pagadito.com/contenido/ACUERDOS_Y_CONDICIONES_DE_USO),
  [cargos](https://www.pagadito.com/contenido/CARGOS)
- n1co: [preguntas frecuentes](https://n1co.com/ayuda/preguntas-frecuentes),
  [términos](https://n1co.com/terminos-y-condiciones-business/)
