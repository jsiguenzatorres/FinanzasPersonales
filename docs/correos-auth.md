# Correos de Supabase Auth: SMTP con Resend y plantillas de marca

Los correos de **confirmar cuenta, enlace de acceso al portal, restablecer contraseña** y los avisos de seguridad
los envía Supabase Auth, no la app. Esta guía deja que salgan desde `ianovatechsystems.com` (Resend) y con la
identidad de marca (logo, eslogan y colores). Los correos de cobro (`/api/cron/loan-reminders`) son otra cosa: ya
usan Resend desde la app (ver README, "Correo").

## 1. Qué correos hay y cuáles dispara la app hoy

| Plantilla (`supabase/templates/`) | Cuándo se envía | ¿Lo dispara la app? |
|---|---|---|
| `confirmation.html` | Registro nuevo, y primer acceso de un deudor al portal (usa `user_metadata.portal_guest` para cambiar el texto) | Sí |
| `magic_link.html` | Deudor que ya confirmó su correo pide entrar al portal (mismo uso de `portal_guest`) | Sí |
| `recovery.html` | "¿Olvidaste tu contraseña?" | Sí |
| `password_changed_notification.html` | Aviso tras cambiar o restablecer la contraseña | Sí, **si se activa el aviso** |
| `email_changed_notification.html` | Aviso tras cambiar el correo | Sí, **si se activa el aviso** |
| `email_change.html` | Confirmar el cambio de correo | Solo si se agrega esa pantalla |
| `invite.html` | Invitar a un usuario desde el panel de Supabase | Manual |
| `reauthentication.html` | Código para operaciones sensibles | No (reservada) |
| `phone_changed_`, `identity_linked_`, `identity_unlinked_`, `mfa_factor_enrolled_`, `mfa_factor_unenrolled_` `…_notification.html` | Teléfono, Google/otros métodos de acceso y verificación en dos pasos | No: la app no los usa todavía; están listos para cuando se agreguen |

Las invitaciones a espacios compartidos son de la app (por correo guardado en `invited_email`), no de Supabase.

## 2. Orden de trabajo

1. **Logo en producción** (los correos lo cargan desde `https://finanzaspersonales.ianovatechsystems.com/email/logo-correo.png`):
   este cambio tiene que estar mezclado en `main` y desplegado antes de subir las plantillas.
2. **Resend**: crear una clave de API solo para Supabase.
3. **Supabase → SMTP propio.**
4. **Subir las plantillas** (script o pegándolas a mano).
5. **Probar** con una dirección tuya.

El orden importa: en proyectos Free creados desde junio de 2026, mientras se use el correo integrado de Supabase
**no se pueden editar las plantillas** (la API responde `entitlement_required`). Primero el SMTP, después las plantillas.

## 3. Resend: clave de API propia para Supabase

