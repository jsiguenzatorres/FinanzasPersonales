# Qué hacer ante una vulneración de datos

> **Borrador del 2026-12-25**, escrito por Claude a partir de la ley y de cómo funciona la app. Falta la revisión de un abogado y
> llenar lo que está entre `[corchetes]`.

**Vulneración** es cualquier daño, pérdida, alteración, destrucción, acceso o uso no autorizado de datos personales, aunque sea
accidental (Ley para la Protección de Datos Personales, art. 25). También lo es una copia de la base extraviada o un correo con el
estado de cuenta enviado a la persona equivocada.

**Plazo: 72 horas** desde que se conoce el hecho para avisar a la Agencia de Ciberseguridad del Estado (ACE), a la Fiscalía General
de la República y a las personas afectadas. En ese mismo plazo hay que empezar la revisión. No esperes a saberlo todo.

## Responsables

| Quién | Dato |
|---|---|
| Responsable de los datos | `[nombre y teléfono]` |
| Delegado de protección de datos | `[nombre y contacto]` |
| Abogado | `[nombre y teléfono]` |
| Canal de la ACE para notificar | `[confirmar con la ACE]` |
| Canal de la Fiscalía | `[confirmar]` |

## Primera hora: contener

1. **Anota la fecha y la hora en que te enteraste.** Desde ahí corren las 72 horas.
2. **No borres nada.** Guarda antes los registros del servidor (`docker logs finanzaspersonales-web`) y los de Supabase (Logs).
3. Corta el acceso según el caso:

| Qué pasó | Qué hacer |
|---|---|
| Se filtró una clave de Supabase | Rotarla en Supabase → API Keys, ponerla en el `.env.production` del servidor y recrear el contenedor |
| Se filtró la contraseña de la base | Cambiarla en Supabase → Database y en `.env.backup` |
| Se filtró otra clave (OpenRouter, Google, Resend) | Revocarla en ese proveedor y crear otra |
| Entraron a la cuenta de un usuario | Cerrar sus sesiones, cambiar su contraseña y activar la verificación en dos pasos |
| Entraron al servidor | Cambiar las claves SSH y **todas** las del `.env.production`; avisar a los otros proyectos que viven en ese servidor |
| Un error de la app muestra datos ajenos | Detener el contenedor hasta corregirlo |
| Se perdieron o alteraron datos | Detener el contenedor y restaurar con `docs/respaldos.md` |

## Primeras 24 horas: medir

- [ ] Qué datos: correos, movimientos, deudas, archivos adjuntos
- [ ] De quién: usuarios y también **personas que no usan la app** (deudores, familiares y contactos registrados)
- [ ] Desde cuándo y hasta cuándo, y cómo ocurrió
- [ ] Si los datos salieron o solo quedaron expuestos

## Antes de 72 horas: avisar

El aviso debe ser claro y sencillo. Contenido mínimo:

| | ACE | Personas afectadas |
|---|---|---|
| a) Qué pasó | Sí | Sí |
| b) Qué datos quedaron comprometidos | Sí | Sí |
| c) Qué se corrigió de inmediato | Sí | No es obligatorio |
| d) Qué puede hacer la persona para protegerse | Sí | Sí |
| e) Dónde obtener más información | Sí | Sí |

A la Fiscalía también se le avisa; la ley no detalla el contenido, así que conviene enviarle lo mismo que a la ACE.

### Texto para las personas afectadas

> **Asunto:** Aviso importante sobre tus datos en NovaCashtera
>
> Hola, `[nombre]`:
>
> El `[fecha]` supimos que `[qué pasó, en una frase]`. Esto afectó estos datos tuyos: `[lista]`.
>
> Te recomendamos `[cambiar tu contraseña / activar la verificación en dos pasos / desconfiar de mensajes que mencionen tus deudas]`.
> Nunca te pediremos tu contraseña ni códigos por correo o teléfono.
>
> Si tienes preguntas, escríbenos a `[correo]` o llámanos al `[teléfono]`.

Si se filtraron correos, este aviso debe salir de la dirección habitual y no pedir que se pulse ningún enlace.

## Después: documentar

La ley obliga a documentar cada caso, y la ACE puede pedirlo. Guardarlo **fuera del repositorio**, sin datos de los afectados:

- Fecha del hecho y fecha en que se conoció
- Motivo y hechos
- Efectos: cuántas personas y qué datos
- Medidas inmediatas y definitivas
- Cuándo y a quién se avisó

Luego: corregir la causa con una prueba que la detecte, actualizar `docs/seguridad.md` y repasar este documento una vez al año.
