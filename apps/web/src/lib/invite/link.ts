/** Lo que se comparte para invitar a alguien: la portada de la app y una frase. */
export const INVITE_MESSAGE = 'Estoy llevando mis cuentas con NovaCashtera. Pruébala:';

export function inviteUrl(appUrl: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  return (appUrl ?? 'http://localhost:3000').replace(/\/$/, '');
}
