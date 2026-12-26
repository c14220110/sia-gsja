import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  PembelianRepository,
  getPgErrorStatus,
  hasPembelianPerm,
  parsePositiveInt,
} from '@/server/repositories/pembelian.repository';

const pembelianRepository = new PembelianRepository();

interface PrApproveBody {
  action?: 'submit' | 'approve' | 'approve_partial' | 'reject' | 'cancel';
  catatan?: string | null;
  approved_detail_ids?: number[];
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  let body: PrApproveBody;
  try {
    body = (await request.json()) as PrApproveBody;
  } catch {
    return NextResponse.json({ success: false, message: 'Payload JSON tidak valid' }, { status: 400 });
  }

  const action = body.action;
  if (!action || !['submit', 'approve', 'approve_partial', 'reject', 'cancel'].includes(action)) {
    return NextResponse.json({ success: false, message: 'Aksi PR tidak valid' }, { status: 400 });
  }

  const needsApprove = action === 'approve' || action === 'approve_partial' || action === 'reject';
  const allowed = needsApprove
    ? hasPembelianPerm(caller, 'pembelian_approve', 'pembelian_manage')
    : hasPembelianPerm(caller, 'pembelian_create', 'pembelian_approve', 'pembelian_manage');

  if (!allowed) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId, 'PR ID');
    const updated = await pembelianRepository.actOnPr(
      id,
      action,
      { catatan: body.catatan, approved_detail_ids: body.approved_detail_ids },
      caller
    );
    return NextResponse.json({
      success: true,
      data: updated,
      message: `Status PR ${updated.nomor_pr} diperbarui menjadi ${updated.status}`,
    });
  } catch (error) {
    console.error('[PembelianPRApprove] POST error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
