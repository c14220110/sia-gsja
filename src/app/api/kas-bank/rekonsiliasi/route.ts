import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  KasBankRepository,
  KasBankValidationError,
} from '@/server/repositories/kasBank.repository';

const kasBankRepository = new KasBankRepository();

export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  const canView =
    caller.is_super_admin ||
    caller.permissions.includes('buku_besar_view') ||
    caller.permissions.includes('buku_besar_manage');
  if (!canView) {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak: butuh izin buku_besar_view atau buku_besar_manage' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const akunKasRaw = searchParams.get('akun_kas_coa_id');
    const akunKasCoaId = parseInt(akunKasRaw || '', 10);
    if (Number.isNaN(akunKasCoaId) || akunKasCoaId <= 0) {
      return NextResponse.json(
        { success: false, message: 'Parameter akun_kas_coa_id wajib diisi' },
        { status: 400 }
      );
    }

    const satelitRaw = searchParams.get('satelit_id');
    const reconcileParam = searchParams.get('reconcile_status');
    const reconcileStatus =
      reconcileParam === 'reconciled' || reconcileParam === 'unreconciled'
        ? reconcileParam
        : 'all';

    const result = await kasBankRepository.getRekonsiliasi({
      akun_kas_coa_id: akunKasCoaId,
      start_date: searchParams.get('start_date') || undefined,
      end_date: searchParams.get('end_date') || undefined,
      satelit_id: satelitRaw ? parseInt(satelitRaw, 10) : undefined,
      reconcile_status: reconcileStatus,
    });

    return NextResponse.json({
      success: true,
      data: result.items,
      meta: {
        total: result.items.length,
        limit: result.items.length,
        offset: 0,
        summary: result.summary,
      },
    });
  } catch (error) {
    if (error instanceof KasBankValidationError) {
      return NextResponse.json({ success: false, message: error.message }, { status: error.statusCode });
    }
    console.error('[KasBankRekonsiliasi] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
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
    const body = await request.json();
    const ids = Array.isArray(body?.ids) ? body.ids : [];
    const isReconciled =
      typeof body?.is_reconciled === 'boolean' ? body.is_reconciled : undefined;

    const result = await kasBankRepository.toggleRekonsiliasi(ids, caller.user_id, isReconciled);

    return NextResponse.json({
      success: true,
      data: result,
      message: `Berhasil memperbarui status rekonsiliasi untuk ${result.updated_ids.length} transaksi`,
    });
  } catch (error) {
    if (error instanceof KasBankValidationError) {
      return NextResponse.json({ success: false, message: error.message }, { status: error.statusCode });
    }
    console.error('[KasBankRekonsiliasi] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
