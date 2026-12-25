import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@flowfinance/ui';
import { InviteActions } from '@/components/invite/invite-actions';

export default function InvitePage() {
  const url = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <h1 className="font-display text-2xl">Invitar a alguien</h1>
      <Card className="animate-fade-in-up">
        <CardHeader>
          <CardTitle className="text-base">Comparte NovaCashtera</CardTitle>
          <CardDescription>
            Quien abra el enlace crea su propia cuenta. No verá nada de lo tuyo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <InviteActions url={url} message="Estoy llevando mis cuentas con NovaCashtera. Pruébala:" />
        </CardContent>
      </Card>
    </div>
  );
}
