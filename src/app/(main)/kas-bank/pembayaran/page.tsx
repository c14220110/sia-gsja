'use client';

import { KasBankTransactionWorkspace } from '@/components/kas-bank/KasBankShared';

export default function KasBankPembayaranPage() {
  return <KasBankTransactionWorkspace jenis="PEMBAYARAN" />;
}
