import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  PembelianRepository,
  getPgErrorStatus,
  hasPembelianPerm,
  parsePositiveInt,
} from '@/server/repositories/pembelian.repository';

const pembelianRepository = new PembelianRepository();

interface ReturPostBody {
  action?: 'pickup' | 'complete' | 'cancel';
  catatan?: string | null;
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  let body: ReturPostBody;
  try {
    body = (await request.json()) as ReturPostBody;
  } catch {
    return NextResponse.json({ success: false, message: 'Payload JSON tidak valid' }, { status: 400 });
  }

  const action = body.action;
  if (!action || !['pickup', 'complete', 'cancel'].includes(action)) {
    return NextResponse.json({ success: false, message: 'Aksi Retur tidak valid' }, { status: 400 });
  }

  const allowed = action === 'complete'
    ? hasPembelianPerm(caller, 'pembelian_manage')
    : hasPembelianPerm(caller, 'pembelian_receive', 'pembelian_manage');

  if (!allowed) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId, 'Retur ID');
    const updated = await pembelianRepository.actOnRetur(id, action, body.catatan || null, caller);
    return NextResponse.json({
      success: true,
      data: updated,
      message: `Retur ${updated.nomor_retur} diperbarui menjadi ${updated.status}`,
    });
  } catch (error) {
    console.error('[PembelianReturPost] POST error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
