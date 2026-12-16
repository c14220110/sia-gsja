import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { InventarisWorkflowRepository } from '@/server/repositories/inventarisWorkflow.repository';

const workflowRepo = new InventarisWorkflowRepository();

export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_view') && !caller.permissions.includes('inventaris_mutasi')) {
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

    const { data, total, pendingCount } = await workflowRepo.getMutasiList({
      search, satelit_id, status, limit, offset,
    });
    return NextResponse.json({ success: true, data, meta: { total, limit, offset, pendingCount } });
  } catch (error) {
    console.error('[InventarisMutasiListRoute] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_mutasi') && !caller.permissions.includes('inventaris_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const rawIds: any[] = Array.isArray(body.barang_ids) ? body.barang_ids : (body.barang_id ? [body.barang_id] : []);
    const barang_ids = [...new Set(rawIds.map((id) => parseInt(id, 10)).filter((id) => Number.isInteger(id) && id > 0))];

    if (barang_ids.length === 0) {
      return NextResponse.json({ success: false, message: 'Minimal pilih 1 barang untuk dimutasi' }, { status: 400 });
    }
    const keSatelitId = parseInt(body.ke_satelit_id, 10);
    if (!keSatelitId) {
      return NextResponse.json({ success: false, message: 'Satelit tujuan wajib dipilih' }, { status: 400 });
    }

    const ids = await workflowRepo.createMutasiBatch({
      barang_ids,
      ke_satelit_id: keSatelitId,
      ke_sublokasi_id: body.ke_sublokasi_id ? parseInt(body.ke_sublokasi_id, 10) : null,
      tanggal_mutasi: body.tanggal_mutasi || null,
      alasan: body.alasan || null,
      dicatat_oleh: caller.user_id,
      role_id: caller.role_id,
    });

    return NextResponse.json(
      { success: true, data: { ids }, message: `${ids.length} pengajuan mutasi dikirim untuk persetujuan` },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('[InventarisMutasiListRoute] POST error:', error);
    return NextResponse.json({ success: false, message: error?.message || 'Internal Server Error' }, { status: 400 });
  }
}
