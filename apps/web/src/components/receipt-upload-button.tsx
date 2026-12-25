'use client';

import { useRef, useTransition } from 'react';
import { Paperclip } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@flowfinance/ui';
import { uploadAttachment } from '@/lib/attachments/upload';

/** Adjunta la factura de un gasto sin salir de la lista. */
export function ReceiptUploadButton({ transactionId, label }: { transactionId: string; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [isUploading, startUploading] = useTransition();

  const upload = (file: File | undefined) => {
    if (!file) return;
    startUploading(async () => {
      const result = await uploadAttachment(file, 'transaction', transactionId);
      if (result.ok) toast.success('Comprobante guardado.');
      else toast.error(result.error);
      if (input.current) input.current.value = '';
    });
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => upload(e.target.files?.[0])}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isUploading}
        aria-label={`Adjuntar comprobante de ${label}`}
        onClick={() => input.current?.click()}
      >
        <Paperclip className="mr-1.5 h-4 w-4" aria-hidden="true" />
        {isUploading ? 'Subiendo…' : 'Adjuntar'}
      </Button>
    </>
  );
}
