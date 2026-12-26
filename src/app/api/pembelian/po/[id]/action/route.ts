import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  PembelianRepository,
  getPgErrorStatus,
  hasPembelianPerm,
  parsePositiveInt,
} from '@/server/repositories/pembelian.repository';

const pembelianRepository = new PembelianRepository();

interface PoActionBody {
  action?: 'order' | 'close' | 'cancel';
  catatan?: string | null;
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPembelianPerm(caller, 'pembelian_create', 'pembelian_approve', 'pembelian_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId, 'PO ID');
    const body = (await request.json()) as PoActionBody;
    if (!body.action || !['order', 'close', 'cancel'].includes(body.action)) {
      return NextResponse.json({ success: false, message: 'Aksi PO tidak valid' }, { status: 400 });
    }
    const updated = await pembelianRepository.actOnPo(id, body.action, body.catatan || null, caller);
    return NextResponse.json({
      success: true,
      data: updated,
      message: `Status PO ${updated.nomor_po} diperbarui menjadi ${updated.status}`,
    });
  } catch (error) {
    console.error('[PembelianPOAction] POST error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
