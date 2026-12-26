import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  PembelianRepository,
  getPgErrorStatus,
  hasPembelianPerm,
  parsePositiveInt,
} from '@/server/repositories/pembelian.repository';

const pembelianRepository = new PembelianRepository();

interface GrnPostBody {
  action?: 'post' | 'cancel';
  kategori_barang_map?: Record<string, number>;
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPembelianPerm(caller, 'pembelian_receive', 'pembelian_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId, 'GRN ID');
    const body = (await request.json().catch(() => ({}))) as GrnPostBody;
    const action = body.action || 'post';
    if (!['post', 'cancel'].includes(action)) {
      return NextResponse.json({ success: false, message: 'Aksi GRN tidak valid' }, { status: 400 });
    }
    const updated = await pembelianRepository.actOnGrn(
      id,
      action,
      { kategori_barang_map: body.kategori_barang_map },
      caller
    );
    return NextResponse.json({
      success: true,
      data: updated,
      message: `GRN ${updated.nomor_grn} diperbarui menjadi ${updated.status}`,
    });
  } catch (error) {
    console.error('[PembelianGRNPost] POST error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
