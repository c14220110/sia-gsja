'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';
import { HrFaceOverwriteModal } from '@/components/presensi/hr/HrFaceOverwriteModal';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Search,
  MapPin,
  Paperclip,
  RotateCcw,
  Settings2,
  X,
  Users,
  CheckCircle2,
  Clock,
  UserX,
  Eye,
  Smartphone,
  Save,
  Trash2,
  MessageSquare,
  Send,
  Camera,
  Sliders,
  ShieldCheck,
  Edit3,
  Building2,
  Compass,
  Navigation,
  AlertTriangle,
} from 'lucide-react';
import { formatWorkedMinutes } from '@/lib/presensiTime';
import { presensiMediaToProxy } from '@/lib/presensiMedia';

const SatelitGeofenceMap = dynamic(
  () => import('@/components/presensi/hr/SatelitGeofenceMap').then((m) => m.SatelitGeofenceMap),
  { ssr: false, loading: () => <div className="h-[360px] rounded-2xl bg-slate-900 flex items-center justify-center text-xs font-bold text-slate-300">Memuat Peta Satelit...</div> }
);

const SatelitLocationPickerMap = dynamic(
  () => import('@/components/presensi/hr/SatelitLocationPickerMap').then((m) => m.SatelitLocationPickerMap),
  { ssr: false, loading: () => <div className="h-[260px] rounded-2xl bg-slate-900 flex items-center justify-center text-xs font-bold text-slate-300">Memuat Peta Picker...</div> }
);

