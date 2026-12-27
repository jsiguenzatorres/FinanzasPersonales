import { MINIMUM_AGE, type LegalInfo } from './info';

const CAPTCHA_PROVIDER =
  '| Cloudflare (Turnstile) | En los formularios de acceso, comprobar que no eres un robot; recibe datos técnicos del navegador y la dirección IP | [cloudflare.com](https://www.cloudflare.com/privacypolicy/) |\n';

const CARD_PROVIDER =
  '| Wompi (Banco Agrícola, El Salvador) | Cobrar con tarjeta; recibe el monto y un número de pedido, y le das tus datos de pago directamente | [wompi.sv](https://wompi.sv/) |\n';

/**
 * Política de privacidad y aviso de privacidad (arts. 7 y 24 del D.L. 144). Si la app empieza a enviar un dato nuevo, a
 * usar otro proveedor o a dar otro uso a la IA, se actualiza aquí en el mismo PR (pendientes en docs/legal/README.md).
 */
export const privacyPolicy = (info: LegalInfo, { captcha = false, cards = false } = {}) => `
## 1. Quién responde por tus datos

${info.name}, con domicilio en ${info.address}, El Salvador${info.nit ? `, NIT ${info.nit}` : ''}. Correo: ${info.email}. Teléfono: ${info.phone}.

Delegado de protección de datos: ${info.dpoName}, ${info.dpoEmail}.

## 2. Qué datos guardamos

- **Tu cuenta:** nombre, correo y contraseña. La contraseña se guarda cifrada de forma irreversible; no podemos verla. Si activas entrar con huella o rostro, guardamos solo una clave pública de tu dispositivo: tu huella y tu rostro no salen de él.
- **Si quieres decirlo**, si eres mujer u hombre: solo cambia el icono de MiCartera y puedes quitarlo en tu perfil.
- **Tus finanzas, tal como las escribes o importas:** ingresos, gastos, cuentas, tarjetas, deudas, préstamos, inversiones, presupuestos, metas y viajes. No nos conectamos a tu banco y no pedimos claves bancarias ni números completos de tarjeta.
- **Archivos:** fotos de recibos y comprobantes.
- **Si pagas Plus:** fecha, monto, medio de pago y número de comprobante o transacción. No vemos ni guardamos el número de tu tarjeta.
- **Personas a las que prestas o con las que compartes:** nombre, correo y lo que te deben.
- **Lo que hablas con MiCartera**, nuestro asistente.
- **Cuántas veces usas las funciones de inteligencia artificial**, para aplicar los cupos, y tu respuesta a la encuesta de planes.
- **Datos técnicos** mínimos para que el servicio funcione, como la dirección IP y los errores.

Tus finanzas pueden revelar aspectos de tu vida privada. Las tratamos con el cuidado que la ley pide para los datos sensibles, y no estás obligado a registrar ningún dato que prefieras no compartir.

## 3. Para qué los usamos

| Para qué | Con qué fundamento |
|---|---|
| Llevar tus cuentas, calcular reportes y avisarte de pagos y límites | El servicio que nos pides |
| Enviarte correos de acceso, avisos y tu reporte mensual | El servicio que nos pides; puedes apagar los reportes |
| Cobrar Plus, enviarte el comprobante y avisarte antes de que termine | El servicio que nos pides |
| Funciones con inteligencia artificial (sección 4) | Tu consentimiento |
| Enviar recordatorios y estados de cuenta a quien te debe, si lo activas | Tu instrucción y el permiso de esa persona |
| Proteger el servicio y corregir errores | Seguridad del servicio |

No vendemos tus datos, no mostramos publicidad y no usamos herramientas de seguimiento.

## 4. Inteligencia artificial

Algunas funciones envían datos a proveedores de inteligencia artificial para darte una respuesta:

| Función | Qué se envía |
|---|---|
| MiCartera, el asistente | Tu pregunta y los datos financieros necesarios para responderla: saldos, tarjetas, presupuesto y movimientos |
| Nota de voz a MiCartera y respuestas en audio | El audio que grabas y el texto que pides escuchar |
| Leer un recibo | La foto |
| Sugerir categoría de un gasto o tipo de ingreso | El comercio, la descripción y el monto |
| Detectar suscripciones | Comercios, montos y fechas de tus gastos |
| Itinerario de viaje | Destino, fechas, viajeros, presupuesto y preferencias |

Estas funciones necesitan tu permiso, y puedes usar la app sin darlo. No enviamos tu contraseña. Puedes apagarlas cuando quieras en Configuración → Inteligencia artificial. Las respuestas pueden equivocarse; no son asesoría financiera, legal ni tributaria.

## 5. Quién más recibe datos

Usamos estos proveedores, que pueden tratar los datos fuera de El Salvador, sobre todo en Estados Unidos:

| Proveedor | Para qué | Su política |
|---|---|---|
| Supabase (Virginia, Estados Unidos) | Base de datos, acceso y archivos | [supabase.com](https://supabase.com/privacy) |
| Hostinger | Servidor de la app y copias de respaldo | [hostinger.com](https://www.hostinger.com/legal/privacy-policy) |
| Resend | Envío de correos | [resend.com](https://resend.com/legal/privacy-policy) |
| Google, Apple, Mozilla o Microsoft, según tu teléfono o navegador | Entregar los avisos en el teléfono, si los activas; el contenido va cifrado y no pueden leerlo | La de tu teléfono o navegador |
| Have I Been Pwned | Al crear o cambiar tu contraseña, revisar que no esté filtrada; recibe solo 5 caracteres de una huella, nunca la contraseña | [haveibeenpwned.com](https://haveibeenpwned.com/Privacy) |
${captcha ? CAPTCHA_PROVIDER : ''}${cards ? CARD_PROVIDER : ''}| OpenRouter, con modelos de Anthropic y Google, solo con proveedores que no guardan ni entrenan con tus datos | Inteligencia artificial | [openrouter.ai](https://openrouter.ai/privacy) |
| Google, de forma directa, para los itinerarios, la voz y cuando el anterior falla | Inteligencia artificial | [google.com](https://policies.google.com/privacy) |
| Open-Meteo | Clima de tus viajes; recibe el destino | [open-meteo.com](https://open-meteo.com/en/terms) |
| CoinGecko | Precio de criptomonedas; recibe qué moneda se consulta | [coingecko.com](https://www.coingecko.com/en/privacy) |

Fuera de esta lista, solo entregaremos datos si una autoridad competente lo exige conforme a la ley.

## 6. Si alguien registró tus datos

Si te prestaron dinero, quien te prestó pudo escribir tu nombre, tu correo y el saldo. Con tu correo puedes entrar al [portal](/portal) a ver tu estado de cuenta o eliminar tu acceso. Cada correo automático sobre tu deuda trae un enlace para dejar de recibirlos, y puedes pedirnos ver, corregir o eliminar tus datos (sección 8). A veces no podremos borrar todo, porque el registro también es de quien te prestó; te lo explicaremos.

## 7. Cuánto tiempo los guardamos

- Mientras tengas tu cuenta.
- Puedes eliminarla en Configuración → Mis datos. Borramos tus datos y archivos en ese momento.
- Las copias de respaldo duran un mes y luego se borran.
- Guardamos un registro de lo que eliminas, por seguridad, durante doce meses.

## 8. Tus derechos

Puedes pedir, sin costo:

- **Acceso:** saber qué datos tenemos y recibir una copia.
- **Rectificación:** corregirlos.
- **Cancelación y olvido:** que los eliminemos.
- **Oposición:** que dejemos de usarlos para algo.
- **Limitación:** que los conservemos sin usarlos, mientras se resuelve una duda.
- **Portabilidad:** recibirlos en un formato que puedas llevar a otro servicio.
- **Retirar tu consentimiento** en cualquier momento. Lo aplicamos en cinco días hábiles.

Escribe a ${info.dpoEmail} con tu nombre, cómo contactarte, qué pides y un documento que compruebe quién eres. Respondemos en 20 días hábiles; si hace falta más tiempo, te avisaremos y serán como máximo otros 20. Si no quedas conforme, puedes denunciarlo ante la Agencia de Ciberseguridad del Estado.

## 9. Cómo los protegemos

- La conexión viaja cifrada.
- La base de datos separa la información de cada usuario, y los archivos son privados.
- Puedes activar la verificación en dos pasos en Configuración.
- Hacemos copias de respaldo.

Ningún sistema es infalible. Si una vulneración afecta tus datos, te avisaremos, junto con las autoridades, en un máximo de 72 horas desde que lo sepamos.

## 10. Cookies

Usamos solo las necesarias para mantener tu sesión abierta. También guardamos en tu navegador si ya cerraste el aviso para instalar la app. No hay cookies de publicidad ni de análisis.

## 11. Menores de edad

La app es para personas de ${MINIMUM_AGE} años o más.

## 12. Cambios

Si cambiamos algo importante, te avisaremos por correo y dentro de la app antes de que se aplique. Si el cambio incluye un uso nuevo de tus datos, te volveremos a pedir permiso.
`;
