import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  PembelianRepository,
  enforceRecordSatelitAccess,
  getPgErrorStatus,
  hasPembelianPerm,
  parsePositiveInt,
} from '@/server/repositories/pembelian.repository';
import type { DpUpsertInput } from '@/components/pembelian/pembelianTypes';

const VIEW_PERMS = ['pembelian_view', 'pembelian_create', 'pembelian_approve', 'pembelian_receive', 'pembelian_manage'];
const pembelianRepository = new PembelianRepository();

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPembelianPerm(caller, ...VIEW_PERMS)) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId, 'DP ID');
    const data = await pembelianRepository.getDpById(id);
    if (!data) {
      return NextResponse.json({ success: false, message: 'Dokumen DP tidak ditemukan' }, { status: 404 });
    }
    enforceRecordSatelitAccess(caller, data.satelit_id);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('[PembelianDPDetail] GET error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPembelianPerm(caller, 'pembelian_manage', 'pembelian_create')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId, 'DP ID');
    const body = (await request.json()) as DpUpsertInput;
    const updated = await pembelianRepository.updateDp(id, body, caller);
    return NextResponse.json({ success: true, data: updated, message: `DP ${updated.nomor_dp} berhasil diperbarui` });
  } catch (error) {
    console.error('[PembelianDPDetail] PUT error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPembelianPerm(caller, 'pembelian_manage', 'pembelian_create')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId, 'DP ID');
    await pembelianRepository.deleteDp(id, caller);
    return NextResponse.json({ success: true, data: { id }, message: 'Draft DP berhasil dihapus' });
  } catch (error) {
    console.error('[PembelianDPDetail] DELETE error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
