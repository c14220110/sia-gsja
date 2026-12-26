import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  PembelianRepository,
  getPgErrorStatus,
  hasPembelianPerm,
  resolveSatelitScope,
} from '@/server/repositories/pembelian.repository';
import type { ReturUpsertInput } from '@/components/pembelian/pembelianTypes';

const VIEW_PERMS = ['pembelian_view', 'pembelian_create', 'pembelian_approve', 'pembelian_receive', 'pembelian_manage'];
const pembelianRepository = new PembelianRepository();

export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPembelianPerm(caller, ...VIEW_PERMS)) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const reqSat = Number(searchParams.get('satelit_id') || 0) || undefined;
    const vendorId = Number(searchParams.get('vendor_id') || 0) || undefined;
    const grnId = Number(searchParams.get('grn_id') || 0) || undefined;
    const limit = Number(searchParams.get('limit') || 20);
    const offset = Number(searchParams.get('offset') || 0);

    const { data, total, summary } = await pembelianRepository.listRetur({
      search: searchParams.get('search') || undefined,
      status: searchParams.get('status') || undefined,
      resolusi: searchParams.get('resolusi') || undefined,
      satelit_id: resolveSatelitScope(caller, reqSat),
      vendor_id: vendorId,
      grn_id: grnId,
      start_date: searchParams.get('start_date') || undefined,
      end_date: searchParams.get('end_date') || undefined,
      limit,
      offset,
    });
    return NextResponse.json({ success: true, data, meta: { total, limit, offset, summary } });
  } catch (error) {
    console.error('[PembelianRetur] GET error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}

export async function POST(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPembelianPerm(caller, 'pembelian_receive', 'pembelian_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as ReturUpsertInput;
    const created = await pembelianRepository.createRetur(body, caller);
    return NextResponse.json(
      { success: true, data: created, message: `Retur ${created.nomor_retur} berhasil dibuat` },
      { status: 201 }
    );
  } catch (error) {
    console.error('[PembelianRetur] POST error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
