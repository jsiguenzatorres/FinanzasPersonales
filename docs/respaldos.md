# Copias de la base de datos

El plan Free de Supabase no ofrece copias recuperables. Dos procesos separados corren a diario en el VPS, que es un
proveedor distinto: si se pierde el proyecto de Supabase, los datos siguen ahí.

| Proceso | Qué hace |
|---|---|
| `vps/scripts/backup-db.sh` | Guarda la copia del día |
| `vps/scripts/prune-backups.sh` | Borra las copias con más de un mes |

**Estado (2026-12-24): instalación en curso.** Falta probar una copia y una restauración reales y programar los procesos.

## Qué guarda

| Incluye | No incluye |
|---|---|
| `public`: todos los datos de la app | Fotos de recibos y adjuntos (Supabase Storage) |
| `auth`: cuentas de acceso, con las contraseñas ya cifradas | Ajustes de Supabase Auth (`docs/seguridad.md` §2) |

- Una copia por día en `/home/deploy/finanzas-personales/respaldos`, legible solo por `deploy`. Dura un mes: pasado ese
  tiempo no hay forma de volver a un punto anterior.
- El borrado solo toca archivos `finanzas-AAAA-MM-DD.dump`. Si no hay una copia de los últimos 3 días no borra nada y
  avisa, para no quedarse sin ninguna cuando las copias fallan.
- Antes de aceptar una copia comprueba que se pueda leer y que traiga movimientos, cuentas y usuarios.
- Si alguno de los dos falla, envía un correo a `BACKUP_ALERT_TO` con el Resend de la app. Si el servidor está apagado no hay aviso.
- Las copias no van cifradas: quien entre como `deploy` o `root` al VPS puede leerlas.

## Instalar

1. En Supabase, **Connect → Session pooler**, copiar los datos de conexión (el directo solo funciona con IPv6).
2. En el VPS, crear `/home/deploy/finanzas-personales/.env.backup`, sin comillas en los valores:

   ```
   PGHOST=
   PGPORT=5432
   PGUSER=
   PGDATABASE=postgres
   PGPASSWORD=
   BACKUP_ALERT_TO=
   ```

   La contraseña de la base la escribe el dueño del proyecto; no se comparte por chat ni se guarda en el repositorio.
3. `chown deploy:deploy` y `chmod 600` a ese archivo.

   La contraseña y el correo de avisos se pueden poner con un comando que no muestra la contraseña y comprueba la conexión
   antes de guardar. Se corre desde la computadora del dueño:

   ```
   ssh -t <servidor> "runuser -u deploy -- bash /home/deploy/finanzas-personales/src/vps/scripts/configurar-respaldos.sh"
   ```

4. Probar como `deploy`: `bash /home/deploy/finanzas-personales/src/vps/scripts/backup-db.sh`.
5. Agregar al crontab de `deploy` (copia a las 3:30 a. m. y borrado a las 4:30 a. m. de El Salvador):

   ```
   30 9 * * * bash /home/deploy/finanzas-personales/src/vps/scripts/backup-db.sh >> /home/deploy/cron-finanzas-respaldos.log 2>&1
   30 10 * * * bash /home/deploy/finanzas-personales/src/vps/scripts/prune-backups.sh >> /home/deploy/cron-finanzas-respaldos.log 2>&1
   ```

La versión de `postgres` del script (17) debe ser igual o mayor que la del proyecto de Supabase.

## Restaurar

Nunca sobre el proyecto en uso. En un proyecto nuevo de Supabase:

1. Aplicar las migraciones del repositorio (`supabase db push`), que crean las tablas, funciones y permisos.
2. Cargar solo los datos, con los triggers apagados para que no muevan los saldos otra vez:

   ```bash
   { echo "set session_replication_role = replica;"
     pg_restore --data-only --no-owner -f - finanzas-AAAA-MM-DD.dump
   } | psql "$CONEXION_DEL_PROYECTO_NUEVO"
   ```

   Las tablas que las migraciones ya llenan (monedas, categorías del sistema) se vacían antes, o fallan por repetidas.
3. Comparar el número de filas de `transactions`, `accounts` y `auth.users`, y el saldo de una cuenta conocida.
4. Repetir los ajustes de Auth y cambiar las claves en `.env.production`.

Conviene ensayarlo al instalar y una vez cada seis meses: una copia que nunca se restauró no es una garantía.
