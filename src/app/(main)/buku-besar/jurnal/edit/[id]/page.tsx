'use client';

import { useParams } from 'next/navigation';
import { JurnalFormEditor } from '@/components/buku-besar/JurnalFormEditor';

export default function EditJurnalPage() {
  const params = useParams();
  const editId = params?.id ? Number(params.id) : undefined;

  return <JurnalFormEditor mode="edit" editId={editId} />;
}
