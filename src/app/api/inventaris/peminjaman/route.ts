import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { InventarisWorkflowRepository } from '@/server/repositories/inventarisWorkflow.repository';

const workflowRepo = new InventarisWorkflowRepository();

export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_view') && !caller.permissions.includes('inventaris_peminjaman')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || undefined;
    const status = searchParams.get('status') || undefined;
    const mode = searchParams.get('mode') || undefined;
    const limit = Math.min(parseInt(searchParams.get('limit') || '15', 10) || 15, 100);
    const offset = parseInt(searchParams.get('offset') || '0', 10) || 0;
    const satelit_id = (!caller.is_super_admin && caller.role_name?.toUpperCase().includes('SATELIT') && caller.satelit_id)
      ? caller.satelit_id.toString()
      : (searchParams.get('satelit_id') || undefined);

    const { data, total, pendingCount, activeLoanCount } = await workflowRepo.getPeminjamanList({
      search, satelit_id, status, mode, limit, offset,
    });
    return NextResponse.json({ success: true, data, meta: { total, limit, offset, pendingCount, activeLoanCount } });
  } catch (error) {
    console.error('[InventarisPeminjamanListRoute] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_peminjaman') && !caller.permissions.includes('inventaris_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const rawIds: any[] = Array.isArray(body.barang_ids) ? body.barang_ids : (body.barang_id ? [body.barang_id] : []);
    const barang_ids = [...new Set(rawIds.map((id) => parseInt(id, 10)).filter((id) => Number.isInteger(id) && id > 0))];

    if (barang_ids.length === 0) {
      return NextResponse.json({ success: false, message: 'Minimal pilih 1 barang untuk dipinjam' }, { status: 400 });
    }
    if (!['Jemaat', 'Satelit', 'Lain-lain'].includes(body.peminjam_tipe)) {
      return NextResponse.json({ success: false, message: 'Tipe peminjam tidak valid' }, { status: 400 });
    }
    if (body.peminjam_tipe === 'Jemaat' && !body.peminjam_jemaat_id) {
      return NextResponse.json({ success: false, message: 'Jemaat peminjam wajib dipilih' }, { status: 400 });
    }
    if (body.peminjam_tipe === 'Satelit' && !body.peminjam_satelit_id) {
      return NextResponse.json({ success: false, message: 'Satelit peminjam wajib dipilih' }, { status: 400 });
    }
    if (body.peminjam_tipe === 'Lain-lain' && !body.peminjam_nama_lain?.trim()) {
      return NextResponse.json({ success: false, message: 'Nama peminjam wajib diisi' }, { status: 400 });
    }

    const ids = await workflowRepo.createPeminjamanBatch({
      barang_ids,
      peminjam_tipe: body.peminjam_tipe,
      peminjam_satelit_id: body.peminjam_satelit_id ? parseInt(body.peminjam_satelit_id, 10) : null,
      peminjam_jemaat_id: body.peminjam_jemaat_id ? parseInt(body.peminjam_jemaat_id, 10) : null,
      peminjam_nama_lain: body.peminjam_nama_lain || null,
      tanggal_pinjam: body.tanggal_pinjam || null,
      tanggal_rencana_kembali: body.tanggal_rencana_kembali || null,
      catatan: body.catatan || null,
      dicatat_oleh: caller.user_id,
    });

    return NextResponse.json(
      { success: true, data: { ids }, message: `${ids.length} pengajuan peminjaman dikirim untuk persetujuan` },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('[InventarisPeminjamanListRoute] POST error:', error);
    return NextResponse.json({ success: false, message: error?.message || 'Internal Server Error' }, { status: 400 });
  }
}
