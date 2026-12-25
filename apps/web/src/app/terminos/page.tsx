import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LegalDocument } from '@/components/legal/legal-document';
import { legalInfo } from '@/lib/legal/info';
import { termsOfUse } from '@/lib/legal/terminos';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Términos de uso' };

export default function TermsPage() {
  const info = legalInfo();
  if (!info) notFound();
  return <LegalDocument title="Términos de uso" info={info} source={termsOfUse(info)} />;
}
