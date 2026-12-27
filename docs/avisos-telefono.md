# Avisos en el teléfono

Un aviso por la mañana (8:00 a. m. de El Salvador) en el teléfono o la computadora de quien lo active, aunque no abra la app. No usa IA ni tiene costo por envío.

## Qué avisa

| Qué | Cuándo |
|---|---|
| Pago de tarjeta o deuda | 3 días antes y el día anterior |
| Suscripción | El día anterior al cobro |
| Préstamo por cobrar, ingreso esperado | Ese día |
| Movimiento fijo que pide confirmar el monto | El día que toca |
| Categoría del presupuesto cerca del límite (el porcentaje elegido en el presupuesto: 50, 70, 80 o 90; 80 si no se cambia) o gastada por completo | Una vez por cada nivel, en el aviso de la mañana siguiente |

- Es uno solo al día, aunque haya varias cosas; sin pendientes no llega nada.
- Se lee con el teléfono bloqueado: no lleva montos ni nombres de personas.
- Se activa en Configuración → Avisos en el teléfono, o desde el resumen de Inicio. Al activar manda uno de prueba.
- En iPhone y iPad hace falta instalar la app primero (iOS 16.4 o posterior); la pantalla lo explica.
- En la misma pantalla se apaga cada tipo por separado (tarjetas y deudas, suscripciones, préstamos, ingresos, movimientos fijos, presupuesto). Vale para la persona, no para un dispositivo; se guarda en `user_settings.notif_channels.push_muted`, así un tipo nuevo llega encendido.
- Al cerrar sesión, ese dispositivo deja de recibirlos. Un teléfono perdido se quita desde la misma pantalla.

## Cómo funciona

1. El navegador entrega una suscripción (dirección y llaves de cifrado). Se guarda en `devices`, tabla que ya existía: **sin migración**.
2. La tarea diaria `/api/cron/loan-reminders` llama a `sendDailyNotices` (`apps/web/src/lib/push/daily.ts`). No hay otro cron.
3. Cada envío queda en `notifications` (`channel = 'push'`, `metadata.day`), y por eso no se repite si la tarea corre dos veces. `metadata.budget` guarda qué niveles del presupuesto ya se dijeron.
4. `public/sw.js` muestra el aviso y abre la página que corresponde.

El contenido viaja cifrado: Google, Apple, Mozilla o Microsoft solo lo entregan.

## Encenderlo en el servidor

Encendido en producción desde el 2026-12-26. Depende de dos variables en `.env.production`: `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`. Sin ellas, los avisos no aparecen en ninguna pantalla. Se generan **en el servidor**, sin mostrarlas, y se recrea el contenedor (no hace falta recompilar). La privada no se copia a ningún otro lado. Si algún día se cambian, cada persona tiene que volver a activar los avisos.

## Para quien toque este código

- La tarea corre con la llave de servicio, que ve a todos los usuarios: cada consulta nueva debe filtrar por `user_id`. Una prueba lo revisa (`push.test.ts`).
- El servidor solo envía a los servicios de avisos conocidos (`subscription.ts`): la dirección la escribe el navegador y no es de confianza.
- Google puede responder 410 los primeros segundos de una alta nueva y después reconocerla (medido: hasta 9 s). Por eso `sendFirst` insiste. En el envío diario, un 404 o 410 sí significa que el dispositivo ya no existe, y se borra.
- Playwright no sirve para probar la recepción: descarta los avisos. Con un Chrome normal y un perfil temporal sí llegan.
