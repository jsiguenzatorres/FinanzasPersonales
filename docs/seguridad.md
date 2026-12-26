# Seguridad y aislamiento de datos

> Última revisión: 2026-12-26. Complementa `docs/modules/feature-recordatorios-cobro.md` (correos de cobro)
> y `docs/schema/SCHEMA-COMPLETO.md` (esquema).

## 1. Cómo se aísla a cada usuario

FlowFinance usa **una sola base con filas separadas por usuario** (no una base por usuario). El aislamiento lo
hace PostgreSQL, no la aplicación, en cuatro capas:

| Capa | Qué garantiza | Dónde |
|---|---|---|
| **RLS en toda tabla** | Cada fila solo la ve y la modifica su dueño (`auth.uid() = user_id`) | migraciones `supabase/migrations/*` |
| **Guarda de referencias** | Una fila no puede apuntar a cuentas, tarjetas, préstamos, etc. de otro usuario | `trg_same_owner` (`20261223120300_same_owner_guards.sql`) |
| **Columnas protegidas** | Nadie se cambia `plan`, `is_superadmin` ni el `email` del perfil desde la API; en `notifications` solo se edita `status` y `read_at` | `protect_privileged_user_columns()`, privilegios por columna (`20261223120200_*.sql`) |
| **Archivos por carpeta** | En Storage, cada usuario solo accede a `<su_user_id>/…` | políticas de `storage.objects` |

Además:

- Los datos se leen con el cliente **con sesión del usuario** (clave anónima + cookies): RLS siempre aplica.
  El cliente de servicio (`createSupabaseAdminClient`, ignora RLS) se usa solo en rutas de servidor puntuales:
  panel de administración, los dos crons, la baja de recordatorios y la consulta de deudores del portal.
- **Portal del deudor:** el deudor no tiene acceso a las tablas. Lee su estado de cuenta con
  `portal_get_statement()`, que devuelve una lista cerrada de campos y solo si el correo de la sesión está
  confirmado. Ver `20261223120100_portal_deudor_funcion_segura.sql`.
- **Acceso al portal:** el formulario solo envía el enlace si el correo figura como deudor, responde igual en
  todos los casos (no revela a quién le han prestado) y limita a 3 intentos por hora por correo y 15 por IP
  (`lib/portal/rate-limit.ts`; en memoria, un solo proceso).
- Un invitado del portal (sesión sin perfil) que entre a `/app` es devuelto a `/portal/dashboard`. Puede eliminar su acceso desde
  ahí; quien además tiene perfil solo puede hacerlo desde Configuración, con su contraseña.

### Pruebas

`supabase/tests/database/aislamiento_rls.test.sql` (pgTAP) corre con `supabase test db` en el job de SQL del CI.
Usa dos usuarios, una deudora invitada y una con correo sin confirmar, y falla si:

- una tabla de `public` queda sin RLS o una función `SECURITY DEFINER` sin `search_path` fijo;
- alguien ve, modifica o borra datos, perfiles, archivos o notificaciones ajenos;
- alguien se sube `plan`/`is_superadmin` o cambia el correo del perfil;
- una referencia apunta a datos de otro usuario;
- el portal devuelve un campo que no está en su lista, o algo a un correo sin confirmar;
- se agrega una FK hacia una tabla personal sin su guarda.

### Al agregar una tabla o una columna

1. `enable row level security` y una política de dueño con `with check`.
2. Si tiene una FK hacia `accounts`, `credit_cards`, `loan_portfolio`, `family_loans`, `debts`, `investments` o
   `subscriptions`: ejecutar `select public.install_same_owner_guards();` al final de la migración (es
   idempotente; la prueba avisa si se olvida).
3. Si el portal debe mostrar un campo nuevo: agregarlo a `portal_get_statement()`, a
   `lib/portal/statement.ts` y a la lista cerrada de la prueba. No abrir políticas SELECT para deudores.
