/**
 * Dirección pública del portal del deudor, sin protocolo, para mostrarla en pantalla ("dominio.com/portal").
 * Sale de NEXT_PUBLIC_APP_URL para que siga bien si cambia el dominio de la app (antes estaba fija en el texto).
 */
export function portalUrlLabel(appUrl: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  try {
    return `${new URL(appUrl ?? '').host}/portal`;
  } catch {
    // Misma dirección de respaldo que usan los enlaces de los correos (auth y portal) en desarrollo.
    return 'localhost:3000/portal';
  }
}
