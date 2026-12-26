import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { PresensiRepository } from '@/server/repositories/presensi.repository';
import { resolvePegawaiForCaller } from '@/server/utils/resolvePegawaiCaller';
import { getTodayWibDateString } from '@/lib/presensiTime';
import { uploadBase64ImageToR2, uploadFileToR2 } from '@/server/utils/r2Presensi';

const presensiRepository = new PresensiRepository();

export async function POST(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  try {
    const contentType = request.headers.get('content-type') || '';
    let kategori = 'Pelayanan Pastoral';
    let satelitTujuanId: number | null = null;
    let lokasiBebas: string | null = null;
    let lat = Number.NaN;
    let lng = Number.NaN;
    let accuracy = 15;
    let notes = '';
    let overridePegawaiId: number | null = null;
    let photoFile: File | null = null;
    let photoBase64: string | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      kategori = String(formData.get('kategori') || 'Pelayanan Pastoral').trim();
      const rawSatelitId = formData.get('satelitTujuanId');
      satelitTujuanId = rawSatelitId ? Number(rawSatelitId) : null;
      const rawLokasiBebas = formData.get('lokasiBebas');
      lokasiBebas = rawLokasiBebas ? String(rawLokasiBebas).trim() : null;
      lat = Number(formData.get('lat'));
      lng = Number(formData.get('lng'));
      const rawAccuracy = formData.get('accuracy');
      accuracy = rawAccuracy != null && rawAccuracy !== '' ? Number(rawAccuracy) : 15;
      notes = String(formData.get('notes') || '').trim();
      const rawPegawaiId = formData.get('pegawaiId');
      overridePegawaiId = rawPegawaiId ? Number(rawPegawaiId) : null;
      const maybePhoto = formData.get('photo');
      if (maybePhoto instanceof File && maybePhoto.size > 0) {
        photoFile = maybePhoto;
      }
    } else {
      const body = await request.json();
      kategori = String(body.kategori || 'Pelayanan Pastoral').trim();
      satelitTujuanId = body.satelitTujuanId ? Number(body.satelitTujuanId) : null;
      lokasiBebas = body.lokasiBebas ? String(body.lokasiBebas).trim() : null;
      lat = typeof body.lat === 'number' ? body.lat : Number(body.lat);
      lng = typeof body.lng === 'number' ? body.lng : Number(body.lng);
      accuracy = body.accuracy != null ? Number(body.accuracy) : 15;
      notes = body.notes ? String(body.notes).trim() : '';
      overridePegawaiId = body.pegawaiId ? Number(body.pegawaiId) : null;
      if (typeof body.photoBase64 === 'string' && body.photoBase64.trim()) {
        photoBase64 = body.photoBase64.trim();
      }
    }

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ success: false, message: 'Koordinat GPS wajib aktif.' }, { status: 400 });
    }
    if (!notes) {
      return NextResponse.json({ success: false, message: 'Catatan aktivitas kunjungan wajib diisi.' }, { status: 400 });
    }
    if (!satelitTujuanId && !lokasiBebas) {
      return NextResponse.json({ success: false, message: 'Pilih satelit tujuan atau isi lokasi kunjungan.' }, { status: 400 });
    }

    const pegawai = await resolvePegawaiForCaller(presensiRepository, caller, overridePegawaiId);
    if (!pegawai) {
      return NextResponse.json({ success: false, message: 'Data Pegawai tidak ditemukan.' }, { status: 404 });
    }

    const today = getTodayWibDateString();
    const existingPresensi = await presensiRepository.getPresensiByDate(pegawai.id, today);

    let selfieUrl: string | null = null;
    try {
      if (photoFile) {
        selfieUrl = await uploadFileToR2(photoFile, 'visits');
      } else if (photoBase64) {
        selfieUrl = await uploadBase64ImageToR2(photoBase64, 'visits');
      }
    } catch (uploadErr) {
      const msg = uploadErr instanceof Error ? uploadErr.message : 'Gagal mengunggah foto kunjungan.';
      return NextResponse.json({ success: false, message: msg }, { status: 400 });
    }

    const created = await presensiRepository.addKunjungan({
      presensiId: existingPresensi?.id ?? null,
      pegawaiId: pegawai.id,
      tanggal: today,
      kategori,
      satelitTujuanId,
      lokasiBebas,
      lat,
      lng,
      gpsAccuracy: Number.isFinite(accuracy) ? accuracy : 15,
      selfieUrl,
      notes,
    });

    return NextResponse.json({
      success: true,
      data: created,
      message: 'Kunjungan pastoral berhasil dicatat.',
    });
  } catch (error) {
    console.error('[PresensiVisit] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