4. Una tabla compartida en espacios colaborativos NO debe agregarse a `same_owner_parent_tables()`.
5. Terminar la migración con `select public.install_second_step_policies();` (idempotente; `segundo_paso.test.sql` avisa
   si se olvida). Una función `SECURITY DEFINER` que llame el usuario debe revisar `public.second_step_done()` por su cuenta.
6. Si guarda datos del usuario, agregarla a la descarga «Mis datos» (`apps/web/src/lib/my-data/tables.ts`; una prueba avisa si
   se olvida).
7. Una política no debe consultar con RLS otra tabla cuyas políticas la consulten de vuelta: PostgreSQL falla con
   `infinite recursion detected in policy` (pasó entre `users`, `collab_members` y `collab_spaces`). Para romper el
   ciclo se usa una función `SECURITY DEFINER` con `search_path` fijo, como `is_collab_member()` y
   `has_pending_collab_invite()`. La prueba de aislamiento lee esas tablas como usuario normal y avisaría.

### Verificación en dos pasos (2026-12-25)

Opcional, en Configuración → Verificación en dos pasos, con una aplicación de códigos (TOTP). Hasta dos dispositivos.

- Con la contraseña correcta y sin el código, el middleware no deja abrir ninguna página de la app ni ejecutar sus
  acciones; tampoco cambiar la contraseña desde un enlace del correo. Reglas en `apps/web/src/lib/auth/second-step.ts`:
  todo se cierra salvo una lista de páginas públicas, así que una página nueva nace protegida.
- Quitar un dispositivo pide un código vigente.
- **También en la base** (`20261225100000_second_step_in_database.sql`; en producción desde el 2026-12-25): todas las
  tablas y los archivos tienen una política restrictiva `second_step`, que en las cuentas que la activaron solo deja pasar
  sesiones con el código (`second_step_done()`). Quien no la activó no nota nada.
- **Si alguien pierde sus dispositivos:** no hay códigos de respaldo. Tras comprobar que es la persona, quitarle el factor
  en Supabase, en Authentication → Users.

### Entrar con huella o rostro (2026-12-26)

Llaves de acceso (WebAuthn) de Supabase, en Configuración → Seguridad. La app no guarda nada: Supabase tiene la clave pública
y el dispositivo la privada. Código en `apps/web/src/lib/auth/` (`passkeys.ts`, `passkey-actions.ts`, `webauthn.ts`).

- **Se enciende y se apaga en Supabase** (§2); en producción, encendido desde el 2026-12-26. La app lee `passkeys_enabled` de `/auth/v1/settings` y lo recuerda 5
  minutos; apagado, no aparece ni el botón ni la sección.
- Reemplaza a la contraseña, **no al código**: quien activó los dos pasos todavía debe escribirlo. No hubo que tocar el
  middleware ni la base.
- Agregar un dispositivo pide la contraseña, para que una sesión abierta un momento no baste. Límite: es una barrera de la app;
  quien copie la sesión y llame directamente a Supabase se la salta.
- Cambiar la contraseña no quita los dispositivos. Se quitan en la misma pantalla.
- La app pide siempre huella, rostro o PIN (`userVerification: required`), aunque Supabase pida menos.
- Supabase lo marca como **experimental**: antes de subir de versión `@supabase/supabase-js`, probar agregar, entrar y quitar.

### Eliminar la cuenta y apagar la IA (2026-12-25)

- **Eliminar** (Configuración → Mis datos): pide la contraseña, el segundo paso si lo activó y escribir ELIMINAR. Borra los
  archivos y luego llama a `delete_account()`, que solo puede ejecutar el servidor y es todo o nada. Migración
  `20261226100000_delete_account_and_ai_switch.sql`, en producción desde el 2026-12-25.
