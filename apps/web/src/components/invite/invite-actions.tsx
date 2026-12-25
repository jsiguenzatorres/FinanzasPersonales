'use client';

import { useState } from 'react';
import { Check, Copy, MessageCircle, Share2 } from 'lucide-react';
import { Button, Input } from '@flowfinance/ui';

export function InviteActions({ url, message }: { url: string; message: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setFailed(false);
      setCopied(true);
    } catch {
      setFailed(true);
    }
  };

  const share = async () => {
    // Sin el menú de compartir del equipo, se copia.
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title: 'NovaCashtera', text: message, url });
    } catch (error) {
      if ((error as Error).name !== 'AbortError') await copy();
    }
  };

  return (
    <div className="space-y-3">
      <Input readOnly value={url} aria-label="Enlace para invitar" onFocus={(e) => e.currentTarget.select()} />
      <div className="grid gap-2 sm:grid-cols-3">
        <Button type="button" onClick={share}>
          <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
          Compartir
        </Button>
        <Button asChild variant="outline">
          <a href={`https://wa.me/?text=${encodeURIComponent(`${message} ${url}`)}`} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" />
            WhatsApp
          </a>
        </Button>
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? <Check className="mr-2 h-4 w-4" aria-hidden="true" /> : <Copy className="mr-2 h-4 w-4" aria-hidden="true" />}
          {copied ? 'Copiado' : 'Copiar enlace'}
        </Button>
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {failed ? 'No se pudo copiar: mantén presionado el enlace de arriba y cópialo.' : ''}
      </p>
    </div>
  );
}
