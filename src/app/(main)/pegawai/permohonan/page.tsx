'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLoader } from '@/components/ui/GlobalLoader';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';

interface AuthMeResponse {
  user_id: number;
  role_id: number;
  satelit_id: number;
  is_super_admin: boolean;
  role_name?: string;
  satelit_name?: string;
  permissions?: string[];
}

interface SatelitOption {
  id: number;
  nama_satelit: string;
}

interface PegawaiOption {
  id: number;
  id_pegawai: string;
  nama_lengkap: string;
  nama_satelit?: string | null;
  nama_jabatan?: string | null;
}

interface CutiItem {
  id: number;
  pegawai_id: number;
  pegawai_kode: string;
  pegawai_nama: string;
  satelit_id: number | null;
  nama_satelit: string | null;
  nama_jabatan: string | null;
  nama_departemen: string | null;
  jenis_cuti: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  jumlah_hari: number;
  alasan: string;
  lampiran_url: string | null;
  status: 'Menunggu' | 'Disetujui' | 'Ditolak';
  diajukan_oleh: number | null;
  diajukan_oleh_nama: string | null;
  disetujui_oleh: number | null;
  disetujui_oleh_nama: string | null;
  catatan_approval: string | null;
  created_at: string;
}

interface SubmitState {
  status: 'idle' | 'loading' | 'success' | 'error';
  message: string;
}

const JENIS_CUTI_OPTIONS = [
  'Cuti Tahunan',
  'Cuti Sakit',
  'Izin Khusus',
  'Cuti Melahirkan / Keluarga',
] as const;

const APPROVER_ROLES = new Set([
  'HRD',
  'SUPER_ADMIN',
  'KETUA_SATELIT',
  'GEMBALA_SIDANG',
]);

function normalizeRoleName(roleName?: string): string {
  return (roleName || '').trim().toUpperCase().replace(/\s+/g, '_');
}

function getTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function computeInclusiveDays(startStr: string, endStr: string): number {
  if (!startStr || !endStr) return 0;
  const start = new Date(`${startStr}T00:00:00Z`);
  const end = new Date(`${endStr}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  if (end.getTime() < start.getTime()) return 0;
  return Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
}

function formatTanggalId(val?: string | null): string {
  if (!val) return '-';
  const clean = val.slice(0, 10);
  const dt = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return clean;
  return dt.toLocaleDateString('id-ID', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function CutiStatusBadge({ status }: { status: CutiItem['status'] }) {
  const styles: Record<CutiItem['status'], string> = {
    Menunggu: 'bg-amber-50 text-amber-700 border-amber-200',
    Disetujui: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Ditolak: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${
        styles[status] || 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      {status === 'Menunggu' && (
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
      )}
      {status}
    </span>
  );
}

function JenisCutiBadge({ jenis }: { jenis: string }) {
  const colorMap: Record<string, string> = {
    'Cuti Tahunan': 'bg-blue-50 text-blue-700 border-blue-200',
    'Cuti Sakit': 'bg-rose-50 text-rose-700 border-rose-200',
    'Izin Khusus': 'bg-violet-50 text-violet-700 border-violet-200',
    'Cuti Melahirkan / Keluarga': 'bg-teal-50 text-teal-700 border-teal-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap ${
        colorMap[jenis] || 'bg-slate-50 text-slate-700 border-slate-200'
      }`}
    >
      {jenis}
    </span>
  );
}

