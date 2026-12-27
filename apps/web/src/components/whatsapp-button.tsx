import Link from 'next/link';
import { Button } from '@flowfinance/ui';
import { MessageCircle } from 'lucide-react';
import { whatsappNumber, whatsappUrl } from '@/lib/loans/whatsapp';

/** Abre WhatsApp con el cobro ya escrito; el usuario lo revisa y lo envía. Sin celular, WhatsApp pregunta a quién. */
export function WhatsappButton({
  message,
  phone,
  country,
  phoneHref,
  addPhoneLabel = 'agrégalo',
}: {
  message: string;
  phone: string | null;
  /** País del usuario, para completar el código de un número local. */
  country: string | null;
  /** Dónde se agrega o corrige el celular. */
  phoneHref: string;
  addPhoneLabel?: string;
}) {
  const number = whatsappNumber(phone, country);
  return (
    <div className="space-y-1.5">
      <Button asChild variant="outline" className="w-full">
        <a href={whatsappUrl(message, number)} target="_blank" rel="noopener noreferrer">
          <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" />
          Cobrar por WhatsApp
        </a>
      </Button>
      <p className="text-xs text-muted-foreground">
        El mensaje ya va escrito; puedes cambiarlo antes de enviarlo.
        {!number && (
          <>
            {' '}
            {phone
              ? 'No pude leer el celular guardado: elige a la persona en WhatsApp o '
              : 'No hay celular guardado: elige a la persona en WhatsApp o '}
            <Link href={phoneHref} className="underline">
              {phone ? 'corrígelo' : addPhoneLabel}
            </Link>
            .
          </>
        )}
      </p>
    </div>
  );
}