1. [resend.com](https://resend.com) → **API Keys** → **Create API Key**.
2. Nombre: `supabase-auth`. Permiso: **Sending access** (no "Full access"). Dominio: **`ianovatechsystems.com`**
   (el que ya está verificado).
3. Copia la clave **una sola vez** (Resend no la vuelve a mostrar). Es distinta de la `RESEND_API_KEY` de los
   recordatorios: así, revocar una no apaga la otra.
4. En **Domains → ianovatechsystems.com** deja **apagados el seguimiento de aperturas y de clics** (Open tracking /
   Click tracking). Con el seguimiento activo, Resend reescribe los enlaces del correo y los enlaces de un solo uso
   de Supabase dejan de funcionar.

## 4. Supabase: activar el SMTP propio

Panel de Supabase → proyecto → **Authentication → Emails → SMTP Settings** → **Enable custom SMTP**:

| Campo | Valor |
|---|---|
| Sender email | `acceso@ianovatechsystems.com` (cualquier dirección del dominio verificado; no necesita buzón) |
| Sender name | `NovaCashtera` |
| Host | `smtp.resend.com` |
| Port number | `465` |
| Minimum interval between emails | `60` segundos |
| Username | `resend` |
| Password | la clave de API del paso anterior (**pégala tú en el formulario**; no la compartas en chat ni la guardes en el repo) |

Guarda. Después, en **Authentication → Rate Limits**, sube "emails sent per hour" a un valor acorde con tu plan de
Resend (con SMTP propio Supabase arranca en 30 por hora). El portal ya limita por su cuenta a 3 por hora por correo y
15 por hora por IP; este límite es la segunda barrera.

Otros dos ajustes del mismo panel:

- **Authentication → URL Configuration → Site URL**: `https://finanzaspersonales.ianovatechsystems.com` **sin barra
  final**, y en Redirect URLs `https://finanzaspersonales.ianovatechsystems.com/**`.
- **Authentication → Sign In / Providers → Email**: "Email OTP Expiration" en `3600` (1 hora). Las plantillas dicen
  "caduca en 1 hora"; si cambias el valor, cambia `MARCA.caducidad` en `supabase/templates/marca.mjs`.

## 5. Subir las plantillas

### Opción A: script (recomendada)

Necesita un token personal de Supabase (**Account → Access Tokens**; empieza con `sbp_`). Es de **toda la cuenta**: no se
guarda en el repo ni en servidores. Si ya lo tienes como `SUPABASE_ACCESS_TOKEN` en `apps/web/.env.local`, cárgalo desde
ahí sin escribirlo ni mostrarlo; si no, pega el tuyo entre las comillas (el texto de ejemplo no sirve: el script lo
detecta y no hace nada).

```powershell
$env:SUPABASE_ACCESS_TOKEN = ((Get-Content apps\web\.env.local | Where-Object { $_ -match '^SUPABASE_ACCESS_TOKEN=' }) -replace '^SUPABASE_ACCESS_TOKEN=', '').Trim().Trim('"')
$env:SUPABASE_PROJECT_REF = "nfqdlsmiyriuuqlrvjuy"
```

Primero el simulacro (no usa la red) y después, ya con el SMTP activo y el logo desplegado, el envío real:

```powershell
node supabase/templates/aplicar.mjs
```

```powershell
node supabase/templates/aplicar.mjs --aplicar
```

Con `--avisos` al final (`... --aplicar --avisos`) también se activan los avisos de cambio de contraseña y de correo.
Cada comando va solo, tal cual: no copies los comentarios ni los textos entre `<` `>` de otras guías.

Solo toca claves `mailer_*` de Auth, primero lee la configuración (si algo falla ahí, no cambia nada), se niega a seguir
si aún no hay SMTP propio y al final vuelve a leer para comprobar que quedó igual. **No uses `supabase config push`**:
reemplaza toda la configuración de Auth con la del `config.toml` (Site URL de localhost incluido). Al terminar, cierra la
terminal o borra la variable (`Remove-Item Env:SUPABASE_ACCESS_TOKEN`).

### Opción B: a mano

**Authentication → Emails → Templates**: en cada plantilla pega el asunto y el contenido del `.html` correspondiente.
Los asuntos están en `supabase/templates/plantillas.mjs` (campo `asunto`). Los avisos de seguridad están en la
sección de notificaciones del mismo panel, y se activan uno por uno.

## 6. Probar

Con **una dirección tuya** (no la de un usuario real):

1. Abre `/forgot-password` en producción, pide el restablecimiento y revisa que llegue de `NovaCashtera
   <acceso@ianovatechsystems.com>`, con logo, colores y eslogan, y que el botón abra `/reset-password`.
2. En Gmail → "Mostrar original": SPF, DKIM y DMARC deben decir `PASS`.
3. Resend → **Emails** muestra el envío como *Delivered*.
4. Si algo falla: Supabase → **Logs → Auth** y Resend → **Logs**.

DMARC de `ianovatechsystems.com` hoy es `p=none` (solo observa). Cuando todo llegue bien, conviene añadir
`rua=mailto:…` para recibir reportes y más adelante endurecerlo a `quarantine`.

## 7. Cambiar la marca o el contenido

Todo sale de dos archivos: `marca.mjs` (nombre, eslogan, colores, logo, armazón) y `plantillas.mjs` (textos y asuntos).

```powershell
node supabase/templates/build.mjs            # regenera los .html y la vista previa (supabase/templates/vista-previa/index.html)
node supabase/templates/build.mjs --revisar  # comprueba que los .html del repo están al día (no escribe)
node apps/web/scripts/generate-email-assets.mjs   # regenera el PNG del logo desde docs/marketing/logos
```

El build falla si una plantilla usa una variable que Supabase no entrega a ese correo, si un `{{ if }}` queda sin
cerrar o si quedan restos de JavaScript. Las 13 plantillas también se probaron con el motor de plantillas de Go
(`html/template` y `text/template`, el que usa Supabase) en los tres casos: deudor del portal, usuario normal y sin datos.

Dos cosas a revisar antes de publicar:

- **Nombre:** los correos dicen **NovaCashtera** (marca de `docs/marketing`), pero la app y el correo de recordatorios
  todavía se llaman **FlowFinance**. Que el usuario vea un nombre distinto en la app y en el correo de confirmación
  genera desconfianza: decide el nombre final y cambia `MARCA.nombre` (una línea) o el de la app.
- **Soporte:** `MARCA.soporte` está vacío; si defines un correo de ayuda, los avisos de seguridad lo mostrarán.

## 8. Limitaciones conocidas

- **Escáneres de enlaces** (Outlook Safe Links, antivirus de empresa) abren el enlace antes que la persona y lo
  consumen: el usuario ve "Token has expired or is invalid". Es más probable con correos corporativos.
- **Otro navegador u otro dispositivo:** la app usa PKCE (`/auth/callback` canjea el `code`). Si el enlace se abre
  en un navegador distinto del que pidió el correo (por ejemplo el visor interno de Gmail), el canje falla y la app
  manda a `/login` con un error. Es la limitación del flujo actual, no de las plantillas.
- **Mejora posible (requiere cambiar código):** una ruta `/auth/confirm` que reciba `token_hash` y llame
  `verifyOtp`, con una página intermedia con botón. Resuelve ambos puntos: no depende del navegador y el botón evita
  que un escáner consuma el enlace. Las plantillas pasarían a usar `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=…`.
