// Contenido (asunto, preencabezado y texto) de cada correo que envía Supabase Auth.
// El diseño y la marca viven en marca.mjs. Para regenerar los .html:  node supabase/templates/build.mjs
//
// Variables de plantilla de Supabase usadas aquí ({{ .Variable }}): Email, NewEmail, OldEmail, Phone, OldPhone, Provider,
// FactorType, Token, ConfirmationURL y Data.portal_guest. Solo existen en el correo que indica `variables`: el build
// falla si una plantilla usa una variable que Supabase no le entrega.
//
// Casos que hoy dispara la app: confirmation (registro y primer acceso al portal), magic_link (portal del deudor),
// recovery (¿olvidaste tu contraseña?) y password_changed (aviso tras cambiarla). El resto está listo por si se activan.

import { MARCA, aviso, boton, codigo, enlaceAlterno, h1, layout, lineaSoporte, nota, p, segunPortal } from './marca.mjs';

const N = MARCA.nombre;
const URL_ENLACE = '{{ .ConfirmationURL }}';
const CADUCA = `El enlace sirve una sola vez y caduca en ${MARCA.caducidad}.`;
const PIDE_RESTABLECER = `${MARCA.urlApp}/forgot-password`;

/** Cuerpo estándar de un correo con botón: título, párrafos, botón, enlace alterno y notas. */
function conBoton({ titulo, parrafos, textoBoton, url = URL_ENLACE, notas = [], avisoHtml }) {
  return [
    h1(titulo),
    ...parrafos.map(p),
    boton(textoBoton, url),
    enlaceAlterno(url),
    ...notas.map(nota),
    avisoHtml ? aviso(avisoHtml) : '',
  ].join('\n');
}

/** Cuerpo de un aviso de seguridad (sin enlace de un solo uso). */
function avisoSeguridad({ titulo, parrafos, restablecer = true }) {
  return [
    h1(titulo),
    ...parrafos.map(p),
    aviso(
      `<strong>¿No fuiste tú?</strong> ${
        restablecer ? 'Restablece tu contraseña ahora mismo y revisa que nadie más tenga acceso a tu correo.' : 'Revisa tu cuenta y cambia tu contraseña cuanto antes.'
      }${lineaSoporte()}`,
    ),
    restablecer ? boton('Restablecer mi contraseña', PIDE_RESTABLECER) : '',
  ].join('\n');
}

