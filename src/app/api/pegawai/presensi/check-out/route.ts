import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { PresensiRepository } from '@/server/repositories/presensi.repository';
import { resolvePegawaiForCaller } from '@/server/utils/resolvePegawaiCaller';
import { compareFaceEmbeddings } from '@/lib/faceCompare';
import { validateGpsIntegrity } from '@/lib/geofence';
import { getTodayWibDateString } from '@/lib/presensiTime';
import { uploadBase64ImageToR2 } from '@/server/utils/r2Presensi';

const presensiRepository = new PresensiRepository();

export async function POST(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { lat, lng, accuracy = 15, descriptor, photoBase64, pegawaiId: overridePegawaiId } = body;

    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ success: false, message: 'Koordinat GPS tidak valid.' }, { status: 400 });
    }
    if (!Array.isArray(descriptor) || descriptor.length !== 1024) {
      return NextResponse.json({ success: false, message: 'Wajah tidak terdeteksi dengan jelas.' }, { status: 400 });
    }
    if (!photoBase64 || typeof photoBase64 !== 'string') {
      return NextResponse.json({ success: false, message: 'Selfie kamera langsung wajib diambil.' }, { status: 400 });
    }

    const pegawai = await resolvePegawaiForCaller(presensiRepository, caller, overridePegawaiId);
    if (!pegawai) {
      return NextResponse.json({ success: false, message: 'Data Pegawai tidak ditemukan.' }, { status: 404 });
    }

    if (!Array.isArray(pegawai.face_descriptor) || pegawai.face_descriptor.length !== 1024) {
      return NextResponse.json({ success: false, message: 'Wajah Anda belum terdaftar.' }, { status: 400 });
    }

    const today = getTodayWibDateString();
    const existing = await presensiRepository.getPresensiByDate(pegawai.id, today);
    if (!existing?.check_in_at) {
      return NextResponse.json({ success: false, message: 'Anda belum Check-In hari ini.' }, { status: 400 });
    }
    if (existing.check_out_at) {
      return NextResponse.json({ success: false, message: 'Anda sudah Check-Out hari ini.' }, { status: 409 });
    }

    const settings = await presensiRepository.getPresensiSettings();
    if (settings.anti_fake_gps_enabled) {
      const gpsCheck = validateGpsIntegrity(lat, lng, typeof accuracy === 'number' ? accuracy : null);
      if (!gpsCheck.isValid) {
        return NextResponse.json(
          { success: false, message: gpsCheck.reason || 'Validasi integritas GPS gagal.' },
          { status: 400 }
        );
      }
    }

    const { similarity } = compareFaceEmbeddings(pegawai.face_descriptor, descriptor.map(Number));
    const minThreshold = Number(settings.face_match_threshold ?? 0.4);
    if (similarity < minThreshold) {
      return NextResponse.json(
        {
          success: false,
          message: `Verifikasi wajah gagal (${Math.round(similarity * 100)}% cocok, minimal ${Math.round(minThreshold * 100)}%). Hadap langsung ke kamera.`,
        },
        { status: 400 }
      );
    }

    const photoUrl = await uploadBase64ImageToR2(photoBase64, 'selfies');
    const checkInMs = new Date(existing.check_in_at).getTime();
    const workedMinutes = Math.max(0, Math.round((Date.now() - checkInMs) / 60000));

    const updated = await presensiRepository.recordCheckOut({
      presensiId: existing.id,
      lat,
      lng,
      accuracy: Number(accuracy) || 15,
      photoUrl,
      faceScore: similarity,
      workedMinutes,
    });

    return NextResponse.json({
      success: true,
      data: updated,
      message: 'Check-Out berhasil dicatat.',
    });
  } catch (error) {
    console.error('[PresensiCheckOut] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