- **Al crear una tabla del usuario** que apunte a otra sin `on delete cascade` ni `set null`, agregarla a `delete_account()`
  en el orden correcto y a su prueba (`eliminar_cuenta.test.sql`).
- **IA apagada:** todo envío a un proveedor de IA pasa antes por `aiPermissionError()` (`lib/finn/permission.ts`); una prueba
  falla si un archivo nuevo no lo hace.

### Avisos de error (2026-12-25)

Los errores del servidor que nadie atrapó se envían por correo a `ERROR_ALERT_TO` (`apps/web/src/lib/alerts/`). Llevan
la ruta sin identificadores, el tipo de error y las líneas del código; se quitan correos, textos entre comillas y números.
Uno por error cada 6 horas y 20 al día como máximo. Sin esa variable, solo quedan en el registro. No cubre errores del
navegador ni una caída completa del servidor.

## 2. Ajustes de Supabase Auth que NO viven en el repositorio

Se configuran en el panel de Supabase (proyecto remoto) y la seguridad del portal depende de ellos. El
`config.toml` del repo solo aplica al Supabase local.

| Ajuste | Valor requerido | Por qué |
|---|---|---|
| Authentication → Sign In / Providers → Email → **Confirm email** | **Activado** | Si está apagado, cualquiera puede registrarse con el correo de otra persona con una contraseña y ver sus préstamos en el portal: la cuenta nace "confirmada" sin demostrar que el correo es suyo. |
| Authentication → Emails → **SMTP Settings** | SMTP propio (Resend: `smtp.resend.com`, puerto `465`, usuario `resend`, contraseña = clave de API de Resend) | El correo integrado de Supabase solo entrega a miembros de la organización y tiene un límite horario bajo: los usuarios reales no recibirían los correos de confirmación ni los enlaces del portal. Paso a paso y plantillas de marca: [correos-auth.md](correos-auth.md). |
| Authentication → Sign In / Providers → **Allow new users to sign up** | Activado | El portal crea la cuenta de invitado del deudor al enviar el primer enlace. |
| Authentication → Sign In / Providers → Email → **Minimum password length** | **8** | Lo mismo que piden los formularios. Sin esto, quien llame a la API de Supabase directamente puede crear una clave de 6. Las contraseñas anteriores siguen entrando. La revisión de contraseñas filtradas de Supabase es solo del plan Pro; la hace la app (`lib/auth/leaked-password.ts`, Have I Been Pwned) al registrarse, al cambiarla y al crear una cuenta desde administración. No cubre llamadas directas a la API de Supabase, y si el servicio no responde, deja pasar. |
| Authentication → Rate Limits | Revisar "emails sent per hour" | Segunda barrera tras el límite propio del portal. |
| Authentication → Attack Protection → **CAPTCHA** | Recomendado (Turnstile). **Activarlo solo después** de poner `TURNSTILE_SITE_KEY` en el servidor | Frena formularios públicos automatizados. La app ya está preparada: ver «Encender el CAPTCHA». |
| Authentication → **Passkeys** | **Encendido** (2026-12-26): nombre `NovaCashtera`; *Relying Party ID* `finanzaspersonales.ianovatechsystems.com`; origen `https://finanzaspersonales.ianovatechsystems.com` | Permite entrar con huella o rostro. El *Relying Party ID* es el dominio exacto y no el principal, que comparten otras aplicaciones. **Si la app cambia de dominio, todos los dispositivos agregados dejan de servir** y cada persona debe agregarlos otra vez; la contraseña sigue funcionando. |
| Authentication → URL Configuration | Site URL y Redirect URLs del dominio de producción | Los enlaces de los correos vuelven a la app. |

### Encender el CAPTCHA

La app trae la casilla de Cloudflare Turnstile apagada en: iniciar sesión, crear cuenta, recuperar contraseña, portal del
deudor y eliminar la cuenta. Supabase es quien comprueba la respuesta. **El orden importa:** si se activa en Supabase antes
de que la app muestre la casilla, nadie puede iniciar sesión.

