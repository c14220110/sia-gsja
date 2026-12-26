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
import type { FakturUpsertInput } from '@/components/pembelian/pembelianTypes';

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
    const id = parsePositiveInt(rawId, 'Faktur ID');
    const data = await pembelianRepository.getFakturById(id);
    if (!data) {
      return NextResponse.json({ success: false, message: 'Faktur pembelian tidak ditemukan' }, { status: 404 });
    }
    enforceRecordSatelitAccess(caller, data.satelit_id);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('[PembelianFakturDetail] GET error:', error);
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
    const id = parsePositiveInt(rawId, 'Faktur ID');
    const body = (await request.json()) as FakturUpsertInput;
    const satelitId = canMultiSatelit(caller) ? Number(body.satelit_id || caller.satelit_id) : caller.satelit_id;
    const updated = await pembelianRepository.updateFaktur(id, { ...body, satelit_id: satelitId }, caller);
    return NextResponse.json({
      success: true,
      data: updated,
      message: `Faktur ${updated.nomor_faktur} berhasil diperbarui`,
    });
  } catch (error) {
    console.error('[PembelianFakturDetail] PUT error:', error);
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
    const id = parsePositiveInt(rawId, 'Faktur ID');
    await pembelianRepository.deleteFaktur(id, caller);
    return NextResponse.json({ success: true, data: { id }, message: 'Draft Faktur berhasil dihapus' });
  } catch (error) {
    console.error('[PembelianFakturDetail] DELETE error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
