import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  CutiRepository,
  JENIS_CUTI_OPTIONS,
  type JenisCuti,
} from '@/server/repositories/cuti.repository';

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

function parseIsoDateOnly(value: unknown): { iso: string; utcMs: number } | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const dt = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== trimmed) {
    return null;
  }
  return { iso: trimmed, utcMs: dt.getTime() };
}

export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  const normalizedRole = normalizeRoleName(caller.role_name);
  const hasHrdReadAccess =
    caller.is_super_admin ||
    caller.permissions.includes('pegawai_view') ||
    caller.permissions.includes('pegawai_create') ||
    caller.permissions.includes('pegawai_approval') ||
    APPROVER_ROLES.has(normalizedRole);

  const isSatelitScoped =
    !caller.is_super_admin &&
    !caller.permissions.includes('multi_satelit_view') &&
    normalizedRole.includes('SATELIT') &&
    Boolean(caller.satelit_id);

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || undefined;
    const statusParam = searchParams.get('status')?.trim() || undefined;
    const rawPegawaiId = searchParams.get('pegawai_id');
    const rawSatelitId = searchParams.get('satelit_id');

    const limitRaw = parseInt(searchParams.get('limit') || '12', 10);
    const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 12;
    const offsetRaw = parseInt(searchParams.get('offset') || '0', 10);
    const offset = Number.isInteger(offsetRaw) && offsetRaw >= 0 ? offsetRaw : 0;

    const callerPegawai = await cutiRepository.findPegawaiByUser(
      caller.user_id,
      caller.jemaat_id
    );

    if (!hasHrdReadAccess && !callerPegawai) {
      return NextResponse.json(
        { success: false, message: 'Forbidden: Anda tidak memiliki akses ke permohonan cuti' },
        { status: 403 }
      );
    }

    const parsedPegawaiId = rawPegawaiId ? parseInt(rawPegawaiId, 10) : undefined;
    const parsedSatelitId = rawSatelitId ? parseInt(rawSatelitId, 10) : undefined;

    const effectivePegawaiId = !hasHrdReadAccess
      ? callerPegawai!.id
      : Number.isInteger(parsedPegawaiId) && parsedPegawaiId! > 0
        ? parsedPegawaiId
        : undefined;

    const effectiveSatelitId = isSatelitScoped
      ? caller.satelit_id
      : Number.isInteger(parsedSatelitId) && parsedSatelitId! > 0
        ? parsedSatelitId
        : undefined;

    const validStatuses = new Set(['Menunggu', 'Disetujui', 'Ditolak']);
    const effectiveStatus = statusParam && validStatuses.has(statusParam) ? statusParam : undefined;

    const { data, total, pendingCount } = await cutiRepository.getCutiList({
      search,
      pegawai_id: effectivePegawaiId,
      satelit_id: effectiveSatelitId,
      status: effectiveStatus,
      limit,
      offset,
    });

    return NextResponse.json({
      success: true,
      data,
      meta: {
        total,
        limit,
        offset,
        pendingCount,
        caller_pegawai: callerPegawai,
      },
    });
  } catch (error) {
    console.error('[PegawaiCutiRoute] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  const normalizedRole = normalizeRoleName(caller.role_name);
  const canSubmitForAny =
    caller.is_super_admin ||
    caller.permissions.includes('pegawai_create') ||
    caller.permissions.includes('pegawai_approval') ||
    APPROVER_ROLES.has(normalizedRole);

  const isSatelitScoped =
    !caller.is_super_admin &&
    !caller.permissions.includes('multi_satelit_view') &&
    normalizedRole.includes('SATELIT') &&
    Boolean(caller.satelit_id);

  try {
    const body = await request.json();

    const callerPegawai = await cutiRepository.findPegawaiByUser(
      caller.user_id,
      caller.jemaat_id
    );

    const parsedPegawaiId = body.pegawai_id ? parseInt(String(body.pegawai_id), 10) : NaN;
    const targetPegawaiId = Number.isInteger(parsedPegawaiId) && parsedPegawaiId > 0
      ? parsedPegawaiId
      : callerPegawai?.id;

    if (!targetPegawaiId) {
      return NextResponse.json(
        { success: false, message: 'Pegawai wajib dipilih' },
        { status: 400 }
      );
    }

    if (!canSubmitForAny && callerPegawai?.id !== targetPegawaiId) {
      return NextResponse.json(
        { success: false, message: 'Forbidden: Anda hanya dapat mengajukan cuti untuk akun pegawai Anda sendiri' },
        { status: 403 }
      );
    }

    const targetPegawai = await cutiRepository.findPegawaiById(targetPegawaiId);
    if (!targetPegawai) {
      return NextResponse.json(
        { success: false, message: 'Data pegawai tidak ditemukan' },
        { status: 404 }
      );
    }

    if (targetPegawai.status_pegawai?.toUpperCase() !== 'AKTIF') {
      return NextResponse.json(
        { success: false, message: 'Permohonan cuti hanya dapat diajukan untuk pegawai aktif' },
        { status: 400 }
      );
    }

    if (isSatelitScoped && targetPegawai.satelit_id !== caller.satelit_id) {
      return NextResponse.json(
        { success: false, message: 'Forbidden: Pegawai bukan milik satelit Anda' },
        { status: 403 }
      );
    }

    const jenisCuti = typeof body.jenis_cuti === 'string' ? body.jenis_cuti.trim() : '';
    if (!JENIS_CUTI_OPTIONS.includes(jenisCuti as JenisCuti)) {
      return NextResponse.json(
        {
          success: false,
          message: `Jenis cuti tidak valid. Pilihan: ${JENIS_CUTI_OPTIONS.join(', ')}`,
        },
        { status: 400 }
      );
    }

    const startParsed = parseIsoDateOnly(body.tanggal_mulai);
    const endParsed = parseIsoDateOnly(body.tanggal_selesai);
    if (!startParsed || !endParsed) {
      return NextResponse.json(
        { success: false, message: 'Tanggal mulai dan tanggal selesai wajib berformat YYYY-MM-DD yang valid' },
        { status: 400 }
      );
    }

    if (endParsed.utcMs < startParsed.utcMs) {
      return NextResponse.json(
        { success: false, message: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai' },
        { status: 400 }
      );
    }

    const jumlahHari = Math.floor((endParsed.utcMs - startParsed.utcMs) / 86400000) + 1;

    const alasan = typeof body.alasan === 'string' ? body.alasan.trim() : '';
    if (!alasan) {
      return NextResponse.json(
        { success: false, message: 'Alasan permohonan cuti wajib diisi' },
        { status: 400 }
      );
    }

    const lampiranUrl =
      typeof body.lampiran_url === 'string' && body.lampiran_url.trim()
        ? body.lampiran_url.trim()
        : null;

    const result = await cutiRepository.createCuti({
      pegawai_id: targetPegawaiId,
      jenis_cuti: jenisCuti as JenisCuti,
      tanggal_mulai: startParsed.iso,
      tanggal_selesai: endParsed.iso,
      jumlah_hari: jumlahHari,
      alasan,
      lampiran_url: lampiranUrl,
      diajukan_oleh: caller.user_id,
    });

    if (!result.ok) {
      return NextResponse.json(
        { success: false, message: result.message },
        { status: result.httpStatus }
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: result.data,
        message: result.message,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[PegawaiCutiRoute] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
