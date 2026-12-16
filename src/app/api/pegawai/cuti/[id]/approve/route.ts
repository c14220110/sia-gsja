import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { CutiRepository } from '@/server/repositories/cuti.repository';

const cutiRepository = new CutiRepository();

const APPROVER_ROLES = new Set([
  'HRD',
  'SUPER_ADMIN',
  'KETUA_SATELIT',
  'GEMBALA_SIDANG',
]);

function normalizeRoleName(roleName?: string): string {
  return (roleName || '').trim().toUpperCase().replace(/\s+/g, '_');
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  const normalizedRole = normalizeRoleName(caller.role_name);
  const canApprove =
    caller.is_super_admin ||
    caller.permissions.includes('pegawai_approval') ||
    APPROVER_ROLES.has(normalizedRole);

  if (!canApprove) {
    return NextResponse.json(
      { success: false, message: 'Forbidden: Anda tidak memiliki hak persetujuan permohonan cuti' },
      { status: 403 }
    );
  }

  const isSatelitScoped =
    !caller.is_super_admin &&
    !caller.permissions.includes('multi_satelit_view') &&
    normalizedRole.includes('SATELIT') &&
    Boolean(caller.satelit_id);

  try {
    const { id } = await params;
    const cutiId = parseInt(id, 10);
    if (!Number.isInteger(cutiId) || cutiId <= 0) {
      return NextResponse.json({ success: false, message: 'ID permohonan cuti tidak valid' }, { status: 400 });
    }

    const body = await request.json();
    let action: 'approve' | 'reject' | null = null;
    if (body.action === 'approve' || body.status === 'Disetujui') {
      action = 'approve';
    } else if (body.action === 'reject' || body.status === 'Ditolak') {
      action = 'reject';
    }

    if (!action) {
      return NextResponse.json(
        { success: false, message: 'Aksi harus approve atau reject' },
        { status: 400 }
      );
    }

    const callerPegawai = caller.is_super_admin
      ? null
      : await cutiRepository.findPegawaiByUser(caller.user_id, caller.jemaat_id);

    const result = await cutiRepository.decideCuti(cutiId, {
      action,
      user_id: caller.user_id,
      is_super_admin: caller.is_super_admin,
      caller_pegawai_id: callerPegawai?.id ?? null,
      catatan_approval: typeof body.catatan_approval === 'string' ? body.catatan_approval : null,
      scopeSatelitId: isSatelitScoped ? caller.satelit_id : null,
    });

    if (!result.ok) {
      return NextResponse.json(
        { success: false, message: result.message },
        { status: result.httpStatus }
      );
    }

    return NextResponse.json({
      success: true,
      data: result.data,
      message: result.message,
    });
  } catch (error) {
    console.error('[PegawaiCutiApproveRoute] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
