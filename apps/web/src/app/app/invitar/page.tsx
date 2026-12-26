import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@flowfinance/ui';
import { InviteActions } from '@/components/invite/invite-actions';
import { INVITE_MESSAGE, inviteUrl } from '@/lib/invite/link';

export default function InvitePage() {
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
          <InviteActions url={inviteUrl()} message={INVITE_MESSAGE} />
        </CardContent>
      </Card>
    </div>
  );
}
