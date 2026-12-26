import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  PembelianRepository,
  getPgErrorStatus,
  hasPembelianPerm,
  parsePositiveInt,
} from '@/server/repositories/pembelian.repository';

const pembelianRepository = new PembelianRepository();

interface DpActionBody {
  action?: 'submit' | 'confirm' | 'cancel';
  catatan?: string | null;
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  let body: DpActionBody;
  try {
    body = (await request.json()) as DpActionBody;
  } catch {
    return NextResponse.json({ success: false, message: 'Payload JSON tidak valid' }, { status: 400 });
  }

  const action = body.action;
  if (!action || !['submit', 'confirm', 'cancel'].includes(action)) {
    return NextResponse.json({ success: false, message: 'Aksi DP tidak valid' }, { status: 400 });
  }

  const allowed = action === 'confirm'
    ? hasPembelianPerm(caller, 'pembelian_manage')
    : hasPembelianPerm(caller, 'pembelian_manage', 'pembelian_create');

  if (!allowed) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId, 'DP ID');
    const updated = await pembelianRepository.actOnDp(id, action, body.catatan || null, caller);
    return NextResponse.json({
      success: true,
      data: updated,
      message: `DP ${updated.nomor_dp} diperbarui menjadi ${updated.status}`,
    });
  } catch (error) {
    console.error('[PembelianDPConfirm] POST error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
