import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  PembelianRepository,
  canMultiSatelit,
  enforceRecordSatelitAccess,
  getPgErrorStatus,
  hasPembelianPerm,
  parsePositiveInt,
} from '@/server/repositories/pembelian.repository';
import type { PembayaranUpsertInput } from '@/components/pembelian/pembelianTypes';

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
    const id = parsePositiveInt(rawId, 'Pembayaran ID');
    const data = await pembelianRepository.getPembayaranById(id);
    if (!data) {
      return NextResponse.json({ success: false, message: 'Pembayaran tidak ditemukan' }, { status: 404 });
    }
    enforceRecordSatelitAccess(caller, data.satelit_id);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('[PembelianPembayaranDetail] GET error:', error);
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
    const id = parsePositiveInt(rawId, 'Pembayaran ID');
    const body = (await request.json()) as PembayaranUpsertInput;
    const satelitId = canMultiSatelit(caller) ? Number(body.satelit_id || caller.satelit_id) : caller.satelit_id;
    const updated = await pembelianRepository.updatePembayaran(id, { ...body, satelit_id: satelitId }, caller);
    return NextResponse.json({
      success: true,
      data: updated,
      message: `Pembayaran ${updated.nomor_pembayaran} berhasil diperbarui`,
    });
  } catch (error) {
    console.error('[PembelianPembayaranDetail] PUT error:', error);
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
    const id = parsePositiveInt(rawId, 'Pembayaran ID');
    await pembelianRepository.deletePembayaran(id, caller);
    return NextResponse.json({ success: true, data: { id }, message: 'Draft Pembayaran berhasil dihapus' });
  } catch (error) {
    console.error('[PembelianPembayaranDetail] DELETE error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
