import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  KasBankJenis,
  KasBankRepository,
  KasBankValidationError,
} from '@/server/repositories/kasBank.repository';

const kasBankRepository = new KasBankRepository();

function canViewKasBank(permissions: string[], isSuperAdmin: boolean): boolean {
  return (
    isSuperAdmin ||
    permissions.includes('buku_besar_view') ||
    permissions.includes('buku_besar_manage')
  );
}

function canManageKasBank(permissions: string[], isSuperAdmin: boolean): boolean {
  return isSuperAdmin || permissions.includes('buku_besar_manage');
}

export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!canViewKasBank(caller.permissions, caller.is_super_admin)) {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak: butuh izin buku_besar_view atau buku_besar_manage' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get('id');

    if (idParam) {
      const id = parseInt(idParam, 10);
      if (Number.isNaN(id) || id <= 0) {
        return NextResponse.json({ success: false, message: 'ID transaksi tidak valid' }, { status: 400 });
      }
      const row = await kasBankRepository.getById(id);
      if (!row) {
        return NextResponse.json({ success: false, message: 'Transaksi tidak ditemukan' }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        data: row,
        message: 'Berhasil mengambil detail transaksi Kas & Bank',
      });
    }

    const jenisParam = searchParams.get('jenis');
    const jenis: KasBankJenis | undefined =
      jenisParam === 'PEMBAYARAN' || jenisParam === 'PENERIMAAN' || jenisParam === 'TRANSFER'
        ? jenisParam
        : undefined;

    const akunKasRaw = searchParams.get('akun_kas_coa_id');
    const satelitRaw = searchParams.get('satelit_id');
    const limit = parseInt(searchParams.get('limit') || '20', 10);
    const offset = parseInt(searchParams.get('offset') || '0', 10);

    const { data, total } = await kasBankRepository.listTransaksi({
      jenis,
      status: searchParams.get('status') || undefined,
      akun_kas_coa_id: akunKasRaw ? parseInt(akunKasRaw, 10) : undefined,
      satelit_id: satelitRaw ? parseInt(satelitRaw, 10) : undefined,
      start_date: searchParams.get('start_date') || undefined,
      end_date: searchParams.get('end_date') || undefined,
      search: searchParams.get('search') || undefined,
      limit: Number.isNaN(limit) ? 20 : limit,
      offset: Number.isNaN(offset) ? 0 : offset,
    });

    return NextResponse.json({
      success: true,
      data,
      meta: {
        total,
        limit: Number.isNaN(limit) ? 20 : Math.min(Math.max(1, limit), 200),
        offset: Number.isNaN(offset) ? 0 : Math.max(0, offset),
      },
    });
  } catch (error) {
    console.error('[KasBankTransaksi] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!canManageKasBank(caller.permissions, caller.is_super_admin)) {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak: butuh izin buku_besar_manage' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const created = await kasBankRepository.createTransaksi(body, caller.user_id);

    return NextResponse.json(
      {
        success: true,
        data: created,
        message:
          created.status === 'Posted'
            ? `Transaksi ${created.nomor_dokumen} berhasil disimpan dan diposting ke Jurnal (${created.jurnal_nomor_referensi})`
            : `Draft transaksi ${created.nomor_dokumen} berhasil disimpan`,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof KasBankValidationError) {
      return NextResponse.json({ success: false, message: error.message }, { status: error.statusCode });
    }
    console.error('[KasBankTransaksi] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!canManageKasBank(caller.permissions, caller.is_super_admin)) {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak: butuh izin buku_besar_manage' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const id = parseInt(String(body?.id || ''), 10);
    if (Number.isNaN(id) || id <= 0) {
      return NextResponse.json({ success: false, message: 'ID transaksi tidak valid' }, { status: 400 });
    }

    const updated = await kasBankRepository.updateDraftTransaksi({ ...body, id }, caller.user_id);

    return NextResponse.json({
      success: true,
      data: updated,
      message:
        updated.status === 'Posted'
          ? `Transaksi ${updated.nomor_dokumen} berhasil diperbarui dan diposting`
          : `Draft transaksi ${updated.nomor_dokumen} berhasil diperbarui`,
    });
  } catch (error) {
    if (error instanceof KasBankValidationError) {
      return NextResponse.json({ success: false, message: error.message }, { status: error.statusCode });
    }
    console.error('[KasBankTransaksi] PUT error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!canManageKasBank(caller.permissions, caller.is_super_admin)) {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak: butuh izin buku_besar_manage' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = parseInt(searchParams.get('id') || '', 10);
    if (Number.isNaN(id) || id <= 0) {
      return NextResponse.json({ success: false, message: 'ID transaksi tidak valid' }, { status: 400 });
    }

    await kasBankRepository.deleteDraftTransaksi(id);
    return NextResponse.json({
      success: true,
      data: { id },
      message: 'Draft transaksi berhasil dihapus',
    });
  } catch (error) {
    if (error instanceof KasBankValidationError) {
      return NextResponse.json({ success: false, message: error.message }, { status: error.statusCode });
    }
    console.error('[KasBankTransaksi] DELETE error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
