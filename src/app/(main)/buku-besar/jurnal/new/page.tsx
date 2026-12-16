'use client';

import { useSearchParams } from 'next/navigation';
import { JurnalFormEditor } from '@/components/buku-besar/JurnalFormEditor';

export default function JurnalBaruPage() {
  const searchParams = useSearchParams();
  const reverseParam = searchParams.get('reverse');
  const reverseId = reverseParam ? Number(reverseParam) : undefined;

  return <JurnalFormEditor mode="create" reverseId={reverseId} />;
}
