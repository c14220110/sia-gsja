import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import {
  LaporanKeuanganRepository,
  LaporanTab,
  LabaRugiMode,
  LaporanFilterParams,
} from '@/server/repositories/laporanKeuangan.repository';

export const dynamic = 'force-dynamic';

const laporanKeuanganRepository = new LaporanKeuanganRepository();

const VALID_TABS: LaporanTab[] = [
  'perubahan_ekuitas',
  'neraca',
  'proyeksi_kas',
  'arus_kas',
  'laba_rugi',
  'realisasi_anggaran',
];

const VALID_LR_MODES: LabaRugiMode[] = ['standar', 'multi_periode', 'multi_year'];

function isValidDateStr(val: string | null): val is string {
  if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === val;
}

export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  const allowedPermissions = ['buku_besar_view', 'buku_besar_manage', 'anggaran_view'];
  const hasPermission =
    caller.is_super_admin || allowedPermissions.some((perm) => caller.permissions.includes(perm));

  if (!hasPermission) {
    return NextResponse.json(
      {
        success: false,
        message: 'Forbidden: Membutuhkan izin buku_besar_view, buku_besar_manage, atau anggaran_view',
      },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const tabParam = (searchParams.get('tab') || 'laba_rugi') as LaporanTab;
    if (!VALID_TABS.includes(tabParam)) {
      return NextResponse.json(
        { success: false, message: `Parameter tab tidak valid: ${tabParam}` },
        { status: 400 }
      );
    }

    const currentYear = new Date().getFullYear();
    const tahunRaw = searchParams.get('tahun');
    const parsedTahun = tahunRaw ? parseInt(tahunRaw, 10) : currentYear;
    if (Number.isNaN(parsedTahun) || parsedTahun < 2000 || parsedTahun > 2100) {
      return NextResponse.json(
        { success: false, message: 'Parameter tahun tidak valid' },
        { status: 400 }
      );
    }

    const startParam = searchParams.get('start_date');
    const endParam = searchParams.get('end_date');
    if (startParam && !isValidDateStr(startParam)) {
      return NextResponse.json(
        { success: false, message: 'Parameter start_date tidak valid (gunakan YYYY-MM-DD)' },
        { status: 400 }
      );
    }
    if (endParam && !isValidDateStr(endParam)) {
      return NextResponse.json(
        { success: false, message: 'Parameter end_date tidak valid (gunakan YYYY-MM-DD)' },
        { status: 400 }
      );
    }
    const startDate = startParam && isValidDateStr(startParam) ? startParam : `${parsedTahun}-01-01`;
    const endDate = endParam && isValidDateStr(endParam) ? endParam : `${parsedTahun}-12-31`;

    if (startDate > endDate) {
      return NextResponse.json(
        { success: false, message: 'Tanggal mulai tidak boleh lebih besar dari tanggal akhir' },
        { status: 400 }
      );
    }

    const satelitRaw = searchParams.get('satelit_id');
    let satelitId: number | null = null;
    if (satelitRaw && satelitRaw.trim() !== '') {
      const parsedSat = parseInt(satelitRaw, 10);
      if (Number.isNaN(parsedSat) || parsedSat <= 0) {
        return NextResponse.json(
          { success: false, message: 'Parameter satelit_id tidak valid' },
          { status: 400 }
        );
      }
      satelitId = parsedSat;
    }

    const modeRaw = (searchParams.get('mode') || 'standar') as LabaRugiMode;
    const labaRugiMode: LabaRugiMode = VALID_LR_MODES.includes(modeRaw) ? modeRaw : 'standar';

    const filters: LaporanFilterParams = {
      satelit_id: satelitId,
      start_date: startDate,
      end_date: endDate,
      tahun: parsedTahun,
      laba_rugi_mode: labaRugiMode,
    };

    let data: unknown;
    switch (tabParam) {
      case 'perubahan_ekuitas':
        data = await laporanKeuanganRepository.getPerubahanEkuitas(filters);
        break;
      case 'neraca':
        data = await laporanKeuanganRepository.getNeraca(filters);
        break;
      case 'proyeksi_kas':
        data = await laporanKeuanganRepository.getProyeksiKas(filters);
        break;
      case 'arus_kas':
        data = await laporanKeuanganRepository.getArusKas(filters);
        break;
      case 'laba_rugi':
        data = await laporanKeuanganRepository.getLabaRugi(filters);
        break;
      case 'realisasi_anggaran':
        data = await laporanKeuanganRepository.getRealisasiAnggaran(filters);
        break;
    }

    return NextResponse.json({
      success: true,
      data,
      message: 'Laporan keuangan berhasil dimuat',
    });
  } catch (error) {
    console.error('[LaporanKeuangan] GET error:', error);
    return NextResponse.json(
      { success: false, message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