1. En Cloudflare (gratis) → Turnstile → **Add widget**, modo *Managed*, con el dominio de la app. Da una clave del sitio
   (pública) y una clave secreta.
2. En el servidor, `TURNSTILE_SITE_KEY=<clave del sitio>` en `.env.production`, y recrear el contenedor
   (`docker compose -f src/vps/docker-compose.shared.yml up -d --force-recreate --no-build web`). Comprobar que la casilla
   aparece y que se puede iniciar sesión.
3. En Supabase → Authentication → Attack Protection → activar CAPTCHA, proveedor *Turnstile*, y pegar la clave secreta.
   No va en el repositorio ni en el servidor de la app.
4. Probar iniciar sesión, recuperar contraseña y el portal.

Para apagarlo, en orden inverso: primero en Supabase y después en el servidor. Con el CAPTCHA activo, las llamadas
directas a la API de Supabase (guiones de prueba) también necesitan la respuesta.

### Comprobación de solo lectura

Con un token de acceso personal de Supabase (`SUPABASE_ACCESS_TOKEN`, es de **toda la cuenta**: no se guarda en
el repositorio ni en servidores) se puede leer la configuración sin cambiar nada. Los nombres de campo son los de
la API de gestión; si alguno sale vacío, revisarlo en el panel.

```powershell
$h = @{ Authorization = "Bearer $env:SUPABASE_ACCESS_TOKEN" }
$cfg = Invoke-RestMethod -Headers $h -Uri "https://api.supabase.com/v1/projects/<project-ref>/config/auth"
$cfg | Select-Object mailer_autoconfirm, disable_signup, smtp_host, mailer_otp_exp, security_captcha_enabled
```

`mailer_autoconfirm` debe ser `False` (equivale a "Confirm email" activado).

## 3. Límites conocidos

- **Imágenes:** `/_next/image` está cerrado (`images.unoptimized` en `next.config.mjs`). La app solo muestra logos SVG
  y ese procesador ha tenido fallos críticos (2026-09 y 2026-10). Si se vuelve a usar, permitir solo el host del
  proyecto propio, nunca `*.supabase.co`: cualquiera puede publicar un archivo en su propio proyecto.
- **Dependencias:** revisar `pnpm audit --prod` cada mes y actualizar Next.js en cuanto salga un arreglo crítico. Las que
  llegan por medio de otros paquetes se fijan en `pnpm.overrides` del `package.json` raíz, siempre dentro de la misma
  versión mayor. Quedan 3 avisos que piden cambiar de versión mayor: `glob` y `minimatch`, que solo usa el cliente de voz
  de Google.
- **Uso de la IA:** todas las funciones tienen un tope diario por usuario (`apps/web/src/lib/finn/daily-limit.ts`), que
  empieza a la medianoche de El Salvador. Los mensajes a MiCartera y los recibos se cuentan en la base; lo demás vive en
  memoria y se reinicia con el contenedor. Una función nueva que llame al modelo debe pasar por `takeAiUse()`.
- El límite de intentos del portal vive en memoria: se reinicia al reiniciar el contenedor y no se comparte entre
  réplicas. Con más de una réplica hay que moverlo a Redis/Postgres.
- Los correos de cobro salen del dominio verificado hacia direcciones que escribe cada titular. Hay escape de
  HTML, enlace de baja firmado y tope diario por titular (ver doc de recordatorios), pero no hay confirmación
  previa del deudor. Lo mismo vale para el estado de cuenta mensual, que lleva un PDF con el detalle de sus préstamos: si
  el titular escribe mal el correo, lo recibe otra persona. El titular recibe copia y puede ver a quién se envía en
  Configuración → Correos automáticos.
- El plan Free de Supabase no ofrece copias recuperables. La copia diaria en el VPS está preparada, sin instalar
  (`docs/respaldos.md`).
