import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  PembelianRepository,
  enforceRecordSatelitAccess,
  getPgErrorStatus,
  hasPembelianPerm,
  parsePositiveInt,
} from '@/server/repositories/pembelian.repository';
import type { PrUpsertInput } from '@/components/pembelian/pembelianTypes';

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
    const id = parsePositiveInt(rawId, 'PR ID');
    const data = await pembelianRepository.getPrById(id);
    if (!data) {
      return NextResponse.json({ success: false, message: 'Purchase Request tidak ditemukan' }, { status: 404 });
    }
    enforceRecordSatelitAccess(caller, data.satelit_id);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('[PembelianPRDetail] GET error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPembelianPerm(caller, 'pembelian_create', 'pembelian_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId, 'PR ID');
    const body = (await request.json()) as PrUpsertInput;
    const updated = await pembelianRepository.updatePr(id, body, caller);
    return NextResponse.json({ success: true, data: updated, message: `PR ${updated.nomor_pr} berhasil diperbarui` });
  } catch (error) {
    console.error('[PembelianPRDetail] PUT error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPembelianPerm(caller, 'pembelian_create', 'pembelian_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId, 'PR ID');
    await pembelianRepository.deletePr(id, caller);
    return NextResponse.json({ success: true, data: { id }, message: 'Draft PR berhasil dihapus' });
  } catch (error) {
    console.error('[PembelianPRDetail] DELETE error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
