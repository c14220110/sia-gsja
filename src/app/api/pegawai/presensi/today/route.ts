import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { PresensiRepository } from '@/server/repositories/presensi.repository';
import { resolvePegawaiForCaller } from '@/server/utils/resolvePegawaiCaller';
import { getTodayWibDateString, isPastoralPegawai } from '@/lib/presensiTime';

const presensiRepository = new PresensiRepository();

export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  try {
    const [pegawai, satelits, settings] = await Promise.all([
      resolvePegawaiForCaller(presensiRepository, caller),
      presensiRepository.listActiveSatelit(),
      presensiRepository.getPresensiSettings(),
    ]);

    const today = getTodayWibDateString();
    if (!pegawai) {
      return NextResponse.json({
        success: true,
        data: {
          pegawai: null,
          isFaceEnrolled: false,
          isPastoral: false,
          cutoffTime: settings.late_cutoff_time,
          today,
          presensi: null,
          visits: [],
          satelits,
        },
      });
    }

    const [presensi, visits] = await Promise.all([
      presensiRepository.getPresensiByDate(pegawai.id, today),
      presensiRepository.getKunjunganByDate(pegawai.id, today),
    ]);

    const isPastoral = isPastoralPegawai(pegawai);
    const cutoffTime = isPastoral
      ? settings.late_cutoff_time_pastoral
      : settings.late_cutoff_time;

    return NextResponse.json({
      success: true,
      data: {
        pegawai: {
          id: pegawai.id,
          id_pegawai: pegawai.id_pegawai,
          nama_lengkap: pegawai.nama_lengkap,
          satelit_id: pegawai.satelit_id,
          nama_satelit: pegawai.nama_satelit,
          nama_jabatan: pegawai.nama_jabatan,
          nama_departemen: pegawai.nama_departemen,
          face_photo_url: pegawai.face_photo_url,
          face_enrolled_at: pegawai.face_enrolled_at,
        },
        isFaceEnrolled: Array.isArray(pegawai.face_descriptor) && pegawai.face_descriptor.length === 1024,
        isPastoral,
        cutoffTime,
        today,
        presensi,
        visits,
        satelits,
      },
    });
  } catch (error) {
    console.error('[PresensiToday] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
