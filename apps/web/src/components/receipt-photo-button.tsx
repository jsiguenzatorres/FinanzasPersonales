'use client';

import { useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@flowfinance/ui';
import { getReceiptUrlAction } from '@/lib/attachments/actions';

/** Abre la foto que se guardó al leer el recibo. */
export function ReceiptPhotoButton({ transactionId }: { transactionId: string }) {
  const [isOpening, startOpening] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isOpening}
      onClick={() =>
        startOpening(async () => {
          const url = await getReceiptUrlAction(transactionId).catch(() => null);
          if (url) window.open(url, '_blank', 'noopener,noreferrer');
          else toast.error('No se pudo abrir la foto del recibo.');
        })
      }
    >
      {isOpening ? 'Abriendo…' : 'Ver foto del recibo'}
    </Button>
  );
}
