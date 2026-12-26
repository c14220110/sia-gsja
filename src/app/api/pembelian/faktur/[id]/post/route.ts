import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  PembelianRepository,
  getPgErrorStatus,
  hasPembelianPerm,
  parsePositiveInt,
} from '@/server/repositories/pembelian.repository';

const pembelianRepository = new PembelianRepository();

interface FakturPostBody {
  action?: 'post' | 'cancel';
  catatan?: string | null;
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPembelianPerm(caller, 'pembelian_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId, 'Faktur ID');
    const body = (await request.json().catch(() => ({}))) as FakturPostBody;
    const action = body.action || 'post';
    if (!['post', 'cancel'].includes(action)) {
      return NextResponse.json({ success: false, message: 'Aksi Faktur tidak valid' }, { status: 400 });
    }
    const updated = await pembelianRepository.actOnFaktur(id, action, body.catatan || null, caller);
    return NextResponse.json({
      success: true,
      data: updated,
      message: `Faktur ${updated.nomor_faktur} diperbarui menjadi ${updated.status}`,
    });
  } catch (error) {
    console.error('[PembelianFakturPost] POST error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
