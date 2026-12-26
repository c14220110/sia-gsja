import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  PembelianRepository,
  getPgErrorStatus,
  hasPembelianPerm,
  resolveSatelitScope,
} from '@/server/repositories/pembelian.repository';

const VIEW_PERMS = [
  'pembelian_view',
  'pembelian_create',
  'pembelian_approve',
  'pembelian_receive',
  'pembelian_manage',
  'buku_besar_view',
  'buku_besar_manage',
];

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
    const type = searchParams.get('type')?.trim() || '';
    if (!type) {
      return NextResponse.json({ success: false, message: 'Parameter type wajib diisi' }, { status: 400 });
    }
    const reqSat = Number(searchParams.get('satelit_id') || 0) || undefined;
    const satelitId = resolveSatelitScope(caller, reqSat);
    const vendorId = Number(searchParams.get('vendor_id') || 0) || undefined;
    const poId = Number(searchParams.get('po_id') || 0) || undefined;
    const grnId = Number(searchParams.get('grn_id') || 0) || undefined;

    const data = await pembelianRepository.getOptions({
      type,
      satelit_id: satelitId,
      vendor_id: vendorId,
      po_id: poId,
      grn_id: grnId,
    });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('[PembelianOptions] GET error:', error);
    const { status, message } = getPgErrorStatus(error);
    return NextResponse.json({ success: false, message }, { status });
  }
}
