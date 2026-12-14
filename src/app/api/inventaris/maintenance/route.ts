import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { InventarisWorkflowRepository } from '@/server/repositories/inventarisWorkflow.repository';
import { deleteR2InventarisIfUnused } from '@/lib/r2';

const workflowRepo = new InventarisWorkflowRepository();

export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_view') && !caller.permissions.includes('inventaris_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || undefined;
    const jenis = searchParams.get('jenis') || undefined;
    const status = searchParams.get('status') || undefined;
    const limit = Math.min(parseInt(searchParams.get('limit') || '15', 10) || 15, 100);
    const offset = parseInt(searchParams.get('offset') || '0', 10) || 0;
    const satelit_id = (!caller.is_super_admin && caller.role_name?.toUpperCase().includes('SATELIT') && caller.satelit_id)
      ? caller.satelit_id.toString()
      : (searchParams.get('satelit_id') || undefined);

    const { data, total, pendingCount, inProgressCount } = await workflowRepo.getMaintenanceList({
      search, satelit_id, jenis, status, limit, offset,
    });
    return NextResponse.json({ success: true, data, meta: { total, limit, offset, pendingCount, inProgressCount } });
  } catch (error) {
    console.error('[InventarisMaintenanceListRoute] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  let submittedFotoBukti: string | null = null;
  try {
    const body = await request.json();
    submittedFotoBukti = typeof body.foto_bukti === 'string' ? (body.foto_bukti.trim() || null) : null;

    const barangId = parseInt(body.barang_id, 10);
    if (!Number.isInteger(barangId) || barangId <= 0) {
      if (submittedFotoBukti) await deleteR2InventarisIfUnused(submittedFotoBukti);
      return NextResponse.json({ success: false, message: 'Aset wajib dipilih' }, { status: 400 });
    }
    if (!['Rutin', 'Tidak Rutin', 'Kendaraan'].includes(body.jenis_maintenance)) {
      if (submittedFotoBukti) await deleteR2InventarisIfUnused(submittedFotoBukti);
      return NextResponse.json({ success: false, message: 'Jenis maintenance tidak valid' }, { status: 400 });
    }

    const targetStatus = body.status === 'Draft' ? 'Draft' : 'Menunggu';
    const id = await workflowRepo.createMaintenance({
      barang_id: barangId,
      jenis_maintenance: body.jenis_maintenance,
      jenis_pemeliharaan: body.jenis_pemeliharaan || null,
      tanggal_mulai: body.tanggal_mulai || null,
      tanggal_selesai: body.tanggal_selesai || null,
      vendor_teknisi: body.vendor_teknisi || null,
      estimasi_biaya: body.estimasi_biaya !== undefined && body.estimasi_biaya !== '' ? parseFloat(body.estimasi_biaya) : 0,
      urgensi: body.urgensi || null,
      deskripsi_masalah: body.deskripsi_masalah || null,
      rincian_aktivitas: Array.isArray(body.rincian_aktivitas) ? body.rincian_aktivitas : [],
      detail_kendaraan: body.detail_kendaraan && typeof body.detail_kendaraan === 'object' ? body.detail_kendaraan : {},
      foto_bukti: submittedFotoBukti,
      status: targetStatus,
      dicatat_oleh: caller.user_id,
    });

    return NextResponse.json(
      {
        success: true,
        data: { id },
        message: targetStatus === 'Draft'
          ? 'Draft maintenance berhasil disimpan'
          : 'Pengajuan maintenance berhasil dikirim untuk persetujuan',
      },
      { status: 201 }
    );
  } catch (error: any) {
    if (submittedFotoBukti) {
      await deleteR2InventarisIfUnused(submittedFotoBukti);
    }
    console.error('[InventarisMaintenanceListRoute] POST error:', error);
    return NextResponse.json({ success: false, message: error?.message || 'Internal Server Error' }, { status: 400 });
  }
}

export async function PUT(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const id = parseInt(body.id, 10);
    const barangId = parseInt(body.barang_id, 10);
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(barangId) || barangId <= 0) {
      return NextResponse.json({ success: false, message: 'ID maintenance dan aset wajib diisi' }, { status: 400 });
    }
    if (!['Rutin', 'Tidak Rutin', 'Kendaraan'].includes(body.jenis_maintenance)) {
      return NextResponse.json({ success: false, message: 'Jenis maintenance tidak valid' }, { status: 400 });
    }

    const targetStatus = body.status === 'Draft' ? 'Draft' : 'Menunggu';
    const updated = await workflowRepo.updateMaintenance(id, {
      barang_id: barangId,
      jenis_maintenance: body.jenis_maintenance,
      jenis_pemeliharaan: body.jenis_pemeliharaan || null,
      tanggal_mulai: body.tanggal_mulai || null,
      tanggal_selesai: body.tanggal_selesai || null,
      vendor_teknisi: body.vendor_teknisi || null,
      estimasi_biaya: body.estimasi_biaya !== undefined && body.estimasi_biaya !== '' ? parseFloat(body.estimasi_biaya) : 0,
      urgensi: body.urgensi || null,
      deskripsi_masalah: body.deskripsi_masalah || null,
      rincian_aktivitas: Array.isArray(body.rincian_aktivitas) ? body.rincian_aktivitas : [],
      detail_kendaraan: body.detail_kendaraan && typeof body.detail_kendaraan === 'object' ? body.detail_kendaraan : {},
      foto_bukti: typeof body.foto_bukti === 'string' ? (body.foto_bukti.trim() || null) : null,
      status: targetStatus,
    });
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Data maintenance tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: updated,
      message: targetStatus === 'Draft' ? 'Draft maintenance diperbarui' : 'Pengajuan maintenance berhasil dikirim',
    });
  } catch (error: any) {
    console.error('[InventarisMaintenanceListRoute] PUT error:', error);
    return NextResponse.json({ success: false, message: error?.message || 'Internal Server Error' }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = parseInt(searchParams.get('id') || '', 10);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ success: false, message: 'ID maintenance wajib diisi' }, { status: 400 });
    }

    const deleted = await workflowRepo.deleteMaintenance(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Data maintenance tidak ditemukan' }, { status: 404 });
    }
    if (deleted.foto_bukti) {
      await deleteR2InventarisIfUnused(deleted.foto_bukti);
    }
    return NextResponse.json({ success: true, message: 'Data maintenance berhasil dihapus' });
  } catch (error: any) {
    console.error('[InventarisMaintenanceListRoute] DELETE error:', error);
    return NextResponse.json({ success: false, message: error?.message || 'Internal Server Error' }, { status: 400 });
  }
}
