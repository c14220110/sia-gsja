import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  KasBankRepository,
  KasBankValidationError,
} from '@/server/repositories/kasBank.repository';

const kasBankRepository = new KasBankRepository();

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('buku_besar_manage')) {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak: butuh izin buku_besar_manage' },
      { status: 403 }
    );
  }

  try {
    const { id: rawId } = await params;
    const id = parseInt(rawId, 10);
    if (Number.isNaN(id) || id <= 0) {
      return NextResponse.json({ success: false, message: 'ID transaksi tidak valid' }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const action = body?.action === 'void' ? 'void' : body?.action === 'post' ? 'post' : null;
    if (!action) {
      return NextResponse.json(
        { success: false, message: "Field action wajib berupa 'post' atau 'void'" },
        { status: 400 }
      );
    }

    const reason = typeof body?.reason === 'string' ? body.reason : null;
    const result = await kasBankRepository.postOrVoidTransaksi(id, action, caller.user_id, reason);

    return NextResponse.json({
      success: true,
      data: result.transaksi,
      meta: result.reversal_jurnal_id
        ? {
            reversal_jurnal_id: result.reversal_jurnal_id,
            reversal_nomor_referensi: result.reversal_nomor_referensi,
          }
        : undefined,
      message:
        action === 'post'
          ? `Transaksi ${result.transaksi.nomor_dokumen} berhasil diposting ke Jurnal (${result.transaksi.jurnal_nomor_referensi})`
          : result.reversal_nomor_referensi
            ? `Transaksi ${result.transaksi.nomor_dokumen} berhasil di-Void dengan jurnal pembalik ${result.reversal_nomor_referensi}`
            : `Transaksi ${result.transaksi.nomor_dokumen} berhasil di-Void`,
    });
  } catch (error) {
    if (error instanceof KasBankValidationError) {
      return NextResponse.json({ success: false, message: error.message }, { status: error.statusCode });
    }
    console.error('[KasBankPost] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
