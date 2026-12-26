import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { PresensiRepository, type PresensiLokasiMode } from '@/server/repositories/presensi.repository';
import { getTodayWibDateString } from '@/lib/presensiTime';
import { deletePresensiR2Object, uploadBase64ImageToR2 } from '@/server/utils/r2Presensi';

const presensiRepository = new PresensiRepository();

export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  const canView =
    caller.is_super_admin ||
    caller.permissions.includes('presensi_monitoring_view') ||
    caller.permissions.includes('presensi_monitoring_manage');
  if (!canView) {
    return NextResponse.json(
      { success: false, message: 'Akses Ditolak: Anda tidak memiliki izin melihat monitoring presensi' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const tanggal = searchParams.get('date') || getTodayWibDateString();
    const roleId = searchParams.get('role_id') ? Number(searchParams.get('role_id')) : undefined;
    const satelitId = searchParams.get('satelit_id') ? Number(searchParams.get('satelit_id')) : undefined;
    const status = searchParams.get('status') || undefined;
    const search = searchParams.get('search')?.trim() || undefined;

    const [result, settings, employeesSetup] = await Promise.all([
      presensiRepository.getMonitoringByDate({
        tanggal,
        roleId,
        satelitId,
        status,
        search,
      }),
      presensiRepository.getPresensiSettings(),
      presensiRepository.listEmployeesForPresensiSetup(),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        date: tanggal,
        ...result,
        settings,
        employeesSetup,
      },
    });
  } catch (error) {
    console.error('[PresensiMonitoring] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  const canManage =
    caller.is_super_admin || caller.permissions.includes('presensi_monitoring_manage');
  if (!canManage) {
    return NextResponse.json(
      { success: false, message: 'Akses Ditolak: Anda tidak memiliki izin mengelola atau mengoreksi presensi' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const { action } = body;

    if (action === 'reset_face') {
      const pegawaiId = Number(body.pegawaiId);
      if (!pegawaiId) {
        return NextResponse.json({ success: false, message: 'pegawaiId wajib diisi' }, { status: 400 });
      }
      const { previousPhotoUrl } = await presensiRepository.resetFaceEnrollment(pegawaiId);
      if (previousPhotoUrl) {
        await deletePresensiR2Object(previousPhotoUrl);
      }
      return NextResponse.json({ success: true, message: 'Face ID & foto master pegawai berhasil dihapus permanen.' });
    }

    if (action === 'hr_overwrite_face') {
      const pegawaiId = Number(body.pegawaiId);
      const { descriptor, photoBase64 } = body;
      if (!pegawaiId || !Array.isArray(descriptor) || descriptor.length !== 1024 || !photoBase64) {
        return NextResponse.json(
          { success: false, message: 'pegawaiId, foto, dan data wajah (1024 dimensi) wajib valid.' },
          { status: 400 }
        );
      }
      const newPhotoUrl = await uploadBase64ImageToR2(photoBase64, 'enroll');
      const { previousPhotoUrl } = await presensiRepository.saveFaceEnrollment(
        pegawaiId,
        descriptor.map(Number),
        newPhotoUrl
      );
      if (previousPhotoUrl && previousPhotoUrl !== newPhotoUrl) {
        await deletePresensiR2Object(previousPhotoUrl);
      }
      return NextResponse.json({
        success: true,
        data: { face_photo_url: newPhotoUrl },
        message: 'Master foto wajah berhasil ditimpa & foto lama dihapus permanen dari R2.',
      });
    }

    if (action === 'update_employee_location') {
      const pegawaiId = Number(body.pegawaiId);
      const rawMode = String(body.mode || 'ALL_SATELIT');
      const validModes: PresensiLokasiMode[] = ['ALL_SATELIT', 'SELECTED_SATELIT', 'WFH'];
      if (!pegawaiId || !validModes.includes(rawMode as PresensiLokasiMode)) {
        return NextResponse.json({ success: false, message: 'Parameter kebijakan lokasi tidak valid.' }, { status: 400 });
      }
      const allowedSatelitIds = Array.isArray(body.allowedSatelitIds)
        ? body.allowedSatelitIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
        : [];
      await presensiRepository.updateEmployeeLocationPolicy(
        pegawaiId,
        rawMode as PresensiLokasiMode,
        allowedSatelitIds
      );
      return NextResponse.json({
        success: true,
        message: 'Kebijakan lokasi absen pegawai berhasil diperbarui.',
      });
    }

    if (action === 'update_presensi_settings') {
      const rawThreshold = Number(body.faceMatchThreshold);
      const faceMatchThreshold = Math.max(0.3, Math.min(0.75, Number.isFinite(rawThreshold) ? rawThreshold : 0.4));
      const antiFakeGpsEnabled = Boolean(body.antiFakeGpsEnabled ?? true);
      const rawCutoff = String(body.lateCutoffTime || '08:15').trim();
      const lateCutoffTime = /^\d{2}:\d{2}$/.test(rawCutoff) ? rawCutoff : '08:15';
      const rawCutoffPastoral = String(body.lateCutoffTimePastoral || '09:00').trim();
      const lateCutoffTimePastoral = /^\d{2}:\d{2}$/.test(rawCutoffPastoral) ? rawCutoffPastoral : '09:00';

      const saved = await presensiRepository.updatePresensiSettings({
        faceMatchThreshold: Math.round(faceMatchThreshold * 100) / 100,
        antiFakeGpsEnabled,
        lateCutoffTime,
        lateCutoffTimePastoral,
        actorUserId: caller.user_id,
      });
      return NextResponse.json({
        success: true,
        data: saved,
        message: `Pengaturan biometrik (minimal ${Math.round(saved.face_match_threshold * 100)}%, staf ${saved.late_cutoff_time} / pastoral ${saved.late_cutoff_time_pastoral}) berhasil disimpan.`,
      });
    }

    if (action === 'update_satelit_gps') {
      const satelitId = Number(body.satelitId);
      const latitude = Number(body.latitude);
      const longitude = Number(body.longitude);
      const radiusMeter = Math.max(10, Math.min(5000, Number(body.radiusMeter) || 100));
      const gpsLocation = body.gpsLocation ? String(body.gpsLocation) : undefined;

      if (!satelitId || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return NextResponse.json(
          { success: false, message: 'Satelit, latitude, dan longitude harus valid.' },
          { status: 400 }
        );
      }

      const updated = await presensiRepository.updateSatelitGeofence(
        satelitId,
        latitude,
        longitude,
        radiusMeter,
        gpsLocation
      );
      return NextResponse.json({
        success: true,
        data: updated,
        message: 'Lokasi GPS & radius satelit berhasil diperbarui.',
      });
    }

    if (action === 'admin_save_presensi') {
      const pegawaiId = Number(body.pegawaiId);
      const tanggal = String(body.tanggal || '').trim();
      if (!pegawaiId || !tanggal) {
        return NextResponse.json({ success: false, message: 'pegawaiId dan tanggal wajib diisi' }, { status: 400 });
      }
      const toWibTimestamptz = (timeStr?: string | null) => {
        if (!timeStr || !timeStr.trim()) return null;
        const clean = timeStr.trim();
        // Accept HH:MM or full ISO
        if (/^\d{2}:\d{2}$/.test(clean)) {
          return `${tanggal}T${clean}:00+07:00`;
        }
        return clean;
      };
      const checkInAt = toWibTimestamptz(body.checkInTime);
      const checkOutAt = toWibTimestamptz(body.checkOutTime);
      const checkInStatus = body.checkInStatus === 'TERLAMBAT' ? 'TERLAMBAT' : 'TEPAT_WAKTU';
      const overviewNote = body.overviewNote ? String(body.overviewNote) : null;
      const reason = body.reason ? String(body.reason) : undefined;
      const actorName = await presensiRepository.getActorDisplayName(caller.user_id);

      const saved = await presensiRepository.adminUpsertPresensi({
        pegawaiId,
        tanggal,
        checkInAt,
        checkOutAt,
        checkInStatus,
        overviewNote,
        actorUserId: caller.user_id,
        actorName,
        reason,
      });

      return NextResponse.json({
        success: true,
        data: saved,
        message: 'Data presensi berhasil diperbarui dan dicatat di Chatter.',
      });
    }

    if (action === 'admin_delete_presensi') {
      const pegawaiId = Number(body.pegawaiId);
      const tanggal = String(body.tanggal || '').trim();
      if (!pegawaiId || !tanggal) {
        return NextResponse.json({ success: false, message: 'pegawaiId dan tanggal wajib diisi' }, { status: 400 });
      }
      const actorName = await presensiRepository.getActorDisplayName(caller.user_id);
      const result = await presensiRepository.adminHardDeletePresensi({
        pegawaiId,
        tanggal,
        actorUserId: caller.user_id,
        actorName,
        reason: body.reason ? String(body.reason) : undefined,
      });
      if (!result.deleted) {
        return NextResponse.json({ success: false, message: 'Data presensi tidak ditemukan untuk dihapus.' }, { status: 404 });
      }
      if (result.checkInPhotoUrl) await deletePresensiR2Object(result.checkInPhotoUrl);
      if (result.checkOutPhotoUrl) await deletePresensiR2Object(result.checkOutPhotoUrl);
      return NextResponse.json({
        success: true,
        message: 'Data presensi & foto terkait berhasil dihapus permanen. Pegawai kini dapat Check-In ulang.',
      });
    }

    if (action === 'add_chatter_note') {
      const pegawaiId = Number(body.pegawaiId);
      const tanggal = String(body.tanggal || '').trim();
      const message = String(body.message || '').trim();
      const presensiId = body.presensiId ? Number(body.presensiId) : null;
      if (!pegawaiId || !tanggal || !message) {
        return NextResponse.json({ success: false, message: 'Catatan chatter tidak boleh kosong.' }, { status: 400 });
      }
      const actorName = await presensiRepository.getActorDisplayName(caller.user_id);
      const note = await presensiRepository.addChatterNote({
        pegawaiId,
        tanggal,
        presensiId,
        actorUserId: caller.user_id,
        actorName,
        message,
      });
      return NextResponse.json({
        success: true,
        data: note,
        message: 'Log note berhasil ditambahkan ke Chatter.',
      });
    }

    return NextResponse.json({ success: false, message: 'Action tidak dikenal' }, { status: 400 });
  } catch (error) {
    console.error('[PresensiMonitoring] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
