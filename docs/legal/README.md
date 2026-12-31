# Textos legales

> **Las páginas ya están en la app, pero ocultas.** Las escribió Claude a partir de lo que hace la app y del texto de la ley;
> no las ha revisado un abogado.

El texto vive en el código, en un solo lugar:

- [`apps/web/src/lib/legal/privacidad.ts`](../../apps/web/src/lib/legal/privacidad.ts): política y aviso de privacidad (arts. 7 y 24), en `/privacidad`.
- [`apps/web/src/lib/legal/terminos.ts`](../../apps/web/src/lib/legal/terminos.ts): términos de uso, en `/terminos`.

## Cómo se publican

Los datos del responsable se escriben en `.env.production` del servidor, no en el repositorio, y se recrea el contenedor (no
hace falta compilar):

```
LEGAL_NAME=
LEGAL_ADDRESS=
LEGAL_EMAIL=
LEGAL_PHONE=
LEGAL_DPO_NAME=
LEGAL_DPO_EMAIL=
LEGAL_PUBLISHED_ON=
LEGAL_NIT=
```

`LEGAL_NIT` es aparte: las páginas salen sin él, pero sin NIT no se ofrece pagar.

Mientras falte uno de los otros, las páginas responden 404, no hay enlaces y no se pide aceptar nada. Al estar todos: aparecen los enlaces
(portada, portal y correos), el registro pide la aceptación y las cuentas que ya existen la ven al entrar. La casilla de la
inteligencia artificial va aparte y sin marcar; quien no la marca queda con la IA apagada.

Al cambiar algo importante del texto, cambiar `LEGAL_VERSION` en `lib/legal/info.ts`: se vuelve a pedir la aceptación.

Ley de referencia: Ley para la Protección de Datos Personales de El Salvador, Decreto Legislativo 144 de 2024
([texto](https://www.icnl.org/wp-content/uploads/Ley-para-la-proteccion-de-datos-personales.pdf)). La supervisa la Agencia de
Ciberseguridad del Estado (ACE). No se ha comprobado qué lineamientos ha publicado la ACE.

## Reforma de 2026 (pendiente de revisar en la app)

El [Decreto Legislativo 659](https://www.asamblea.gob.sv/sites/default/files/documents/decretos/048D810E-C262-4D9E-8839-B3D26A2F4378.pdf), publicado el
18 de septiembre de 2026 (D. O. 173, tomo 452) y vigente ocho días después, reforma el D. L. 144. Los textos de la app se
escribieron sin tenerlo en cuenta. Comparación inicial del 2026-12-31, **sin revisión de un abogado**:

- [ ] **Delegado (arts. 15, 16 y 47):** se deroga la obligación general de nombrarlo (art. 15); sus funciones quedan como
      obligaciones del responsable (art. 16) y el delegado se pide a las instituciones públicas (art. 47). La app todavía
      exige `LEGAL_DPO_NAME` y `LEGAL_DPO_EMAIL` y manda las solicitudes a ese correo: se podrían usar los datos del responsable.
- [ ] **Aviso de privacidad (art. 24-f):** debe indicar cómo presentar las solicitudes de derechos ARCO-POL. Hoy da un correo.
- [ ] **Plazos (arts. 18 a 22 y 30):** 20 días hábiles para responder (más 20) y 5 para revocar coinciden con la app. Faltan en el
      procedimiento interno: 10 días para que el titular corrija una solicitud incompleta (art. 18), 5 para devolver la que no
      corresponde (art. 19) y 3 para notificar una negativa con sus razones (art. 22).
- [ ] **Ámbito (art. 2):** releer quién queda obligado y cuándo se informa al usuario (art. 48).

## Antes de publicar

### Datos y decisiones del responsable

- [ ] Nombre o razón social, domicilio, correo y teléfono del responsable (art. 7-c y 24-a)
- [ ] Nombre y contacto del **delegado de protección de datos**: el art. 15 lo pide a todos los sujetos obligados
- [ ] Confirmar lo que se supuso: edad mínima de 18 años y 30 días de aviso si se cierra el servicio

### Para que los textos digan la verdad

- [ ] Las copias de respaldo diarias instaladas ([respaldos.md](../respaldos.md)): la política dice que existen y duran un mes
- [ ] La clave de Gemini es de un proyecto con facturación ([modelos-ia.md](../modelos-ia.md)): en el nivel gratuito Google usa los datos

### Lo que debe resolver el abogado

- [ ] ¿Los datos financieros cuentan como **sensibles**? La lista del art. 4-g no los nombra, pero es abierta («hábitos personales»,
      «otras informaciones íntimas»). Si lo son, hace falta consentimiento por escrito o su equivalente (art. 26)
- [ ] **Terceros que no usan la app:** los usuarios registran nombre, correo y deudas de familiares y amigos, y la app les escribe.
      ¿Basta que el usuario declare tener su permiso?
- [ ] **Datos fuera del país** (arts. 40, 41, 44 y 45): consentimiento previo, contrato con cada receptor y aviso a la ACE
- [ ] Si basta la casilla del registro como consentimiento expreso (arts. 26 y 27)
- [ ] Ley de Protección al Consumidor, cuando se cobre: retracto, renovación y facturación
- [ ] Si los enlaces a la política de cada proveedor bastan como su contacto (art. 24-h)

### Lo que falta en la app

| Falta | Artículo | Modelo |
|---|---|---|
| Enlace a la política en los correos de Supabase (confirmar cuenta y contraseña): se edita en el panel | 7 | Haiku |
| Contactos del procedimiento de vulneración ([vulneracion-de-datos.md](../vulneracion-de-datos.md)) | 25 | Haiku |

Ya está: aceptación con fecha y versión, páginas enlazadas, eliminar la cuenta o el acceso al portal, usar la app sin IA y
conservar el registro de borrados doce meses.

## Plazos que fija la ley

| Qué | Plazo | Artículo |
|---|---|---|
| Responder una solicitud de derechos | 20 días hábiles, prorrogables otros 20 | 20 |
| Aplicar una revocación del consentimiento | 5 días hábiles | 30 |
| Avisar una vulneración de seguridad | 72 horas | 25 |
| Avisar a quienes recibieron un dato que se corrigió o eliminó | 5 días hábiles | 21 |

## Al cambiar la app

Si se agrega un proveedor que recibe datos, un dato nuevo o un uso nuevo de la IA, actualizar `privacidad.ts` en el mismo PR.