function getTodayWib(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function shiftDate(dateStr: string, deltaDays: number): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function formatWibDateTime(iso?: string | null): string {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

function formatWibTime(iso?: string | null): string {
  if (!iso) return '--:--';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

export default function PresensiMonitoringPage() {
  const todayStr = useMemo(() => getTodayWib(), []);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [roleId, setRoleId] = useState('');
  const [satelitId, setSatelitId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  const [activeTab, setActiveTab] = useState<'live' | 'branches' | 'employees' | 'settings'>('live');
  const [rows, setRows] = useState<any[]>([]);
  const [roles, setRoles] = useState<{ id: number; nama_role: string }[]>([]);
  const [satelits, setSatelits] = useState<any[]>([]);
  const [employeesSetup, setEmployeesSetup] = useState<any[]>([]);
  const [presensiSettings, setPresensiSettings] = useState({
    face_match_threshold: 0.4,
    anti_fake_gps_enabled: true,
    late_cutoff_time: '08:15',
    late_cutoff_time_pastoral: '09:00',
  });
  const [thresholdPctDraft, setThresholdPctDraft] = useState<number>(40);
  const [antiFakeGpsDraft, setAntiFakeGpsDraft] = useState<boolean>(true);
  const [lateCutoffDraft, setLateCutoffDraft] = useState<string>('08:15');
  const [lateCutoffPastoralDraft, setLateCutoffPastoralDraft] = useState<string>('09:00');
  const [savingSettings, setSavingSettings] = useState(false);

  const [empSearch, setEmpSearch] = useState('');
  const [empLokasiFilter, setEmpLokasiFilter] = useState<'' | 'ALL_SATELIT' | 'SELECTED_SATELIT' | 'WFH'>('');
  const [empReadinessFilter, setEmpReadinessFilter] = useState<'' | 'READY' | 'NO_FACE' | 'UNLINKED'>('');
  const [faceModalEmployee, setFaceModalEmployee] = useState<any | null>(null);
  const [locationModalEmployee, setLocationModalEmployee] = useState<any | null>(null);
  const [locationModeDraft, setLocationModeDraft] = useState<'ALL_SATELIT' | 'SELECTED_SATELIT' | 'WFH'>('ALL_SATELIT');
  const [locationSatelitIdsDraft, setLocationSatelitIdsDraft] = useState<number[]>([]);
  const [savingLocation, setSavingLocation] = useState(false);
  const [selectedMapSatelitId, setSelectedMapSatelitId] = useState<number | null>(null);
  const [gettingMyGps, setGettingMyGps] = useState(false);

  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [canManage, setCanManage] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((auth) => {
        if (auth) {
          setCanManage(Boolean(auth.is_super_admin || auth.permissions?.includes('presensi_monitoring_manage')));
        }
      })
      .catch(() => {});
  }, []);

  // Detail modal (Form + Chatter Audit Log)
  const [detailRow, setDetailRow] = useState<any | null>(null);
  const [overlayState, setOverlayState] = useState<{
    status: 'idle' | 'loading' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    onConfirm: () => void;
  }>({ isOpen: false, title: '', message: '', onConfirm: () => {} });
  const [editCheckInTime, setEditCheckInTime] = useState('');
  const [editCheckOutTime, setEditCheckOutTime] = useState('');
  const [editStatus, setEditStatus] = useState<'TEPAT_WAKTU' | 'TERLAMBAT'>('TEPAT_WAKTU');
  const [editOverviewNote, setEditOverviewNote] = useState('');
  const [editReason, setEditReason] = useState('');
  const [savingPresensi, setSavingPresensi] = useState(false);
  const [deletingPresensi, setDeletingPresensi] = useState(false);
  const [chatterInput, setChatterInput] = useState('');
  const [sendingNote, setSendingNote] = useState(false);

  const openDetailModal = (row: any) => {
    setDetailRow(row);
    setEditCheckInTime(row.check_in_at ? formatWibTime(row.check_in_at).replace('.', ':') : '');
    setEditCheckOutTime(row.check_out_at ? formatWibTime(row.check_out_at).replace('.', ':') : '');
    setEditStatus(row.check_in_status === 'TERLAMBAT' ? 'TERLAMBAT' : 'TEPAT_WAKTU');
    setEditOverviewNote(row.overview_note || '');
    setEditReason('');
    setChatterInput('');
  };

  // Modal Pengaturan GPS Satelit
  const [gpsModalOpen, setGpsModalOpen] = useState(false);
  const [editSatelitId, setEditSatelitId] = useState<string>('');
  const [editLat, setEditLat] = useState('');
  const [editLng, setEditLng] = useState('');
  const [editRadius, setEditRadius] = useState('100');
  const [savingGps, setSavingGps] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ date: selectedDate });
      if (roleId) params.set('role_id', roleId);
      if (satelitId) params.set('satelit_id', satelitId);
      if (statusFilter) params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await fetch(`/api/pegawai/presensi/monitoring?${params.toString()}`);
      if (res.status === 403) {
        setForbidden(true);
        setLoading(false);
        return;
      }
      const json = await res.json();
      if (json.success && json.data) {
        const nextRows = json.data.rows || [];
        setRows(nextRows);
        setDetailRow((prev: any) => {
          if (!prev) return null;
          return nextRows.find((r: any) => r.pegawai_id === prev.pegawai_id) || null;
        });
        setRoles(json.data.roles || []);
        setSatelits(json.data.satelits || []);
        setEmployeesSetup(json.data.employeesSetup || []);
        if (json.data.settings) {
          setPresensiSettings({
            face_match_threshold: Number(json.data.settings.face_match_threshold ?? 0.4),
            anti_fake_gps_enabled: Boolean(json.data.settings.anti_fake_gps_enabled ?? true),
            late_cutoff_time: String(json.data.settings.late_cutoff_time || '08:15'),
            late_cutoff_time_pastoral: String(json.data.settings.late_cutoff_time_pastoral || '09:00'),
          });
          setThresholdPctDraft(Math.round(Number(json.data.settings.face_match_threshold ?? 0.4) * 100));
          setAntiFakeGpsDraft(Boolean(json.data.settings.anti_fake_gps_enabled ?? true));
          setLateCutoffDraft(String(json.data.settings.late_cutoff_time || '08:15'));
          setLateCutoffPastoralDraft(String(json.data.settings.late_cutoff_time_pastoral || '09:00'));
        }
        if (!editSatelitId && json.data.satelits?.length > 0) {
          const first = json.data.satelits[0];
          setEditSatelitId(String(first.id));
          setEditLat(first.latitude != null ? String(first.latitude) : '-7.257285');
          setEditLng(first.longitude != null ? String(first.longitude) : '112.752546');
          setEditRadius(String(first.radius_meter || 100));
        }
      }
    } catch (e) {
      console.error('[MonitoringPage] load error:', e);
    } finally {
      setLoading(false);
    }
  }, [selectedDate, roleId, satelitId, statusFilter, search, editSatelitId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    const total = rows.length;
    const hadir = rows.filter((r) => Boolean(r.check_in_at)).length;
    const tidakAbsen = total - hadir;
    const terlambat = rows.filter((r) => r.check_in_status === 'TERLAMBAT').length;
    const totalVisits = rows.reduce((acc, r) => acc + (Array.isArray(r.visits) ? r.visits.length : 0), 0);
    return { total, hadir, tidakAbsen, terlambat, totalVisits };
  }, [rows]);

  const handleResetFace = (pegawaiId: number, nama: string) => {
    setConfirmState({
      isOpen: true,
      title: 'Reset Face ID Pegawai?',
      message: `Reset Face ID untuk ${nama}? Pegawai harus mendaftarkan wajah ulang saat presensi berikutnya.`,
      confirmText: 'Ya, Reset Face ID',
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setOverlayState({ status: 'loading', message: 'Mereset Face ID...' });
        try {
          const res = await fetch('/api/pegawai/presensi/monitoring', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'reset_face', pegawaiId }),
          });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.message);
          setOverlayState({ status: 'success', message: json.message });
          setDetailRow(null);
          loadData();
        } catch (err: any) {
          setOverlayState({ status: 'error', message: err?.message || 'Gagal mereset Face ID' });
        }
      },
    });
  };

  const handleAdminSavePresensi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailRow) return;
    setSavingPresensi(true);
    setOverlayState({ status: 'loading', message: 'Menyimpan koreksi presensi...' });
    try {
      const res = await fetch('/api/pegawai/presensi/monitoring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'admin_save_presensi',
          pegawaiId: detailRow.pegawai_id,
          tanggal: selectedDate,
          checkInTime: editCheckInTime || null,
          checkOutTime: editCheckOutTime || null,
          checkInStatus: editStatus,
          overviewNote: editOverviewNote || null,
          reason: editReason || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message);
      setOverlayState({ status: 'success', message: json.message });
      setEditReason('');
      await loadData();
    } catch (err: any) {
      setOverlayState({ status: 'error', message: err?.message || 'Gagal menyimpan koreksi presensi.' });
    } finally {
      setSavingPresensi(false);
    }
  };

  const handleAdminHardDeletePresensi = () => {
    if (!detailRow || !detailRow.presensi_id) return;
    setConfirmState({
      isOpen: true,
      title: 'Hapus Permanen Presensi?',
      message: `Hapus permanen presensi ${detailRow.nama_lengkap} pada tanggal ${selectedDate}? Pegawai dapat melakukan Check-In ulang dan riwayat penghapusan tetap tercatat di Chatter.`,
      confirmText: 'Ya, Hapus Permanen',
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setDeletingPresensi(true);
        setOverlayState({ status: 'loading', message: 'Menghapus presensi...' });
        try {
          const res = await fetch('/api/pegawai/presensi/monitoring', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'admin_delete_presensi',
              pegawaiId: detailRow.pegawai_id,
              tanggal: selectedDate,
              reason: editReason || undefined,
            }),
          });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.message);
          setOverlayState({ status: 'success', message: json.message });
          setEditCheckInTime('');
          setEditCheckOutTime('');
          setEditOverviewNote('');
          setEditReason('');
          await loadData();
        } catch (err: any) {
          setOverlayState({ status: 'error', message: err?.message || 'Gagal menghapus presensi.' });
        } finally {
          setDeletingPresensi(false);
        }
      },
    });
  };

  const handleSendChatterNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailRow || !chatterInput.trim()) return;
    setSendingNote(true);
    setOverlayState({ status: 'loading', message: 'Mengirim Log Note...' });
    try {
      const res = await fetch('/api/pegawai/presensi/monitoring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_chatter_note',
          pegawaiId: detailRow.pegawai_id,
          tanggal: selectedDate,
          presensiId: detailRow.presensi_id || null,
          message: chatterInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message);
      setOverlayState({ status: 'success', message: json.message });
      setChatterInput('');
      await loadData();
    } catch (err: any) {
      setOverlayState({ status: 'error', message: err?.message || 'Gagal mengirim Log Note.' });
    } finally {
      setSendingNote(false);
    }
  };

  const handleSelectEditSatelit = (sid: string) => {
    setEditSatelitId(sid);
    const found = satelits.find((s) => String(s.id) === sid);
    if (found) {
      setEditLat(found.latitude != null ? String(found.latitude) : '-7.257285');
      setEditLng(found.longitude != null ? String(found.longitude) : '112.752546');
      setEditRadius(String(found.radius_meter || 100));
    }
  };

  const openSatelitGpsModalFor = (satelit: any) => {
    setEditSatelitId(String(satelit.id));
    setEditLat(satelit.latitude != null ? String(satelit.latitude) : '-7.257285');
    setEditLng(satelit.longitude != null ? String(satelit.longitude) : '112.752546');
    setEditRadius(String(satelit.radius_meter || 100));
    setGpsModalOpen(true);
  };

  const handleUseMyCurrentGps = () => {
    if (!navigator?.geolocation) {
      setOverlayState({ status: 'error', message: 'Browser tidak mendukung pembacaan GPS.' });
      return;
    }
    setGettingMyGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setEditLat(pos.coords.latitude.toFixed(6));
        setEditLng(pos.coords.longitude.toFixed(6));
        setGettingMyGps(false);
      },
      (err) => {
        setGettingMyGps(false);
        setOverlayState({ status: 'error', message: err?.message || 'Gagal membaca lokasi GPS saat ini.' });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const openLocationPolicyModal = (emp: any) => {
    setLocationModalEmployee(emp);
    setLocationModeDraft((emp.presensi_lokasi_mode as any) || 'ALL_SATELIT');
    setLocationSatelitIdsDraft(Array.isArray(emp.presensi_allowed_satelit_ids) ? emp.presensi_allowed_satelit_ids.map(Number) : []);
  };

  const handleSaveEmployeeLocationPolicy = async () => {
    if (!locationModalEmployee) return;
    setSavingLocation(true);
    setOverlayState({ status: 'loading', message: 'Menyimpan kebijakan lokasi absen...' });
    try {
      const res = await fetch('/api/pegawai/presensi/monitoring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_employee_location',
          pegawaiId: locationModalEmployee.id,
          mode: locationModeDraft,
          allowedSatelitIds: locationSatelitIdsDraft,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message);
      setOverlayState({ status: 'success', message: json.message });
      setLocationModalEmployee(null);
      loadData();
    } catch (err: any) {
      setOverlayState({ status: 'error', message: err?.message || 'Gagal memperbarui lokasi pegawai.' });
    } finally {
      setSavingLocation(false);
    }
  };

  const handleSaveBiometricSettings = async () => {
    setSavingSettings(true);
    setOverlayState({ status: 'loading', message: 'Menyimpan pengaturan biometrik...' });
    try {
      const res = await fetch('/api/pegawai/presensi/monitoring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_presensi_settings',
          faceMatchThreshold: thresholdPctDraft / 100,
          antiFakeGpsEnabled: antiFakeGpsDraft,
          lateCutoffTime: lateCutoffDraft,
          lateCutoffTimePastoral: lateCutoffPastoralDraft,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message);
      setOverlayState({ status: 'success', message: json.message });
      loadData();
    } catch (err: any) {
      setOverlayState({ status: 'error', message: err?.message || 'Gagal menyimpan pengaturan.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const mapBranches = useMemo(
    () =>
      satelits
        .filter((s) => s.latitude != null && s.longitude != null && Number.isFinite(Number(s.latitude)) && Number.isFinite(Number(s.longitude)))
        .map((s) => ({
          id: Number(s.id),
          name: s.nama_satelit,
          branchCode: s.kode_satelit || `SAT-${s.id}`,
          address: s.gps_location,
          lat: Number(s.latitude),
          lng: Number(s.longitude),
          allowedRadiusMeters: Number(s.radius_meter) || 100,
        })),
    [satelits]
  );

  const employeeReadinessStats = useMemo(() => {
    const total = employeesSetup.length;
    const unlinked = employeesSetup.filter((e) => !e.user_id).length;
    const ready = employeesSetup.filter((e) => e.has_face_descriptor && e.face_photo_url).length;
    const noFace = total - ready;
    const pct = total > 0 ? Math.round((ready / total) * 100) : 0;
    return { total, ready, noFace, unlinked, pct };
  }, [employeesSetup]);

  const filteredEmployeesSetup = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return employeesSetup.filter((e) => {
      if (q) {
        const hay = `${e.nama_lengkap || ''} ${e.id_pegawai || ''} ${e.no_hp || ''} ${e.nama_satelit || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (empLokasiFilter && (e.presensi_lokasi_mode || 'ALL_SATELIT') !== empLokasiFilter) return false;
      if (empReadinessFilter === 'READY' && !(e.has_face_descriptor && e.face_photo_url)) return false;
      if (empReadinessFilter === 'NO_FACE' && e.has_face_descriptor && e.face_photo_url) return false;
      if (empReadinessFilter === 'UNLINKED' && e.user_id) return false;
      return true;
    });
  }, [employeesSetup, empSearch, empLokasiFilter, empReadinessFilter]);

  const handleSaveSatelitGps = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGps(true);
    try {
      const res = await fetch('/api/pegawai/presensi/monitoring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_satelit_gps',
          satelitId: Number(editSatelitId),
          latitude: Number(editLat),
          longitude: Number(editLng),
          radiusMeter: Number(editRadius) || 100,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message);
      setOverlayState({ status: 'success', message: json.message });
      setGpsModalOpen(false);
      loadData();
    } catch (err: any) {
      setOverlayState({ status: 'error', message: err?.message || 'Gagal menyimpan koordinat satelit.' });
    } finally {
      setSavingGps(false);
    }
  };

  if (forbidden) {
    return (
      <div className="p-6 max-w-xl mx-auto">
        <div className="bg-white rounded-2xl border border-rose-200 p-6 text-center shadow-sm">
          <h2 className="text-lg font-extrabold text-rose-700">Akses Terbatas</h2>
          <p className="text-sm text-slate-600 mt-1">
            Role Anda belum memiliki izin <b>Presensi Monitoring View</b> pada Matrix Edit Hak Akses.
          </p>
          <Link
            href="/pegawai/presensi"
            className="mt-4 inline-block px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
          >
            Kembali ke Presensi Saya
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto flex flex-col gap-5">
      <SubmitOverlay
        status={overlayState.status}
        message={overlayState.message}
        onClose={() => setOverlayState({ status: 'idle', message: '' })}
      />
      <AlertModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        confirmText={confirmState.confirmText}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((p) => ({ ...p, isOpen: false }))}
      />

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
            HR Portal Presensi & Geofence GSJA
          </h1>
          <p className="text-xs md:text-sm text-slate-500 mt-0.5">
            Monitoring kehadiran real-time, radar peta geofence satelit, manajemen foto master wajah, &amp; kalibrasi biometrik.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <button
              type="button"
              onClick={() => setGpsModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-50 shadow-xs cursor-pointer"
            >
              <Settings2 className="w-4 h-4 text-emerald-600" />
              <span>Atur GPS Satelit</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Tab HR Portal Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setActiveTab('live')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'live'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Presensi Live ({stats.hadir}/{stats.total})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('branches')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'branches'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <MapPin className="w-3.5 h-3.5" />
          <span>Satelit &amp; Geofence ({satelits.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('employees')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'employees'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Data Pegawai ({employeesSetup.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Biometrik &amp; Pengaturan</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-bold uppercase">
            <Users className="w-4 h-4 text-slate-600" /> Total Pegawai
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{stats.total}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="flex items-center gap-2 text-emerald-600 text-xs font-bold uppercase">
            <CheckCircle2 className="w-4 h-4" /> Sudah Absen
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{stats.hadir}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="flex items-center gap-2 text-rose-600 text-xs font-bold uppercase">
            <UserX className="w-4 h-4" /> Tidak Absen
          </div>
          <div className="text-2xl font-black text-rose-600 mt-1">{stats.tidakAbsen}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="flex items-center gap-2 text-amber-600 text-xs font-bold uppercase">
            <Clock className="w-4 h-4 shrink-0" /> Terlambat (&gt;{presensiSettings.late_cutoff_time} / Pdt &gt;{presensiSettings.late_cutoff_time_pastoral})
          </div>
          <div className="text-2xl font-black text-amber-600 mt-1">{stats.terlambat}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs col-span-2 md:col-span-1">
          <div className="flex items-center gap-2 text-indigo-600 text-xs font-bold uppercase">
            <MapPin className="w-4 h-4" /> Total Visit
          </div>
          <div className="text-2xl font-black text-indigo-700 mt-1">{stats.totalVisits}</div>
        </div>
      </div>

      {activeTab === 'live' && (
        <>

      {/* Filter & Date Navigation Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedDate(todayStr)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                selectedDate === todayStr
                  ? 'bg-[#3B1F3D] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(shiftDate(todayStr, -1))}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                selectedDate === shiftDate(todayStr, -1)
                  ? 'bg-[#3B1F3D] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Kemarin
            </button>
            <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setSelectedDate(shiftDate(selectedDate, -1))}
                className="p-1.5 hover:bg-slate-100 text-slate-600"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1.5 px-2">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                  className="text-xs font-bold text-slate-800 outline-none py-1"
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(shiftDate(selectedDate, 1))}
                className="p-1.5 hover:bg-slate-100 text-slate-600"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama / ID..."
                className="h-9 pl-8 pr-3 rounded-lg border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-[#3B1F3D] w-44"
              />
            </div>

            <select
              value={roleId}
              onChange={(e) => setRoleId(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold bg-white outline-none"
            >
              <option value="">Semua Role</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nama_role.replace(/_/g, ' ')}
                </option>
              ))}
            </select>

            <select
              value={satelitId}
              onChange={(e) => setSatelitId(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold bg-white outline-none"
            >
              <option value="">Semua Satelit</option>
              {satelits.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nama_satelit}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold bg-white outline-none"
            >
              <option value="">Semua Status</option>
              <option value="HADIR">Sudah Absen</option>
              <option value="BELUM_ABSEN">Tidak Absen</option>
              <option value="TERLAMBAT">Terlambat</option>
            </select>
          </div>
        </div>
      </div>

      {/* Odoo-Style Attendance Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-3">Satelit / Role</th>
                <th className="py-3 px-3">Absen Bulan Ini</th>
                <th className="py-3 px-3">Check In</th>
                <th className="py-3 px-3">Check Out</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Visit</th>
                <th className="py-3 px-3">Worked Hours</th>
                <th className="py-3 px-4 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Memuat data presensi...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Tidak ada data pegawai yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const hasIn = Boolean(row.check_in_at);
                  const visitCount = Array.isArray(row.visits) ? row.visits.length : 0;
                  return (
                    <tr
                      key={row.pegawai_id}
                      onClick={() => openDetailModal(row)}
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{row.nama_lengkap}</div>
                        <div className="text-[11px] text-slate-400">
                          {row.id_pegawai} · {row.nama_jabatan || '-'}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-700">
                          {row.nama_satelit || 'Pusat'}
                        </div>
                        {Array.isArray(row.role_names) && row.role_names.length > 0 && (
                          <div className="text-[10px] text-indigo-600 font-semibold">
                            {row.role_names.map((r: string) => r.replace(/_/g, ' ')).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                          {row.monthly_attendance_count ?? 0} hari
                        </span>
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-800">
                        {hasIn ? (
                          <div className="space-y-0.5">
                            <div className="font-bold">{formatWibTime(row.check_in_at)} WIB</div>
                            <div className="text-[10px] text-slate-500">
                              {row.check_in_satelit_nama || 'Kantor'}
                              {row.check_in_distance_m != null && (
                                <span className="ml-1 font-mono text-emerald-700 bg-emerald-50 px-1 rounded">
                                  {Math.round(Number(row.check_in_distance_m))}m
                                </span>
                              )}
                            </div>
                            {row.check_in_face_score != null && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                                Wajah {Math.round(Number(row.check_in_face_score) * 100)}%
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300">--:--</span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-800">
                        {row.check_out_at ? (
                          <span className="font-bold">{formatWibTime(row.check_out_at)} WIB</span>
                        ) : (
                          <span className="text-slate-300">--:--</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        {!hasIn ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                            Tidak Absen
                          </span>
                        ) : row.check_in_status === 'TERLAMBAT' ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            Terlambat
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                            Tepat Waktu
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            visitCount > 0
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {visitCount} Visit
                        </span>
                      </td>
                      <td className="py-3 px-3 font-bold text-slate-800">
                        {row.worked_minutes > 0
                          ? formatWorkedMinutes(row.worked_minutes)
                          : hasIn
                          ? 'Berjalan'
                          : '00:00'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetailModal(row);
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1 text-[11px] font-bold"
                        >
                          <Eye className="w-3.5 h-3.5" /> Detail
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* TAB 2: Satelit & Geofence */}
      {activeTab === 'branches' && (
        <div className="flex flex-col gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-emerald-600" />
                  <span>Daftar Satelit &amp; Geotag Gereja</span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                    {satelits.length}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pusat koordinat GPS &amp; radius geofence resmi untuk memvalidasi absensi selfie pegawai di lapangan.
                </p>
              </div>
              {canManage && satelits.length > 0 && (
                <button
                  type="button"
                  onClick={() => setGpsModalOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit Titik GPS Satelit
                </button>
              )}
            </div>

            {mapBranches.length > 0 ? (
              <SatelitGeofenceMap
                branches={mapBranches}
                selectedBranchId={selectedMapSatelitId}
                onSelectBranch={(b) => setSelectedMapSatelitId(b.id)}
              />
            ) : (
              <div className="p-8 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs font-semibold text-slate-500">
                Belum ada satelit yang memiliki koordinat GPS. Klik tombol Edit Titik GPS di kartu satelit untuk menyetel pin lokasi.
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {satelits.map((s) => {
              const hasCoord = s.latitude != null && s.longitude != null;
              return (
                <div
                  key={s.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-extrabold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                        {s.kode_satelit || `SAT-${s.id}`}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        Aktif
                      </span>
                    </div>
                    <h3 className="text-sm font-extrabold text-slate-900 mt-2">{s.nama_satelit}</h3>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {s.gps_location || 'Koordinat belum diisi'}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 text-[11px]">
                    <div>
                      <div className="text-[9px] font-bold text-slate-400 uppercase">Koordinat GPS</div>
                      <div className="font-mono font-bold text-slate-800 mt-0.5 truncate">
                        {hasCoord ? `${Number(s.latitude).toFixed(5)}, ${Number(s.longitude).toFixed(5)}` : 'Belum disetel'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] font-bold text-slate-400 uppercase">Radius Toleransi</div>
                      <div className="font-bold text-emerald-700 mt-0.5">
                        {s.radius_meter || 100} m
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    {hasCoord && (
                      <button
                        type="button"
                        onClick={() => setSelectedMapSatelitId(Number(s.id))}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Compass className="w-3.5 h-3.5 text-emerald-600" /> Radar
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openSatelitGpsModalFor(s)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-800 hover:bg-slate-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-indigo-600" /> Edit Peta
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: Data Pegawai & Kesiapan Presensi */}
      {activeTab === 'employees' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Data Pegawai &amp; Kesiapan Biometrik Wajah
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Kelola master foto wajah (timpa/upload/kamera) &amp; kebijakan titik lokasi absen setiap pegawai secara instan.
              </p>
            </div>
          </div>

          {/* Readiness Progress Bar */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 font-bold">
                <span className="text-slate-700">
                  Total Pegawai Aktif: <span className="text-slate-900">{employeeReadinessStats.total}</span>
                </span>
                <span className="text-emerald-700">
                  ● {employeeReadinessStats.ready} Siap Presensi ({employeeReadinessStats.pct}%)
                </span>
                <span className="text-amber-600">
                  ● {employeeReadinessStats.noFace} Belum Ada Master Wajah
                </span>
                <span className="text-rose-600">
                  ● {employeeReadinessStats.unlinked} Belum Tertaut Akun Login
                </span>
              </div>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden flex">
              <div
                className="bg-emerald-500 h-full transition-all"
                style={{ width: `${employeeReadinessStats.pct}%` }}
              />
            </div>
          </div>

          {/* Search & Readiness Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Cari nama pegawai, ID, no. HP, satelit..."
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <select
              value={empReadinessFilter}
              onChange={(e) => setEmpReadinessFilter(e.target.value as any)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold bg-white"
            >
              <option value="">Semua Status Wajah</option>
              <option value="READY">Siap Presensi</option>
              <option value="NO_FACE">Belum Ada Foto Wajah</option>
              <option value="UNLINKED">Akun Login Belum Tertaut</option>
            </select>
            <select
              value={empLokasiFilter}
              onChange={(e) => setEmpLokasiFilter(e.target.value as any)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold bg-white"
            >
              <option value="">Semua Kebijakan Lokasi</option>
              <option value="ALL_SATELIT">Semua Satelit</option>
              <option value="SELECTED_SATELIT">Satelit Tertentu</option>
              <option value="WFH">WFH / Bebas Lokasi</option>
            </select>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Pegawai &amp; Foto Master</th>
                  <th className="py-3 px-3">Satelit / Jabatan</th>
                  <th className="py-3 px-3">Dapat Absen Di</th>
                  <th className="py-3 px-3">Status Kesiapan</th>
                  <th className="py-3 px-4 text-right">Aksi HR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployeesSetup.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      Tidak ada pegawai yang cocok dengan filter.
                    </td>
                  </tr>
                ) : (
                  filteredEmployeesSetup.map((emp) => {
                    const isFaceReady = Boolean(emp.has_face_descriptor && emp.face_photo_url);
                    const mode = emp.presensi_lokasi_mode || 'ALL_SATELIT';
                    const allowedCount = Array.isArray(emp.presensi_allowed_satelit_ids) ? emp.presensi_allowed_satelit_ids.length : 0;
                    const modeLabel =
                      mode === 'WFH'
                        ? 'WFH / Bebas'
                        : mode === 'SELECTED_SATELIT'
                        ? `${allowedCount || 1} Satelit`
                        : 'Semua Satelit';

                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            {emp.face_photo_url ? (
                              <img
                                src={presensiMediaToProxy(emp.face_photo_url) || emp.face_photo_url}
                                alt={emp.nama_lengkap}
                                className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center font-extrabold text-slate-500 shrink-0">
                                {(emp.nama_lengkap || '?').charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="font-bold text-slate-900">{emp.nama_lengkap}</div>
                              <div className="text-[11px] text-slate-400 font-mono">
                                {emp.id_pegawai} {emp.no_hp ? `· ${emp.no_hp}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">{emp.nama_satelit || 'Pusat'}</div>
                          <div className="text-[11px] text-slate-400">{emp.nama_jabatan || '-'}</div>
                        </td>
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            disabled={!canManage}
                            onClick={() => openLocationPolicyModal(emp)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                              mode === 'WFH'
                                ? 'bg-purple-50 border-purple-200 text-purple-700'
                                : mode === 'SELECTED_SATELIT'
                                ? 'bg-sky-50 border-sky-200 text-sky-700'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <MapPin className="w-3 h-3" />
                            <span>{modeLabel}</span>
                          </button>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-col gap-1 items-start">
                            {isFaceReady ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3" /> Siap Presensi
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                <AlertTriangle className="w-3 h-3" /> Belum Ada Wajah
                              </span>
                            )}
                            {!emp.user_id && (
                              <span className="text-[10px] font-semibold text-rose-600">
                                Belum tertaut akun login
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {canManage && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setFaceModalEmployee(emp)}
                                className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Camera className="w-3.5 h-3.5" /> Timpa Wajah
                              </button>
                              {isFaceReady && (
                                <button
                                  type="button"
                                  onClick={() => handleResetFace(emp.id, emp.nama_lengkap)}
                                  className="px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  title="Hapus permanen Face ID & foto master dari R2"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Biometrik & Pengaturan */}
      {activeTab === 'settings' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
                <Sliders className="w-5 h-5 text-indigo-600" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-extrabold text-slate-900">
                    Pengaturan Biometrik &amp; Sensitivitas Wajah
                  </h2>
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                    AI Face Match
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atur sensitivitas pencocokan biometrik wajah, proteksi Anti-Fake GPS, dan jam batas terlambat saat Check-In / Check-Out.
                </p>
              </div>
            </div>
            {canManage && (
              <button
                type="button"
                disabled={savingSettings}
                onClick={handleSaveBiometricSettings}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
              >
                <Save className="w-4 h-4" />
                <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
              </button>
            )}
          </div>

          {/* Slider Ambang Batas */}
          <div className="p-4 md:p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  Ambang Batas Skor Minimal Kemiripan:{' '}
                  <span className="text-indigo-600">{thresholdPctDraft}%</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Skor hasil perbandingan foto selfie dengan master foto wajah pegawai harus &ge; {thresholdPctDraft}% agar presensi diterima.
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold border ${
                  thresholdPctDraft >= 46
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : thresholdPctDraft >= 40
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {thresholdPctDraft >= 46
                  ? 'Ketat (46% - 75%)'
                  : thresholdPctDraft >= 40
                  ? 'Seimbang (40% - 45%)'
                  : 'Longgar (30% - 39%)'}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <input
                type="range"
                min={30}
                max={75}
                step={1}
                disabled={!canManage}
                value={thresholdPctDraft}
                onChange={(e) => setThresholdPctDraft(Number(e.target.value))}
                className="flex-1 accent-indigo-600 cursor-pointer"
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={30}
                  max={75}
                  disabled={!canManage}
                  value={thresholdPctDraft}
                  onChange={(e) => setThresholdPctDraft(Math.max(30, Math.min(75, Number(e.target.value) || 40)))}
                  className="w-16 h-9 px-2 text-center rounded-xl border border-slate-300 bg-white text-sm font-extrabold text-slate-900"
                />
                <span className="text-sm font-bold text-slate-500">%</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-600 space-y-1">
              <div>
                <strong>Keterangan:</strong>{' '}
                {thresholdPctDraft >= 46
                  ? 'Cocok untuk tingkat keamanan tinggi dengan pencahayaan kamera yang terang dan merata.'
                  : thresholdPctDraft >= 40
                  ? 'Cocok untuk pemakaian harian di berbagai kondisi pencahayaan HP Android/iPhone.'
                  : 'Toleransi tinggi untuk kamera beresolusi rendah atau kondisi pencahayaan redup.'}
              </div>
              <div className="text-indigo-700 font-semibold">
                ★ Rekomendasi Standar: 40% memberikan keseimbangan optimal antara keamanan biometrik dan kelancaran presensi harian.
              </div>
            </div>
          </div>

          {/* Anti-Fake GPS & Late Cutoff Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl border border-slate-200 bg-white flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-extrabold text-slate-900">Proteksi Anti-Fake GPS</div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Menolak otomatis koordinat sintetis dengan akurasi tepat 0 meter (Fake GPS App), tetap menerima akurasi alami dalam ruangan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={!canManage}
                onClick={() => setAntiFakeGpsDraft((v) => !v)}
                className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 cursor-pointer ${
                  antiFakeGpsDraft ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
                aria-label="Toggle Anti-Fake GPS"
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    antiFakeGpsDraft ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 bg-white flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-extrabold text-slate-900">Batas Jam Terlambat (WIB)</div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Check-In setelah jam ini otomatis berstatus Terlambat sesuai kategori pegawai.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">
                    Staf Non-Pastoral
                  </label>
                  <input
                    type="time"
                    disabled={!canManage}
                    value={lateCutoffDraft}
                    onChange={(e) => setLateCutoffDraft(e.target.value || '08:15')}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 bg-slate-50"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">
                    Pastoral / Gembala / Pdt
                  </label>
                  <input
                    type="time"
                    disabled={!canManage}
                    value={lateCutoffPastoralDraft}
                    onChange={(e) => setLateCutoffPastoralDraft(e.target.value || '09:00')}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 bg-slate-50"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Odoo-Style Detail Modal (Form Kiri + Chatter Foto Kanan) */}
      {detailRow && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-5xl bg-white rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
                  Attendance Detail · {selectedDate}
                </span>
                <h2 className="text-base font-black text-slate-900">
                  {detailRow.nama_lengkap} ({detailRow.id_pegawai})
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold border border-indigo-100">
                  Absen Bulan Ini: {detailRow.monthly_attendance_count ?? 0} hari
                </span>
                {canManage && detailRow.is_face_enrolled && (
                  <button
                    type="button"
                    onClick={() => handleResetFace(detailRow.pegawai_id, detailRow.nama_lengkap)}
                    className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-rose-100"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset Face ID
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailRow(null)}
                  className="p-1.5 rounded-lg bg-slate-200/70 text-slate-600 hover:bg-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 overflow-y-auto flex-1">
              {/* Left Column: Editable Odoo Attendance Form + Overview + Visits */}
              <div className="md:col-span-7 p-5 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col gap-4">
                <form onSubmit={handleAdminSavePresensi} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                      {canManage ? 'Koreksi & Edit Presensi Manual' : 'Detail Presensi (Mode Baca)'}
                    </h4>
                    {canManage && detailRow.presensi_id && (
                      <button
                        type="button"
                        disabled={deletingPresensi}
                        onClick={handleAdminHardDeletePresensi}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold inline-flex items-center gap-1 hover:bg-rose-700 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{deletingPresensi ? 'Menghapus...' : 'Hapus Permanen'}</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 block mb-1">Check In (WIB)</label>
                      <input
                        type="time"
                        value={editCheckInTime}
                        onChange={(e) => setEditCheckInTime(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 block mb-1">Check Out (WIB)</label>
                      <input
                        type="time"
                        value={editCheckOutTime}
                        onChange={(e) => setEditCheckOutTime(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 block mb-1">Status</label>
                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as 'TEPAT_WAKTU' | 'TERLAMBAT')}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-900"
                      >
                        <option value="TEPAT_WAKTU">Tepat Waktu</option>
                        <option value="TERLAMBAT">Terlambat</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 block mb-1">Overview Harian</label>
                      <input
                        type="text"
                        value={editOverviewNote}
                        onChange={(e) => setEditOverviewNote(e.target.value)}
                        placeholder="Catatan overview harian..."
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 block mb-1">Alasan Koreksi (Chatter)</label>
                      <input
                        type="text"
                        value={editReason}
                        onChange={(e) => setEditReason(e.target.value)}
                        placeholder="Contoh: Lupa clock-out saat pelayanan..."
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-800"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-500">
                      Durasi Kerja: <b>{detailRow.worked_minutes > 0 ? formatWorkedMinutes(detailRow.worked_minutes) : '-'}</b>
                      {detailRow.check_in_satelit_nama ? ` · Lokasi: ${detailRow.check_in_satelit_nama} (${detailRow.check_in_distance_m ?? 0}m)` : ''}
                    </span>
                    {canManage && (
                      <button
                        type="submit"
                        disabled={savingPresensi}
                        className="px-3.5 py-2 rounded-lg bg-[#3B1F3D] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-95 disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingPresensi ? 'Menyimpan...' : detailRow.presensi_id ? 'Simpan Perubahan' : 'Buat Presensi Manual'}</span>
                      </button>
                    )}
                  </div>
                </form>

                {detailRow.overview_attachment_url && (
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-900">Lampiran Overview Pegawai</span>
                    <a
                      href={presensiMediaToProxy(detailRow.overview_attachment_url) || detailRow.overview_attachment_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 hover:underline"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{detailRow.overview_attachment_name || 'Buka Lampiran Overview'}</span>
                    </a>
                  </div>
                )}

                {/* Visit Details */}
                <div>
                  <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide mb-2">
                    Rincian Visit / Kunjungan ({detailRow.visits?.length || 0})
                  </h4>
                  {!detailRow.visits || detailRow.visits.length === 0 ? (
                    <p className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3 text-center">
                      Tidak ada visit tercatat pada tanggal ini.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {detailRow.visits.map((v: any) => (
                        <div
                          key={v.id}
                          className="rounded-xl border border-slate-200 p-3 flex flex-col gap-1.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-900">
                              {v.satelit_tujuan_nama || v.lokasi_bebas}
                            </span>
                            <span className="text-[11px] font-bold text-slate-500">
                              {formatWibTime(v.waktu_kunjungan)} WIB · {v.kategori}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">{v.notes}</p>
                          <a
                            href={`https://maps.google.com/?q=${v.lat},${v.lng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline w-fit"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>
                              Buka di Google Maps ({Number(v.lat).toFixed(5)}, {Number(v.lng).toFixed(5)})
                            </span>
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Odoo Chatter (Audit Trail + Log Note + Bukti Foto) */}
              <div className="md:col-span-5 p-5 bg-slate-50/70 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider inline-flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-[#3B1F3D]" />
                    <span>Chatter & Audit Log Presensi</span>
                  </h4>
                </div>

                {canManage && (
                  <form onSubmit={handleSendChatterNote} className="bg-white rounded-xl border border-slate-200 p-2.5 flex gap-2 shadow-xs">
                    <input
                      type="text"
                      value={chatterInput}
                      onChange={(e) => setChatterInput(e.target.value)}
                      placeholder="Tulis Log note di Chatter..."
                      className="flex-1 text-xs outline-none px-2 text-slate-800"
                    />
                    <button
                      type="submit"
                      disabled={sendingNote || !chatterInput.trim()}
                      className="px-3 py-1.5 rounded-lg bg-[#3B1F3D] text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      <Send className="w-3 h-3" /> Log note
                    </button>
                  </form>
                )}

                {/* Audit Trail & Log Notes */}
                {Array.isArray(detailRow.chatter) && detailRow.chatter.length > 0 && (
                  <div className="flex flex-col gap-2.5">
                    {detailRow.chatter.map((c: any) => (
                      <div key={`ch-${c.id}`} className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-extrabold text-slate-900">{c.actor_name}</span>
                          <span className="text-[10px] font-semibold text-slate-400">
                            {formatWibDateTime(c.created_at)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700">{c.message}</p>
                        {Array.isArray(c.changes) && c.changes.length > 0 && (
                          <ul className="mt-2 pt-2 border-t border-slate-100 flex flex-col gap-1">
                            {c.changes.map((chg: any, idx: number) => (
                              <li key={idx} className="text-[11px] text-slate-600 flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-slate-800">{chg.field}:</span>
                                <span className="line-through text-rose-500">{chg.old}</span>
                                <span>→</span>
                                <span className="font-bold text-emerald-700">{chg.new}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {!detailRow.check_in_at &&
                (!detailRow.visits || detailRow.visits.length === 0) &&
                (!detailRow.chatter || detailRow.chatter.length === 0) ? (
                  <p className="text-xs text-slate-400 italic">
                    Belum ada aktivitas chatter atau bukti foto presensi pada tanggal ini.
                  </p>
                ) : (
                  <div className="flex flex-col gap-4">
                    {detailRow.check_out_photo_url && (
                      <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs">
                        <div className="text-xs font-bold text-slate-900 mb-1">
                          Presensi Keluar (Check-Out)
                        </div>
                        <p className="text-[11px] text-slate-500 mb-2">
                          {formatWibDateTime(detailRow.check_out_at)} · Kecocokan Wajah:{' '}
                          {detailRow.check_out_face_score
                            ? `${Math.round(Number(detailRow.check_out_face_score) * 100)}%`
                            : '-'}
                        </p>
                        <a
                          href={presensiMediaToProxy(detailRow.check_out_photo_url) || detailRow.check_out_photo_url}
                          target="_blank"
                          rel="noreferrer"
                          title="Klik untuk buka foto ukuran penuh"
                          className="block"
                        >
                          <img
                            src={presensiMediaToProxy(detailRow.check_out_photo_url) || detailRow.check_out_photo_url}
                            alt="Selfie Check-Out"
                            className="w-full max-h-56 object-cover rounded-lg border border-slate-200 hover:opacity-95 transition-opacity"
                          />
                        </a>
                      </div>
                    )}

                    {Array.isArray(detailRow.visits) &&
                      detailRow.visits.map((v: any) => (
                        <div key={`chatter-v-${v.id}`} className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs">
                          <div className="text-xs font-bold text-indigo-700 mb-1">
                            Visit: {v.satelit_tujuan_nama || v.lokasi_bebas}
                          </div>
                          <p className="text-[11px] text-slate-500 mb-2">
                            {formatWibDateTime(v.waktu_kunjungan)} · {v.notes}
                          </p>
                          {v.selfie_url ? (
                            <a
                              href={presensiMediaToProxy(v.selfie_url) || v.selfie_url}
                              target="_blank"
                              rel="noreferrer"
                              title="Klik untuk buka foto ukuran penuh"
                              className="block"
                            >
                              <img
                                src={presensiMediaToProxy(v.selfie_url) || v.selfie_url}
                                alt="Foto Visit"
                                className="w-full max-h-56 object-cover rounded-lg border border-slate-200 hover:opacity-95 transition-opacity"
                              />
                            </a>
                          ) : (
                            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-400 italic">
                              Tidak ada foto kunjungan dilampirkan.
                            </div>
                          )}
                        </div>
                      ))}

                    {detailRow.check_in_photo_url && (
                      <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs">
                        <div className="text-xs font-bold text-emerald-700 mb-1">
                          Presensi Masuk (Check-In)
                        </div>
                        <p className="text-[11px] text-slate-500 mb-2">
                          {formatWibDateTime(detailRow.check_in_at)} ·{' '}
                          {detailRow.check_in_satelit_nama || 'Kantor'} · Kecocokan Wajah:{' '}
                          {detailRow.check_in_face_score
                            ? `${Math.round(Number(detailRow.check_in_face_score) * 100)}%`
                            : '-'}
                        </p>
                        <a
                          href={presensiMediaToProxy(detailRow.check_in_photo_url) || detailRow.check_in_photo_url}
                          target="_blank"
                          rel="noreferrer"
                          title="Klik untuk buka foto ukuran penuh"
                          className="block"
                        >
                          <img
                            src={presensiMediaToProxy(detailRow.check_in_photo_url) || detailRow.check_in_photo_url}
                            alt="Selfie Check-In"
                            className="w-full max-h-56 object-cover rounded-lg border border-slate-200 hover:opacity-95 transition-opacity"
                          />
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pengaturan GPS Satelit dengan Real Maps */}
      {gpsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-600" />
                <span>Pengaturan Titik GPS &amp; Radius Satelit</span>
              </h3>
              <button
                type="button"
                onClick={() => setGpsModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-200/70 hover:bg-slate-200 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSatelitGps} className="p-5 flex flex-col gap-3.5 overflow-y-auto">
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">Pilih Satelit</label>
                <select
                  value={editSatelitId}
                  onChange={(e) => handleSelectEditSatelit(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-semibold bg-white"
                >
                  {satelits.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nama_satelit}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">Titik Koordinat GPS Satelit</span>
                <button
                  type="button"
                  disabled={gettingMyGps}
                  onClick={handleUseMyCurrentGps}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  <Navigation className="w-3 h-3" />
                  <span>{gettingMyGps ? 'Membaca GPS...' : 'Gunakan Lokasi Saya Saat Ini'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 block mb-1">Latitude GPS</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={editLat}
                    onChange={(e) => setEditLat(e.target.value)}
                    placeholder="-7.257285"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 block mb-1">Longitude GPS</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={editLng}
                    onChange={(e) => setEditLng(e.target.value)}
                    placeholder="112.752546"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono font-bold"
                  />
                </div>
              </div>

              {/* Real Interactive Leaflet Map Picker */}
              <SatelitLocationPickerMap
                lat={Number(editLat) || -7.257285}
                lng={Number(editLng) || 112.752546}
                radius={Number(editRadius) || 100}
                onChangeLocation={(lat, lng) => {
                  setEditLat(String(lat));
                  setEditLng(String(lng));
                }}
                className="h-56"
              />

              {/* Radius Slider & Preset Pills */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">Radius Geofence (Meter)</label>
                  <span className="text-xs font-extrabold text-emerald-700">{editRadius} m</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={1000}
                  step={5}
                  value={Math.min(1000, Math.max(10, Number(editRadius) || 100))}
                  onChange={(e) => setEditRadius(e.target.value)}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[10, 25, 50, 100, 250, 500, 1000].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setEditRadius(String(r))}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        Number(editRadius) === r
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {r >= 1000 ? '1 km' : `${r} m`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setGpsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingGps}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {savingGps ? 'Menyimpan...' : 'Simpan Titik GPS Satelit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Kebijakan Lokasi Absen Pegawai */}
      {locationModalEmployee && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Kebijakan Lokasi Presensi</h3>
                <p className="text-xs text-slate-500">{locationModalEmployee.nama_lengkap}</p>
              </div>
              <button
                type="button"
                onClick={() => setLocationModalEmployee(null)}
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              {[
                { key: 'ALL_SATELIT', title: 'Semua Satelit Aktif', desc: 'Dapat Check-In di satelit GSJA mana saja.' },
                { key: 'SELECTED_SATELIT', title: 'Satelit Tertentu', desc: 'Pilih satu atau lebih satelit yang diizinkan.' },
                { key: 'WFH', title: 'WFH / Bebas Lokasi', desc: 'Dapat Check-In dari mana saja (tetap wajib GPS & wajah).' },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                    locationModeDraft === opt.key
                      ? 'border-indigo-500 bg-indigo-50/50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="lokasi_mode"
                    checked={locationModeDraft === opt.key}
                    onChange={() => setLocationModeDraft(opt.key as any)}
                    className="mt-0.5 accent-indigo-600"
                  />
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">{opt.title}</div>
                    <div className="text-[11px] text-slate-500">{opt.desc}</div>
                  </div>
                </label>
              ))}

              {locationModeDraft === 'SELECTED_SATELIT' && (
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 max-h-44 overflow-y-auto space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-600 mb-1">Pilih Satelit yang Diizinkan:</div>
                  {satelits.map((s) => {
                    const checked = locationSatelitIdsDraft.includes(Number(s.id));
                    return (
                      <label key={s.id} className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const idNum = Number(s.id);
                            setLocationSatelitIdsDraft((prev) =>
                              e.target.checked ? [...prev, idNum] : prev.filter((x) => x !== idNum)
                            );
                          }}
                          className="accent-indigo-600"
                        />
                        <span>{s.nama_satelit}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLocationModalEmployee(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingLocation}
                onClick={handleSaveEmployeeLocationPolicy}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50 cursor-pointer"
              >
                {savingLocation ? 'Menyimpan...' : 'Simpan Kebijakan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Timpa Master Foto Wajah oleh HR */}
      {faceModalEmployee && (
        <HrFaceOverwriteModal
          employee={faceModalEmployee}
          onClose={() => setFaceModalEmployee(null)}
          onSuccess={(msg) => {
            setFaceModalEmployee(null);
            setOverlayState({ status: 'success', message: msg });
            loadData();
          }}
          onError={(msg) => {
            setOverlayState({ status: 'error', message: msg });
          }}
        />
      )}
    </div>
  );
}
