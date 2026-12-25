import Link from 'next/link';
import { Lock } from 'lucide-react';
import { Card, CardContent } from '@flowfinance/ui';
import { PLUS_ONLY } from '@/lib/plans/access';

export function PlusNotice() {
  return (
    <Card>
      <CardContent className="flex items-start gap-3 py-4 text-sm">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p className="text-muted-foreground">
          {PLUS_ONLY}{' '}
          <Link href="/app/plan" className="text-foreground underline">
            Ver tu plan
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
