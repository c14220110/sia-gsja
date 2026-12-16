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
  if (!canApproveInventaris(caller) || (!caller.is_super_admin && !caller.permissions.includes('inventaris_peminjaman') && !caller.permissions.includes('inventaris_manage'))) {
    return NextResponse.json({ success: false, message: 'Forbidden: Anda tidak memiliki hak persetujuan peminjaman' }, { status: 403 });
  }

  try {
    const { id } = await params;
    const peminjamanId = parseInt(id, 10);
    if (!Number.isInteger(peminjamanId) || peminjamanId <= 0) {
      return NextResponse.json({ success: false, message: 'ID peminjaman tidak valid' }, { status: 400 });
    }

    const body = await request.json();
    const action = body.action === 'approve' ? 'approve' : (body.action === 'reject' ? 'reject' : null);
    if (!action) {
      return NextResponse.json({ success: false, message: 'Aksi harus approve atau reject' }, { status: 400 });
    }

    const res = await workflowRepo.decidePeminjaman(peminjamanId, {
      action,
      user_id: caller.user_id,
      role_id: caller.role_id,
      catatan_approval: body.catatan_approval || null,
    });
    return NextResponse.json({ success: res.ok, message: res.message }, { status: res.httpStatus });
  } catch (error) {
    console.error('[InventarisPeminjamanApproveRoute] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
