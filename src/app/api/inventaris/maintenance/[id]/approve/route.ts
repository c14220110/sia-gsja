import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { canApproveInventaris, InventarisWorkflowRepository } from '@/server/repositories/inventarisWorkflow.repository';

const workflowRepo = new InventarisWorkflowRepository();

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const action = ['approve', 'reject', 'complete'].includes(body.action) ? body.action : null;
  if (!action) {
    return NextResponse.json({ success: false, message: 'Aksi harus approve, reject, atau complete' }, { status: 400 });
  }

  const hasPerm = caller.is_super_admin || caller.permissions.includes('inventaris_manage');
  if (!hasPerm || (action !== 'complete' && !canApproveInventaris(caller))) {
    return NextResponse.json({ success: false, message: 'Forbidden: Anda tidak memiliki hak akses untuk tindakan ini' }, { status: 403 });
  }

  try {
    const { id } = await params;
    const maintenanceId = parseInt(id, 10);
    if (!Number.isInteger(maintenanceId) || maintenanceId <= 0) {
      return NextResponse.json({ success: false, message: 'ID maintenance tidak valid' }, { status: 400 });
    }

    const res = await workflowRepo.decideMaintenance(maintenanceId, {
      action,
      user_id: caller.user_id,
      role_id: caller.role_id,
      catatan_approval: body.catatan_approval || null,
      tanggal_selesai: body.tanggal_selesai || null,
      estimasi_biaya: body.estimasi_biaya !== undefined && body.estimasi_biaya !== '' ? parseFloat(body.estimasi_biaya) : null,
    });
    return NextResponse.json({ success: res.ok, message: res.message }, { status: res.httpStatus });
  } catch (error) {
    console.error('[InventarisMaintenanceApproveRoute] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
