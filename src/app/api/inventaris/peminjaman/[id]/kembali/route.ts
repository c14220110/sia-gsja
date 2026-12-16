import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { InventarisWorkflowRepository } from '@/server/repositories/inventarisWorkflow.repository';

const workflowRepo = new InventarisWorkflowRepository();

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_peminjaman') && !caller.permissions.includes('inventaris_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id } = await params;
    const peminjamanId = parseInt(id, 10);
    if (!Number.isInteger(peminjamanId) || peminjamanId <= 0) {
      return NextResponse.json({ success: false, message: 'ID peminjaman tidak valid' }, { status: 400 });
    }

    const body = await request.json();
    const res = await workflowRepo.kembalikanPeminjaman(peminjamanId, {
      user_id: caller.user_id,
      role_id: caller.role_id,
      kondisi_kembali: body.kondisi_kembali || null,
      catatan_kembali: body.catatan_kembali || null,
    });
    return NextResponse.json({ success: res.ok, message: res.message }, { status: res.httpStatus });
  } catch (error) {
    console.error('[InventarisPeminjamanKembaliRoute] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