export const PLANTILLAS = [
  // ─── Correos de autenticación ──────────────────────────────────────────────
  {
    id: 'confirmation',
    archivo: 'confirmation.html',
    claveAsunto: 'mailer_subjects_confirmation',
    claveContenido: 'mailer_templates_confirmation_content',
    descripcion: 'Confirmar correo: registro de una cuenta nueva y primer acceso al portal del deudor',
    variables: ['Email', 'ConfirmationURL', 'Data.portal_guest'],
    asunto: `{{ if .Data.portal_guest }}Confirma tu correo para ver tus préstamos{{ else }}Confirma tu correo en ${N}{{ end }}`,
    preheader: segunPortal('Un clic y verás el estado de tus préstamos.', 'Un clic y tu cuenta queda activa.'),
    contenido: segunPortal(
      conBoton({
        titulo: 'Confirma tu correo para ver tus préstamos',
        parrafos: [
          `Pediste entrar al portal de consulta de <strong>${N}</strong>. Confirma que <strong>{{ .Email }}</strong> es tu correo y podrás ver el saldo, los pagos y las fechas de los préstamos que tienes registrados.`,
          'El portal es solo de lectura: desde ahí no se puede cambiar ni pagar nada.',
        ],
        textoBoton: 'Ver mis préstamos',
        notas: [`${CADUCA} Si no lo pediste tú, ignora este correo: sin este enlace nadie puede entrar.`],
      }),
      conBoton({
        titulo: 'Confirma tu correo',
        parrafos: [
          `Gracias por registrarte en <strong>${N}</strong>. Confirma que <strong>{{ .Email }}</strong> es tu correo para activar tu cuenta y empezar a poner tu dinero en orden.`,
        ],
        textoBoton: 'Confirmar mi correo',
        notas: [`${CADUCA} Si tú no creaste esta cuenta, ignora este correo: no se activará nada.`],
      }),
    ),
  },
  {
    id: 'invite',
    archivo: 'invite.html',
    claveAsunto: 'mailer_subjects_invite',
    claveContenido: 'mailer_templates_invite_content',
    descripcion: 'Invitación a crear una cuenta (invitación desde el panel de Supabase)',
    variables: ['Email', 'ConfirmationURL'],
    asunto: `Te invitaron a ${N}`,
    preheader: 'Acepta la invitación y elige tu contraseña.',
    contenido: conBoton({
      titulo: `Te invitaron a ${N}`,
      parrafos: [
        `Crearon una cuenta para <strong>{{ .Email }}</strong> en <strong>${N}</strong>, la plataforma para llevar tu dinero en orden. Acepta la invitación para elegir tu contraseña y entrar.`,
      ],
      textoBoton: 'Aceptar invitación',
      notas: [`${CADUCA} Si no esperabas esta invitación, puedes ignorarla.`],
    }),
  },
  {
    id: 'magic_link',
    archivo: 'magic_link.html',
    claveAsunto: 'mailer_subjects_magic_link',
    claveContenido: 'mailer_templates_magic_link_content',
    descripcion: 'Enlace de acceso sin contraseña: portal del deudor (usuarios que ya confirmaron su correo)',
    variables: ['Email', 'ConfirmationURL', 'Data.portal_guest'],
    asunto: `{{ if .Data.portal_guest }}Tu enlace para ver tus préstamos en ${N}{{ else }}Tu enlace para entrar a ${N}{{ end }}`,
    preheader: segunPortal('Entra al portal con un clic.', 'Entra a tu cuenta con un clic.'),
    contenido: segunPortal(
      conBoton({
        titulo: 'Tu enlace de acceso',
        parrafos: [
          `Usa este botón para entrar al portal de <strong>${N}</strong> y ver el estado de tus préstamos con <strong>{{ .Email }}</strong>.`,
        ],
        textoBoton: 'Entrar al portal',
        notas: [`${CADUCA} Si no lo pediste, ignora este correo.`],
        avisoHtml: '<strong>No reenvíes este correo.</strong> Quien abra el enlace entra como tú.',
      }),
      conBoton({
        titulo: 'Tu enlace para entrar',
        parrafos: [`Usa este botón para entrar a tu cuenta de <strong>${N}</strong> ({{ .Email }}).`],
        textoBoton: `Entrar a ${N}`,
        notas: [`${CADUCA} Si no lo pediste, ignora este correo.`],
        avisoHtml: '<strong>No reenvíes este correo.</strong> Quien abra el enlace entra como tú.',
      }),
    ),
  },
  {
    id: 'email_change',
    archivo: 'email_change.html',
    claveAsunto: 'mailer_subjects_email_change',
    claveContenido: 'mailer_templates_email_change_content',
    descripcion: 'Confirmar el cambio de correo de la cuenta',
    variables: ['Email', 'NewEmail', 'ConfirmationURL'],
    asunto: `Confirma el cambio de correo en ${N}`,
    preheader: 'Confirma para completar el cambio.',
    contenido: conBoton({
      titulo: 'Confirma tu nuevo correo',
      parrafos: [
        `Pediste cambiar el correo de tu cuenta de <strong>{{ .Email }}</strong> a <strong>{{ .NewEmail }}</strong>. Confirma para completar el cambio.`,
      ],
      textoBoton: 'Confirmar el cambio',
      notas: [CADUCA],
      avisoHtml: `<strong>¿No lo pediste?</strong> No pulses el botón y cambia tu contraseña cuanto antes.${lineaSoporte()}`,
    }),
  },
  {
    id: 'recovery',
    archivo: 'recovery.html',
    claveAsunto: 'mailer_subjects_recovery',
    claveContenido: 'mailer_templates_recovery_content',
    descripcion: 'Restablecer la contraseña (¿Olvidaste tu contraseña?)',
    variables: ['Email', 'ConfirmationURL'],
    asunto: `Restablece tu contraseña de ${N}`,
    preheader: 'Elige una contraseña nueva con un clic.',
    contenido: conBoton({
      titulo: 'Restablece tu contraseña',
      parrafos: [
        `Recibimos una solicitud para cambiar la contraseña de la cuenta <strong>{{ .Email }}</strong>. Pulsa el botón para elegir una nueva.`,
      ],
      textoBoton: 'Crear contraseña nueva',
      notas: [CADUCA],
      avisoHtml:
        '<strong>¿No fuiste tú?</strong> Ignora este correo: tu contraseña actual no cambia hasta que se abra el enlace. Si crees que alguien más intenta entrar a tu cuenta, cámbiala desde tu perfil.',
    }),
  },
  {
    id: 'reauthentication',
    archivo: 'reauthentication.html',
    claveAsunto: 'mailer_subjects_reauthentication',
    claveContenido: 'mailer_templates_reauthentication_content',
    descripcion: 'Código para confirmar una operación sensible (reautenticación)',
    variables: ['Email', 'Token'],
    asunto: `{{ .Token }} es tu código de verificación de ${N}`,
    preheader: 'Tu código de un solo uso.',
    contenido: [
      h1('Tu código de verificación'),
      p('Escribe este código para confirmar que eres tú:'),
      codigo('{{ .Token }}'),
      nota('El código sirve una sola vez y caduca pronto.'),
      aviso(`<strong>No compartas este código con nadie.</strong> ${N} nunca te lo pedirá por mensaje ni por llamada.`),
    ].join('\n'),
  },

  // ─── Avisos de seguridad (solo se envían si el aviso está activado en el proyecto) ───
  {
    id: 'password_changed',
    archivo: 'password_changed_notification.html',
    claveAsunto: 'mailer_subjects_password_changed_notification',
    claveContenido: 'mailer_templates_password_changed_notification_content',
    claveActivar: 'mailer_notifications_password_changed_enabled',
    activar: true,
    descripcion: 'Aviso: se cambió la contraseña (también tras restablecerla)',
    variables: ['Email'],
    asunto: 'Cambiaron la contraseña de tu cuenta',
    preheader: 'Si fuiste tú, no tienes que hacer nada.',
    contenido: avisoSeguridad({
      titulo: 'Tu contraseña fue cambiada',
      parrafos: ['La contraseña de tu cuenta <strong>{{ .Email }}</strong> se cambió hace un momento.', 'Si fuiste tú, no tienes que hacer nada.'],
    }),
  },
  {
    id: 'email_changed',
    archivo: 'email_changed_notification.html',
    claveAsunto: 'mailer_subjects_email_changed_notification',
    claveContenido: 'mailer_templates_email_changed_notification_content',
    claveActivar: 'mailer_notifications_email_changed_enabled',
    activar: true,
    descripcion: 'Aviso: se cambió el correo de la cuenta',
    variables: ['Email', 'OldEmail'],
    asunto: 'Cambiaron el correo de tu cuenta',
    preheader: 'El correo de tu cuenta ahora es otro.',
    contenido: avisoSeguridad({
      titulo: 'Tu correo fue cambiado',
      parrafos: ['El correo de tu cuenta cambió de <strong>{{ .OldEmail }}</strong> a <strong>{{ .Email }}</strong>.', 'Si fuiste tú, no tienes que hacer nada.'],
    }),
  },
  {
    id: 'phone_changed',
    archivo: 'phone_changed_notification.html',
    claveAsunto: 'mailer_subjects_phone_changed_notification',
    claveContenido: 'mailer_templates_phone_changed_notification_content',
    claveActivar: 'mailer_notifications_phone_changed_enabled',
    activar: false,
    descripcion: 'Aviso: se cambió el teléfono (la app no usa teléfono todavía)',
    variables: ['Email', 'OldPhone', 'Phone'],
    asunto: 'Cambiaron el teléfono de tu cuenta',
    preheader: 'El teléfono de tu cuenta ahora es otro.',
    contenido: avisoSeguridad({
      titulo: 'Tu número de teléfono fue cambiado',
      parrafos: ['El teléfono de tu cuenta cambió de <strong>{{ .OldPhone }}</strong> a <strong>{{ .Phone }}</strong>.', 'Si fuiste tú, no tienes que hacer nada.'],
    }),
  },
  {
    id: 'identity_linked',
    archivo: 'identity_linked_notification.html',
    claveAsunto: 'mailer_subjects_identity_linked_notification',
    claveContenido: 'mailer_templates_identity_linked_notification_content',
    claveActivar: 'mailer_notifications_identity_linked_enabled',
    activar: false,
    descripcion: 'Aviso: se vinculó un método de acceso, por ejemplo Google (la app no lo usa todavía)',
    variables: ['Email', 'Provider'],
    asunto: 'Vincularon un método de acceso a tu cuenta',
    preheader: 'Se agregó una forma nueva de entrar a tu cuenta.',
    contenido: avisoSeguridad({
      titulo: 'Se vinculó un método de acceso',
      parrafos: ['Tu cuenta de <strong>{{ .Provider }}</strong> se vinculó como método de acceso para <strong>{{ .Email }}</strong>.', 'Si fuiste tú, no tienes que hacer nada.'],
    }),
  },
  {
    id: 'identity_unlinked',
    archivo: 'identity_unlinked_notification.html',
    claveAsunto: 'mailer_subjects_identity_unlinked_notification',
    claveContenido: 'mailer_templates_identity_unlinked_notification_content',
    claveActivar: 'mailer_notifications_identity_unlinked_enabled',
    activar: false,
    descripcion: 'Aviso: se quitó un método de acceso (la app no lo usa todavía)',
    variables: ['Email', 'Provider'],
    asunto: 'Quitaron un método de acceso de tu cuenta',
    preheader: 'Se quitó una forma de entrar a tu cuenta.',
    contenido: avisoSeguridad({
      titulo: 'Se quitó un método de acceso',
      parrafos: ['Tu cuenta de <strong>{{ .Provider }}</strong> dejó de ser un método de acceso para <strong>{{ .Email }}</strong>.', 'Si fuiste tú, no tienes que hacer nada.'],
    }),
  },
  {
    id: 'mfa_factor_enrolled',
    archivo: 'mfa_factor_enrolled_notification.html',
    claveAsunto: 'mailer_subjects_mfa_factor_enrolled_notification',
    claveContenido: 'mailer_templates_mfa_factor_enrolled_notification_content',
    claveActivar: 'mailer_notifications_mfa_factor_enrolled_enabled',
    activar: false,
    descripcion: 'Aviso: se agregó un método de verificación en dos pasos (la app no lo usa todavía)',
    variables: ['Email', 'FactorType'],
    asunto: 'Agregaron un método de verificación a tu cuenta',
    preheader: 'Se agregó una verificación en dos pasos.',
    contenido: avisoSeguridad({
      titulo: 'Se agregó un método de verificación',
      parrafos: ['Se agregó el método de verificación <strong>{{ .FactorType }}</strong> a tu cuenta <strong>{{ .Email }}</strong>.', 'Si fuiste tú, no tienes que hacer nada.'],
    }),
  },
  {
    id: 'mfa_factor_unenrolled',
    archivo: 'mfa_factor_unenrolled_notification.html',
    claveAsunto: 'mailer_subjects_mfa_factor_unenrolled_notification',
    claveContenido: 'mailer_templates_mfa_factor_unenrolled_notification_content',
    claveActivar: 'mailer_notifications_mfa_factor_unenrolled_enabled',
    activar: false,
    descripcion: 'Aviso: se quitó un método de verificación en dos pasos (la app no lo usa todavía)',
    variables: ['Email', 'FactorType'],
    asunto: 'Quitaron un método de verificación de tu cuenta',
    preheader: 'Se quitó una verificación en dos pasos.',
    contenido: avisoSeguridad({
      titulo: 'Se quitó un método de verificación',
      parrafos: ['Se quitó el método de verificación <strong>{{ .FactorType }}</strong> de tu cuenta <strong>{{ .Email }}</strong>.', 'Si fuiste tú, no tienes que hacer nada.'],
    }),
  },
].map((t) => ({ ...t, html: layout({ preheader: t.preheader, contenido: t.contenido }) }));
