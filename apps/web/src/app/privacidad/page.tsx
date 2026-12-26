import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LegalDocument } from '@/components/legal/legal-document';
import { captchaSiteKey } from '@/lib/captcha/config';
import { legalInfo } from '@/lib/legal/info';
import { privacyPolicy } from '@/lib/legal/privacidad';
import { wompiConfig } from '@/lib/payments/config';

// Los datos del responsable se leen al responder, no al compilar.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Política de privacidad' };

export default function PrivacyPage() {
  const info = legalInfo();
  if (!info) notFound();
  return <LegalDocument title="Política de privacidad" info={info} source={privacyPolicy(info, { captcha: captchaSiteKey() !== null, cards: wompiConfig() !== null })} />;
}
