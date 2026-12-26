import { PLANS } from '@flowfinance/shared/config';
import { REFUND_DAYS } from '@/lib/payments/config';
import { MINIMUM_AGE, type LegalInfo } from './info';

/** Términos de uso. Lo del apartado 7 sigue a la Ley de Protección al Consumidor (docs/pagos.md §3). */
export const termsOfUse = (info: LegalInfo) => `
## 1. Quién presta el servicio

${info.name}, con domicilio en ${info.address}, El Salvador${info.nit ? `, NIT ${info.nit}` : ''}. Contacto: ${info.email}, teléfono ${info.phone}. Al crear una cuenta aceptas estos términos y la [política de privacidad](/privacidad).

## 2. Qué es y qué no es

NovaCashtera te ayuda a registrar y entender tus finanzas personales.

- **No es un banco ni una financiera.** No guarda ni mueve dinero, no presta y no cobra deudas por ti.
- **No es asesoría** financiera, tributaria, contable ni legal. Los cálculos de renta, AFP, ISSS, intereses y proyecciones son estimaciones: compruébalos con tu banco, tu contador o el Ministerio de Hacienda antes de decidir.
- **MiCartera usa inteligencia artificial** y puede equivocarse, también al leer recibos o clasificar gastos. Revisa lo que propone.

## 3. Tu cuenta

- Debes tener ${MINIMUM_AGE} años o más y dar un correo tuyo.
- Cuida tu contraseña. Recomendamos activar la verificación en dos pasos.
- Avísanos a ${info.email} si crees que alguien entró a tu cuenta.

## 4. Tus datos son tuyos

Lo que registras te pertenece. Nos das permiso para usarlo solo en lo necesario para prestarte el servicio, como explica la política de privacidad. Eres responsable de que lo registrado sea correcto.

## 5. Datos de otras personas

Si registras a alguien o activas correos para esa persona:

- Declaras que tienes su permiso y que la deuda y sus montos son reales.
- No puedes usar los correos para acosar, amenazar ni avergonzar.
- Quien los recibe puede darse de baja, y lo respetaremos.

El estado de cuenta refleja lo que tú registraste; no es una resolución ni prueba por sí mismo de una deuda.

## 6. Uso permitido

No intentes entrar a cuentas ajenas, saltarte los límites, sobrecargar el servicio, enviar correos no deseados ni usar la app para algo ilegal. Podemos suspender una cuenta que lo haga; salvo urgencia, avisaremos antes y podrás responder.

## 7. Planes y precios

Hay un plan Gratis, con cupos mensuales y un límite diario en las funciones con inteligencia artificial, y un plan Plus de pago con cupos más grandes y más funciones. Mientras la app no te muestre la opción de pagar, no se cobra nada.

- **Precio:** $${PLANS.plus.priceMonthlyUsd} por un mes o $${PLANS.plus.priceAnnualUsd} por un año. Es el total que pagas, y lo ves antes de confirmar.
- **Cómo se paga:** por adelantado, con los medios que muestre la pantalla de pago, como tarjeta por medio de Wompi o transferencia bancaria. Paga solo con una tarjeta o cuenta a tu nombre.
- **Entrega:** Plus se activa al confirmarse el pago; una transferencia se revisa a mano. Te enviamos el comprobante por correo.
- **No se renueva solo:** no guardamos tu tarjeta ni hacemos cargos automáticos. Te avisamos antes de que termine el periodo; si no vuelves a pagar, pasas a Gratis y no pierdes lo registrado.
- **Retracto y devolución:** puedes pedir la devolución del total dentro de los ${REFUND_DAYS} días de tu pago, desde Tu plan o escribiendo a ${info.email}. Devolvemos el dinero en un máximo de 15 días y se quita el tiempo de Plus de ese pago.
- **Cobros equivocados:** si se te cobró de más, dos veces o no se activó Plus, escríbenos y lo corregimos o devolvemos el dinero.
- **Seguridad:** la conexión viaja cifrada. El sitio no cuenta con una certificación de un tercero.

## 8. Disponibilidad

Trabajamos para que la app funcione siempre, pero puede haber interrupciones, mantenimiento o fallas de terceros. Hacemos copias de respaldo; aun así, exporta los reportes que no quieras perder.

## 9. Responsabilidad

Respondemos por los daños que cause nuestro incumplimiento, dentro de lo que dispone la Ley de Protección al Consumidor. No respondemos por decisiones tomadas solo con las estimaciones de la app, por datos mal registrados ni por pagos o acuerdos entre tú y otras personas.

## 10. Terminar

Puedes dejar de usar la app y eliminar tu cuenta cuando quieras. Si cerramos el servicio, avisaremos con al menos 30 días para que descargues tus datos.

## 11. Cambios

Avisaremos por correo y en la app antes de aplicar cambios importantes. Si no estás de acuerdo, puedes eliminar tu cuenta.

## 12. Ley aplicable

Rigen las leyes de El Salvador. Puedes acudir a la Defensoría del Consumidor o a los tribunales competentes.
`;