export default function PegawaiPermohonanCutiPage() {
  const { showLoader, hideLoader } = useLoader();
  const loaderRef = useRef({ showLoader, hideLoader });
  loaderRef.current = { showLoader, hideLoader };

  const [userData, setUserData] = useState<AuthMeResponse | null>(null);
  const [callerPegawai, setCallerPegawai] = useState<PegawaiOption | null>(null);
  const [satelitOptions, setSatelitOptions] = useState<SatelitOption[]>([]);
  const [pegawaiOptions, setPegawaiOptions] = useState<PegawaiOption[]>([]);

  const [activeTab, setActiveTab] = useState<'daftar' | 'persetujuan'>('daftar');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterPegawai, setFilterPegawai] = useState('');
  const [filterSatelit, setFilterSatelit] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [rows, setRows] = useState<CutiItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [forbidden, setForbidden] = useState(false);
  const limit = 12;

  const [submitState, setSubmitState] = useState<SubmitState>({
    status: 'idle',
    message: '',
  });

  // Create Modal state
  const todayIso = useMemo(() => getTodayIso(), []);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formPegawaiId, setFormPegawaiId] = useState('');
  const [formJenisCuti, setFormJenisCuti] = useState<string>(JENIS_CUTI_OPTIONS[0]);
  const [formTanggalMulai, setFormTanggalMulai] = useState(todayIso);
  const [formTanggalSelesai, setFormTanggalSelesai] = useState(todayIso);
  const [formAlasan, setFormAlasan] = useState('');
  const [formLampiranUrl, setFormLampiranUrl] = useState('');

  // Decision Modal state
  const [decisionTarget, setDecisionTarget] = useState<{
    row: CutiItem;
    mode: 'approve' | 'reject';
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');

  // Load initial user, satelit, and active pegawai options
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [resUser, resSatelit, resPegawai] = await Promise.all([
          fetch('/api/auth/me'),
          fetch('/api/options?type=satelit'),
          fetch('/api/pegawai?status_pegawai=Aktif&limit=100'),
        ]);

        const authJson: AuthMeResponse | null = resUser.ok ? await resUser.json() : null;
        const satJson = resSatelit.ok ? await resSatelit.json() : null;
        const pegJson = resPegawai.ok ? await resPegawai.json() : null;

        if (!active) return;

        if (authJson) {
          setUserData(authJson);
          const normRole = normalizeRoleName(authJson.role_name);
          const isSatelitScoped =
            !authJson.is_super_admin &&
            !authJson.permissions?.includes('multi_satelit_view') &&
            normRole.includes('SATELIT');
          if (isSatelitScoped && authJson.satelit_id) {
            setFilterSatelit(String(authJson.satelit_id));
          }
        }

        if (satJson?.success) {
          setSatelitOptions(satJson.data || []);
        }

        if (pegJson?.success && Array.isArray(pegJson.data)) {
          setPegawaiOptions(pegJson.data);
        }
      } catch (err) {
        console.error('[PermohonanCutiPage] init error:', err);
      }
    };

    init();
    return () => {
      active = false;
    };
  }, []);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Reset to page 1 when filters or tab change
  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, filterPegawai, filterSatelit, filterStatus, activeTab]);

  // Fetch cuti list
  useEffect(() => {
    let active = true;
    const fetchList = async () => {
      loaderRef.current.showLoader();
      try {
        const qp = new URLSearchParams({
          limit: String(limit),
          offset: String((currentPage - 1) * limit),
        });
        if (debouncedSearch) qp.set('search', debouncedSearch);
        if (filterPegawai) qp.set('pegawai_id', filterPegawai);
        if (filterSatelit) qp.set('satelit_id', filterSatelit);
        if (activeTab === 'persetujuan') {
          qp.set('status', 'Menunggu');
        } else if (filterStatus) {
          qp.set('status', filterStatus);
        }

        const res = await fetch(`/api/pegawai/cuti?${qp.toString()}`);
        if (!active) return;

        if (res.status === 403) {
          setForbidden(true);
          setRows([]);
          return;
        }

        const json = await res.json();
        if (!active) return;

        if (json.success) {
          setForbidden(false);
          setRows(json.data || []);
          setTotalItems(json.meta?.total || 0);
          setPendingCount(json.meta?.pendingCount || 0);
          if (json.meta?.caller_pegawai) {
            const selfPeg = json.meta.caller_pegawai as PegawaiOption;
            setCallerPegawai(selfPeg);
            setPegawaiOptions((prev) =>
              prev.some((p) => p.id === selfPeg.id) ? prev : [selfPeg, ...prev]
            );
          }
        }
      } catch (err) {
        console.error('[PermohonanCutiPage] fetch error:', err);
      } finally {
        if (active) loaderRef.current.hideLoader();
      }
    };

    fetchList();
    return () => {
      active = false;
    };
  }, [debouncedSearch, filterPegawai, filterSatelit, filterStatus, activeTab, currentPage, reloadKey]);

  const normalizedRole = normalizeRoleName(userData?.role_name);
  const hasPegawaiApproval = Boolean(
    userData?.is_super_admin || userData?.permissions?.includes('pegawai_approval')
  );
  const canApprove = Boolean(
    hasPegawaiApproval || APPROVER_ROLES.has(normalizedRole)
  );
  const canSelectAnyPegawai = Boolean(
    userData?.is_super_admin ||
      userData?.permissions?.includes('pegawai_create') ||
      hasPegawaiApproval ||
      APPROVER_ROLES.has(normalizedRole)
  );
  const isSatelitLocked = Boolean(
    userData &&
      !userData.is_super_admin &&
      !userData.permissions?.includes('multi_satelit_view') &&
      normalizedRole.includes('SATELIT')
  );

  // Preselect caller's pegawai when caller has pegawai record and lacks pegawai_approval
  useEffect(() => {
    if (callerPegawai && !hasPegawaiApproval && !formPegawaiId) {
      setFormPegawaiId(String(callerPegawai.id));
    }
  }, [callerPegawai, hasPegawaiApproval, formPegawaiId]);

  const computedDays = useMemo(
    () => computeInclusiveDays(formTanggalMulai, formTanggalSelesai),
    [formTanggalMulai, formTanggalSelesai]
  );

  const openCreateModal = () => {
    if (callerPegawai && !hasPegawaiApproval) {
      setFormPegawaiId(String(callerPegawai.id));
    } else if (!formPegawaiId && callerPegawai) {
      setFormPegawaiId(String(callerPegawai.id));
    }
    setFormJenisCuti(JENIS_CUTI_OPTIONS[0]);
    setFormTanggalMulai(todayIso);
    setFormTanggalSelesai(todayIso);
    setFormAlasan('');
    setFormLampiranUrl('');
    setShowCreateModal(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formPegawaiId) {
      setSubmitState({ status: 'error', message: 'Pilih pegawai terlebih dahulu.' });
      return;
    }
    if (computedDays < 1) {
      setSubmitState({
        status: 'error',
        message: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.',
      });
      return;
    }
    if (!formAlasan.trim()) {
      setSubmitState({ status: 'error', message: 'Alasan permohonan cuti wajib diisi.' });
      return;
    }

    setSubmitState({ status: 'loading', message: 'Mengirim permohonan cuti...' });
    try {
      const res = await fetch('/api/pegawai/cuti', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pegawai_id: Number(formPegawaiId),
          jenis_cuti: formJenisCuti,
          tanggal_mulai: formTanggalMulai,
          tanggal_selesai: formTanggalSelesai,
          alasan: formAlasan.trim(),
          lampiran_url: formLampiranUrl.trim() || null,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setShowCreateModal(false);
        setFormAlasan('');
        setFormLampiranUrl('');
        setSubmitState({
          status: 'success',
          message: json.message || 'Permohonan cuti berhasil diajukan.',
        });
        setReloadKey((k) => k + 1);
      } else {
        setSubmitState({
          status: 'error',
          message: json.message || 'Gagal mengajukan permohonan cuti.',
        });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Terjadi kesalahan koneksi.' });
    }
  };

  const handleDecisionConfirm = async () => {
    if (!decisionTarget) return;
    const target = decisionTarget;
    setDecisionTarget(null);
    setSubmitState({
      status: 'loading',
      message:
        target.mode === 'approve'
          ? 'Menyetujui permohonan cuti...'
          : 'Menolak permohonan cuti...',
    });

    try {
      const res = await fetch(`/api/pegawai/cuti/${target.row.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: target.mode,
          catatan_approval: decisionNote.trim() || null,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setDecisionNote('');
        setSubmitState({
          status: 'success',
          message: json.message || 'Keputusan approval berhasil disimpan.',
        });
        setReloadKey((k) => k + 1);
      } else {
        setSubmitState({
          status: 'error',
          message: json.message || 'Gagal memproses persetujuan cuti.',
        });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Terjadi kesalahan koneksi.' });
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  const startItem = totalItems === 0 ? 0 : (currentPage - 1) * limit + 1;
  const endItem = Math.min(totalItems, currentPage * limit);

  if (forbidden) {
    return (
      <div className="w-full max-w-3xl mx-auto py-12 px-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center flex flex-col items-center gap-3 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <span className="material-icons-round text-3xl">lock</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">Akses Terbatas</h1>
          <p className="text-sm text-slate-500 max-w-md">
            Anda belum memiliki izin akses atau tautan profil pegawai aktif untuk membuka halaman permohonan cuti.
          </p>
          <Link
            href="/pegawai"
            className="mt-2 px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-bold hover:bg-slate-800 transition-colors"
          >
            Kembali
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full overflow-x-hidden flex flex-col gap-6 pb-12">
      <SubmitOverlay
        status={submitState.status}
        message={submitState.message}
        onClose={() => setSubmitState({ status: 'idle', message: '' })}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <Link
            href="/pegawai"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-2"
          >
            <span className="material-icons-round text-[16px]">arrow_back</span>
            Kembali ke Data Pegawai
          </Link>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 leading-tight">
            Permohonan Cuti &amp; Izin
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Pengajuan cuti tahunan, cuti sakit, izin khusus, dan persetujuan HRD.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 transition-colors shrink-0 shadow-xs"
        >
          <span className="material-icons-round text-[18px]">event_available</span>
          Ajukan Cuti
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('daftar')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'daftar'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Daftar Cuti
        </button>
        {canApprove && (
          <button
            type="button"
            onClick={() => setActiveTab('persetujuan')}
            className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors inline-flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'persetujuan'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Persetujuan
            {pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700">
                {pendingCount}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 shadow-xs">
        <div className="relative min-w-0 sm:col-span-2 lg:col-span-1">
          <span className="material-icons-round text-slate-400 text-[18px] absolute left-3 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, ID pegawai, alasan..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
          />
        </div>

        <div className="relative min-w-0">
          <select
            value={filterPegawai}
            onChange={(e) => setFilterPegawai(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
          >
            <option value="">Semua Pegawai</option>
            {pegawaiOptions.map((peg) => (
              <option key={peg.id} value={peg.id}>
                {peg.nama_lengkap} ({peg.id_pegawai})
              </option>
            ))}
          </select>
        </div>

        <div className="relative min-w-0">
          <select
            value={filterSatelit}
            onChange={(e) => setFilterSatelit(e.target.value)}
            disabled={isSatelitLocked}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-slate-400"
          >
            {!isSatelitLocked && <option value="">Semua Satelit</option>}
            {satelitOptions.map((sat) => (
              <option key={sat.id} value={sat.id}>
                {sat.nama_satelit}
              </option>
            ))}
          </select>
        </div>

        {activeTab === 'daftar' ? (
          <div className="relative min-w-0">
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              <option value="">Semua Status</option>
              <option value="Menunggu">Menunggu</option>
              <option value="Disetujui">Disetujui</option>
              <option value="Ditolak">Ditolak</option>
            </select>
          </div>
        ) : (
          <div className="flex items-center px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs font-semibold text-amber-800">
            Menampilkan antrian Menunggu ({pendingCount})
          </div>
        )}
      </div>

      {/* Data Table & Mobile Cards */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        {rows.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center gap-2 text-slate-400">
            <span className="material-icons-round text-4xl text-slate-300">event_busy</span>
            <p className="text-sm font-medium text-slate-500">
              {activeTab === 'persetujuan'
                ? 'Tidak ada permohonan cuti yang menunggu persetujuan.'
                : 'Belum ada data permohonan cuti yang sesuai filter.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-4">Pegawai</th>
                    <th className="py-3.5 px-4">Jenis &amp; Alasan</th>
                    <th className="py-3.5 px-4">Periode Cuti</th>
                    <th className="py-3.5 px-4">Pengaju</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-bold text-slate-900">{r.pegawai_nama}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {r.pegawai_kode} • {r.nama_satelit || '-'}
                        </div>
                        {r.nama_jabatan && (
                          <div className="text-[11px] text-slate-400">{r.nama_jabatan}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top max-w-xs">
                        <JenisCutiBadge jenis={r.jenis_cuti} />
                        <p className="text-slate-700 text-xs mt-1.5 line-clamp-2 break-words">
                          {r.alasan}
                        </p>
                        {r.lampiran_url && (
                          <a
                            href={r.lampiran_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline mt-1"
                          >
                            <span className="material-icons-round text-[13px]">attach_file</span>
                            Lampiran
                          </a>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <div className="font-semibold text-slate-800">
                          {formatTanggalId(r.tanggal_mulai)}
                          {r.tanggal_selesai !== r.tanggal_mulai && (
                            <> – {formatTanggalId(r.tanggal_selesai)}</>
                          )}
                        </div>
                        <span className="inline-block mt-1 px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-[11px] font-bold">
                          {r.jumlah_hari} hari
                        </span>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <div className="text-xs font-medium text-slate-700">
                          {r.diajukan_oleh_nama || '-'}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {formatTanggalId(r.created_at)}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <CutiStatusBadge status={r.status} />
                        {r.catatan_approval && (
                          <p className="text-[11px] text-slate-500 mt-1 max-w-[180px] break-words">
                            Catatan: {r.catatan_approval}
                          </p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        {r.status === 'Menunggu' &&
                        canApprove &&
                        (userData?.is_super_admin ||
                          (r.diajukan_oleh !== userData?.user_id &&
                            r.pegawai_id !== callerPegawai?.id)) ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setDecisionNote('');
                                setDecisionTarget({ row: r, mode: 'approve' });
                              }}
                              className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 transition-colors"
                            >
                              Setujui
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDecisionNote('');
                                setDecisionTarget({ row: r, mode: 'reject' });
                              }}
                              className="px-3 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold hover:bg-rose-100 transition-colors"
                            >
                              Tolak
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {r.disetujui_oleh_nama
                              ? `Oleh: ${r.disetujui_oleh_nama}`
                              : r.status === 'Menunggu' &&
                                  !userData?.is_super_admin &&
                                  (r.diajukan_oleh === userData?.user_id ||
                                    r.pegawai_id === callerPegawai?.id)
                                ? 'Pengajuan Anda'
                                : '-'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards (zero horizontal overflow at 390px) */}
            <div className="md:hidden divide-y divide-slate-100">
              {rows.map((r) => (
                <div key={r.id} className="p-4 flex flex-col gap-2.5 min-w-0">
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 truncate">
                        {r.pegawai_nama}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {r.pegawai_kode} • {r.nama_satelit || '-'}
                      </div>
                    </div>
                    <CutiStatusBadge status={r.status} />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <JenisCutiBadge jenis={r.jenis_cuti} />
                    <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-[11px] font-bold">
                      {r.jumlah_hari} hari
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 bg-slate-50 rounded-lg p-3 space-y-1 min-w-0">
                    <div>
                      <span className="font-semibold text-slate-700">Tanggal: </span>
                      {formatTanggalId(r.tanggal_mulai)}
                      {r.tanggal_selesai !== r.tanggal_mulai &&
                        ` – ${formatTanggalId(r.tanggal_selesai)}`}
                    </div>
                    <div className="break-words">
                      <span className="font-semibold text-slate-700">Alasan: </span>
                      {r.alasan}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Diajukan oleh {r.diajukan_oleh_nama || '-'} • {formatTanggalId(r.created_at)}
                    </div>
                    {r.disetujui_oleh_nama && (
                      <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                        Diproses oleh <span className="font-semibold">{r.disetujui_oleh_nama}</span>
                        {r.catatan_approval ? ` — "${r.catatan_approval}"` : ''}
                      </div>
                    )}
                    {r.lampiran_url && (
                      <a
                        href={r.lampiran_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline pt-1"
                      >
                        <span className="material-icons-round text-[13px]">attach_file</span>
                        Lihat Lampiran
                      </a>
                    )}
                  </div>

                  {r.status === 'Menunggu' &&
                    canApprove &&
                    (userData?.is_super_admin ||
                      (r.diajukan_oleh !== userData?.user_id &&
                        r.pegawai_id !== callerPegawai?.id)) && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDecisionNote('');
                          setDecisionTarget({ row: r, mode: 'approve' });
                        }}
                        className="flex-1 py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700"
                      >
                        Setujui
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDecisionNote('');
                          setDecisionTarget({ row: r, mode: 'reject' });
                        }}
                        className="flex-1 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold hover:bg-rose-100"
                      >
                        Tolak
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            Menampilkan {startItem}–{endItem} dari {totalItems} permohonan
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600 disabled:opacity-40 hover:bg-slate-50"
            >
              Sebelumnya
            </button>
            <span className="font-semibold text-slate-700">
              Hal {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600 disabled:opacity-40 hover:bg-slate-50"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateSubmit}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Formulir Pengajuan Cuti</h2>
                <p className="text-xs text-slate-500">
                  Isi detail jadwal dan alasan permohonan cuti atau izin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <span className="material-icons-round">close</span>
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Pegawai <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={formPegawaiId}
                  disabled={!canSelectAnyPegawai && Boolean(callerPegawai)}
                  onChange={(e) => setFormPegawaiId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 disabled:bg-slate-100 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-slate-400"
                >
                  <option value="">Pilih Pegawai Aktif</option>
                  {pegawaiOptions.map((peg) => (
                    <option key={peg.id} value={peg.id}>
                      {peg.nama_lengkap} ({peg.id_pegawai})
                      {peg.nama_satelit ? ` — ${peg.nama_satelit}` : ''}
                    </option>
                  ))}
                </select>
                {callerPegawai && !canSelectAnyPegawai && (
                  <p className="text-[11px] text-slate-500">
                    Otomatis memilih akun pegawai Anda ({callerPegawai.nama_lengkap}).
                  </p>
                )}
                {callerPegawai && canSelectAnyPegawai && !hasPegawaiApproval && (
                  <p className="text-[11px] text-slate-500">
                    Default ke akun pegawai Anda ({callerPegawai.nama_lengkap}), dapat diubah bila mengajukan untuk pegawai lain.
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Jenis Cuti / Izin <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={formJenisCuti}
                  onChange={(e) => setFormJenisCuti(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
                >
                  {JENIS_CUTI_OPTIONS.map((jenis) => (
                    <option key={jenis} value={jenis}>
                      {jenis}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Tanggal Mulai <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formTanggalMulai}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setFormTanggalMulai(nextStart);
                      if (formTanggalSelesai && nextStart > formTanggalSelesai) {
                        setFormTanggalSelesai(nextStart);
                      }
                    }}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Tanggal Selesai <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    min={formTanggalMulai}
                    value={formTanggalSelesai}
                    onChange={(e) => setFormTanggalSelesai(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
                  />
                </div>
              </div>

              <div
                className={`px-3.5 py-2.5 rounded-lg border flex items-center justify-between text-xs font-semibold ${
                  computedDays > 0
                    ? 'bg-blue-50/70 border-blue-200 text-blue-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                <span>Total Durasi Cuti (Inklusif)</span>
                <span className="text-sm font-black">
                  {computedDays > 0 ? `${computedDays} Hari` : 'Rentang tanggal tidak valid'}
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Alasan Permohonan <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={formAlasan}
                  onChange={(e) => setFormAlasan(e.target.value)}
                  placeholder="Jelaskan keperluan cuti/izin dan PIC pengganti selama cuti jika ada..."
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Tautan Lampiran / Surat Keterangan (Opsional)
                </label>
                <input
                  type="url"
                  value={formLampiranUrl}
                  onChange={(e) => setFormLampiranUrl(e.target.value)}
                  placeholder="https://... (contoh: link Google Drive surat dokter)"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
                />
              </div>
            </div>

            <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-200/70"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={computedDays < 1}
                className="px-5 py-2 bg-slate-900 text-white rounded-lg text-sm font-bold hover:bg-slate-800 disabled:opacity-40"
              >
                Kirim Pengajuan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Decision Modal */}
      {decisionTarget && (
        <div className="fixed inset-0 z-[260] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                {decisionTarget.mode === 'approve'
                  ? 'Setujui Permohonan Cuti'
                  : 'Tolak Permohonan Cuti'}
              </h3>
              <button
                type="button"
                onClick={() => setDecisionTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <span className="material-icons-round text-[18px]">close</span>
              </button>
            </div>

            <div className="p-5 flex flex-col gap-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1">
                <div className="font-bold text-sm text-slate-900">
                  {decisionTarget.row.pegawai_nama} ({decisionTarget.row.pegawai_kode})
                </div>
                <div className="text-slate-600">
                  <span className="font-semibold">{decisionTarget.row.jenis_cuti}</span> •{' '}
                  {formatTanggalId(decisionTarget.row.tanggal_mulai)}
                  {decisionTarget.row.tanggal_selesai !== decisionTarget.row.tanggal_mulai &&
                    ` – ${formatTanggalId(decisionTarget.row.tanggal_selesai)}`}{' '}
                  ({decisionTarget.row.jumlah_hari} hari)
                </div>
                <div className="text-slate-500 pt-1 break-words">
                  Alasan: {decisionTarget.row.alasan}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Catatan Persetujuan / Penolakan (opsional)
                </label>
                <textarea
                  rows={3}
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  placeholder={
                    decisionTarget.mode === 'approve'
                      ? 'Tambahkan catatan approval jika diperlukan...'
                      : 'Jelaskan alasan penolakan permohonan cuti...'
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDecisionTarget(null)}
                className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-200/70"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDecisionConfirm}
                className={`px-4 py-2 rounded-lg text-sm font-bold text-white ${
                  decisionTarget.mode === 'approve'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {decisionTarget.mode === 'approve' ? 'Ya, Setujui' : 'Ya, Tolak'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
