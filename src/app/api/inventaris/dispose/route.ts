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
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_view') && !caller.permissions.includes('inventaris_dispose')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || undefined;
    const status = searchParams.get('status') || undefined;
    const limit = Math.min(parseInt(searchParams.get('limit') || '15', 10) || 15, 100);
    const offset = parseInt(searchParams.get('offset') || '0', 10) || 0;
    const satelit_id = (!caller.is_super_admin && caller.role_name?.toUpperCase().includes('SATELIT') && caller.satelit_id)
      ? caller.satelit_id.toString()
      : (searchParams.get('satelit_id') || undefined);

    const { data, total, pendingCount } = await workflowRepo.getDisposeList({
      search, satelit_id, status, limit, offset,
    });
    return NextResponse.json({ success: true, data, meta: { total, limit, offset, pendingCount } });
  } catch (error) {
    console.error('[InventarisDisposeListRoute] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_dispose') && !caller.permissions.includes('inventaris_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  let submittedFotoBukti: string | null = null;
  try {
    const body = await request.json();
    submittedFotoBukti = typeof body.foto_bukti === 'string' ? (body.foto_bukti.trim() || null) : null;

    const rawIds: any[] = Array.isArray(body.barang_ids) ? body.barang_ids : (body.barang_id ? [body.barang_id] : []);
    const barang_ids = [...new Set(rawIds.map((id) => parseInt(id, 10)).filter((id) => Number.isInteger(id) && id > 0))];

    if (barang_ids.length === 0) {
      if (submittedFotoBukti) await deleteR2InventarisIfUnused(submittedFotoBukti);
      return NextResponse.json({ success: false, message: 'Minimal pilih 1 barang untuk di-disposal' }, { status: 400 });
    }
    if (!body.metode_dispose?.trim() || !body.alasan?.trim()) {
      if (submittedFotoBukti) await deleteR2InventarisIfUnused(submittedFotoBukti);
      return NextResponse.json({ success: false, message: 'Metode dan alasan disposal wajib diisi' }, { status: 400 });
    }

    const ids = await workflowRepo.createDisposeBatch({
      barang_ids,
      tanggal_dispose: body.tanggal_dispose || null,
      metode_dispose: body.metode_dispose,
      alasan: body.alasan,
      nilai_sisa: body.nilai_sisa !== undefined && body.nilai_sisa !== '' ? parseFloat(body.nilai_sisa) : 0,
      penerima: body.penerima || null,
      foto_bukti: submittedFotoBukti,
      dicatat_oleh: caller.user_id,
    });

    return NextResponse.json(
      { success: true, data: { ids }, message: `${ids.length} pengajuan disposal dikirim untuk persetujuan` },
      { status: 201 }
    );
  } catch (error: any) {
    if (submittedFotoBukti) {
      await deleteR2InventarisIfUnused(submittedFotoBukti);
    }
    console.error('[InventarisDisposeListRoute] POST error:', error);
    return NextResponse.json({ success: false, message: error?.message || 'Internal Server Error' }, { status: 400 });
  }
}
