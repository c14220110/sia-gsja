import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { PresensiRepository } from '@/server/repositories/presensi.repository';
import { resolvePegawaiForCaller } from '@/server/utils/resolvePegawaiCaller';
import { findNearestSatelit, validateGpsIntegrity } from '@/lib/geofence';
import { compareFaceEmbeddings } from '@/lib/faceCompare';
import { evaluateCheckInStatus, getTodayWibDateString, isPastoralPegawai } from '@/lib/presensiTime';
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
      return NextResponse.json(
        { success: false, message: 'Wajah Anda belum terdaftar. Silakan daftar wajah terlebih dahulu.' },
        { status: 400 }
      );
    }

    const today = getTodayWibDateString();
    const existing = await presensiRepository.getPresensiByDate(pegawai.id, today);
    if (existing?.check_in_at) {
      return NextResponse.json({ success: false, message: 'Anda sudah melakukan Check-In hari ini.' }, { status: 409 });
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

    const satelits = await presensiRepository.listActiveSatelit();
    const lokasiMode = pegawai.presensi_lokasi_mode || 'ALL_SATELIT';
    let targetSatelits = satelits;
    if (lokasiMode === 'SELECTED_SATELIT') {
      const allowedIds = Array.isArray(pegawai.presensi_allowed_satelit_ids) && pegawai.presensi_allowed_satelit_ids.length > 0
        ? pegawai.presensi_allowed_satelit_ids
        : pegawai.satelit_id
          ? [pegawai.satelit_id]
          : [];
      targetSatelits = satelits.filter((s) => allowedIds.includes(s.id));
    }

    const geo = findNearestSatelit(lat, lng, targetSatelits);
    if (lokasiMode !== 'WFH' && (!geo.satelit || !geo.isWithinRadius)) {
      const targetName = geo.satelit ? geo.satelit.nama_satelit : 'Kantor Gereja';
      const distLabel = Number.isFinite(geo.distanceMeters) ? `${geo.distanceMeters} m` : 'tidak diketahui';
      return NextResponse.json(
        {
          success: false,
          message: `Check-In ditolak: Anda berada di luar radius ${targetName} (jarak ${distLabel}). Harap Check-In dari area kantor/satelit GSJA.`,
        },
        { status: 400 }
      );
    }

    const { similarity } = compareFaceEmbeddings(pegawai.face_descriptor, descriptor.map(Number));
    const minThreshold = Number(settings.face_match_threshold ?? 0.4);
    if (similarity < minThreshold) {
      return NextResponse.json(
        {
          success: false,
          message: `Verifikasi wajah gagal (${Math.round(similarity * 100)}% cocok, minimal ${Math.round(minThreshold * 100)}%). Pastikan pencahayaan cukup dan hadap langsung ke kamera.`,
        },
        { status: 400 }
      );
    }

    const photoUrl = await uploadBase64ImageToR2(photoBase64, 'selfies');
    const isPastoral = isPastoralPegawai(pegawai);
    const cutoffTime = isPastoral
      ? settings.late_cutoff_time_pastoral
      : settings.late_cutoff_time;
    const status = evaluateCheckInStatus(new Date(), cutoffTime);
    const resolvedSatelitId = geo.satelit?.id ?? pegawai.satelit_id ?? null;
    const resolvedSatelitName = lokasiMode === 'WFH' ? 'WFH / Bebas Lokasi' : (geo.satelit?.nama_satelit || 'Kantor Gereja');
    const resolvedDistance = Number.isFinite(geo.distanceMeters) ? geo.distanceMeters : 0;

    const record = await presensiRepository.recordCheckIn({
      pegawaiId: pegawai.id,
      tanggal: today,
      lat,
      lng,
      accuracy: Number(accuracy) || 15,
      distanceMeters: resolvedDistance,
      satelitId: resolvedSatelitId,
      photoUrl,
      faceScore: similarity,
      status,
    });

    return NextResponse.json({
      success: true,
      data: { ...record, check_in_satelit_nama: resolvedSatelitName },
      message: `Check-In berhasil di ${resolvedSatelitName} (${status === 'TEPAT_WAKTU' ? 'Tepat Waktu' : 'Terlambat'}).`,
    });
  } catch (error) {
    console.error('[PresensiCheckIn] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
