# Textos legales

> **Borrador del 2026-12-25. No publicar todavía.** Lo escribió Claude a partir de lo que hace la app y del texto de la ley;
> no lo ha revisado un abogado. Los datos entre `[corchetes]` faltan.

- [politica-privacidad.md](politica-privacidad.md): sirve como política y como aviso de privacidad (arts. 7 y 24).
- [terminos.md](terminos.md): términos de uso.

Ley de referencia: Ley para la Protección de Datos Personales de El Salvador, Decreto Legislativo 144 de 2024
([texto](https://www.icnl.org/wp-content/uploads/Ley-para-la-proteccion-de-datos-personales.pdf)). La supervisa la Agencia de
Ciberseguridad del Estado (ACE). No se comprobó si hubo reformas ni qué lineamientos ha publicado la ACE.

## Antes de publicar

### Datos y decisiones del responsable

- [ ] Nombre o razón social, domicilio, correo y teléfono del responsable (art. 7-c y 24-a)
- [ ] Nombre y contacto del **delegado de protección de datos**: el art. 15 lo pide a todos los sujetos obligados
- [ ] Edad mínima para usar la app (el borrador propone 18)
- [ ] Qué se cobra y cómo: los planes de pago aparecen en la página de inicio, pero la app aún no cobra

### Lo que debe resolver el abogado

- [ ] ¿Los datos financieros cuentan como **sensibles**? La lista del art. 4-g no los nombra, pero es abierta («hábitos personales»,
      «otras informaciones íntimas»). Si lo son, hace falta consentimiento por escrito o su equivalente (art. 26)
- [ ] **Terceros que no usan la app:** los usuarios registran nombre, correo y deudas de familiares y amigos, y la app les escribe.
      ¿Basta que el usuario declare tener su permiso?
- [ ] **Datos fuera del país** (arts. 40, 41, 44 y 45): consentimiento previo, contrato con cada receptor y aviso a la ACE
- [ ] Si basta la casilla del registro como consentimiento expreso (arts. 26 y 27)
- [ ] Ley de Protección al Consumidor, cuando se cobre: retracto, renovación y facturación

### Lo que falta en la app para cumplir lo que dicen los textos

| Falta | Artículo | Modelo |
|---|---|---|
| Casilla de aceptación en el registro, con fecha y versión guardadas; y pedirla a las cuentas que ya existen | 24, 26, 27 | Sonnet |
| Páginas `/privacidad` y `/terminos`, enlazadas en el pie, el registro, el portal y los correos | 7, 24 | Sonnet |
| Eliminar la cuenta desde la app, con sus archivos y su registro de borrados | 10, 29 | Opus |
| Descargar todos los datos en un solo archivo (hoy se exporta reporte por reporte) | 8, 14 | Sonnet |
| Usar la app sin enviar datos a la IA, con un permiso aparte | 27-b, 29 | Opus |
| Plazo de conservación del registro de borrados (`audit_log`), que hoy no caduca | 10-a | Sonnet |
| Procedimiento escrito para avisar de una vulneración en 72 horas a la ACE, la Fiscalía y los afectados | 25 | Sonnet |
| Servir las tipografías desde el propio sitio, para no pasar la dirección IP de cada visita a Google | 40 | Haiku |

Además, dos frases de la página de inicio prometen de más y conviene suavizarlas (`components/marketing/security.tsx`):
«ni siquiera un bug en el código podría filtrar tus datos» y «está construido desde el primer día».

## Plazos que fija la ley

| Qué | Plazo | Artículo |
|---|---|---|
| Responder una solicitud de derechos | 20 días hábiles, prorrogables otros 20 | 20 |
| Aplicar una revocación del consentimiento | 5 días hábiles | 30 |
| Avisar una vulneración de seguridad | 72 horas | 25 |
| Avisar a quienes recibieron un dato que se corrigió o eliminó | 5 días hábiles | 21 |

## Al cambiar la app

Si se agrega un proveedor que recibe datos, un dato nuevo o un uso nuevo de la IA, actualizar la política en el mismo PR.
