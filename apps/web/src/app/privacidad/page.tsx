import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LegalDocument } from '@/components/legal/legal-document';
import { legalInfo } from '@/lib/legal/info';
import { privacyPolicy } from '@/lib/legal/privacidad';

// Los datos del responsable se leen al responder, no al compilar.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Política de privacidad' };

export default function PrivacyPage() {
  const info = legalInfo();
  if (!info) notFound();
  return <LegalDocument title="Política de privacidad" info={info} source={privacyPolicy(info)} />;
}
