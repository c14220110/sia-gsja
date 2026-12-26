'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { useActiveSatelit } from '@/lib/activeSatelit';
import {
  METODE_PEMBAYARAN_OPTIONS,
  type DpRow,
  type DpStatus,
  type DpUpsertInput,
  type PembelianDefaults,
  type PembelianListMeta,
} from '@/components/pembelian/pembelianTypes';

interface AuthState {
  user_id: number;
  satelit_id: number;
  is_super_admin: boolean;
  permissions: string[];
}

interface CoaOption {
  id: number;
  kode_akun: string;
  nama_akun: string;
  grup_laporan?: string | null;
}

interface OpenPoOption {
  id: number;
  nomor_po: string;
  vendor_id: number;
  nama_vendor: string;
  satelit_id: number;
  nama_satelit: string | null;
  tanggal_po: string;
  status: string;
  total_po: number | string;
  total_dp: number | string;
}

interface DpFormState {
  id: number;
  po_id: string;
  tanggal_dokumen: string;
  tanggal_bayar: string;
  kas_bank_coa_id: string;
  dp_coa_id: string;
  metode_pembayaran: string;
  bank_ref_no: string;
  nominal_dp: string;
  bukti_transfer_url: string;
  catatan: string;
}

const PAGE_LIMIT = 20;

const DP_STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: 'Semua Status' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'MENUNGGU_KONFIRMASI', label: 'Menunggu Konfirmasi' },
  { value: 'DIKONFIRMASI', label: 'Dikonfirmasi' },
  { value: 'SEBAGIAN_DIPERHITUNGKAN', label: 'Sebagian Diperhitungkan' },
  { value: 'DIPERHITUNGKAN', label: 'Diperhitungkan' },
  { value: 'BATAL', label: 'Batal' },
];

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function toNum(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function formatRupiah(val: number | string | null | undefined): string {
  const n = toNum(val);
  return `Rp ${n.toLocaleString('id-ID', { maximumFractionDigits: 0 })}`;
}

function formatDate(val: string | null | undefined): string {
  if (!val) return '-';
  const d = val.slice(0, 10);
  const parts = d.split('-');
  if (parts.length !== 3) return d;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getDpStatusBadge(status: DpStatus): { label: string; className: string } {
  switch (status) {
    case 'DRAFT':
      return { label: 'DRAFT', className: 'bg-slate-100 text-slate-700 border border-slate-200' };
    case 'MENUNGGU_KONFIRMASI':
      return { label: 'MENUNGGU KONFIRMASI', className: 'bg-amber-100 text-amber-800 border border-amber-200' };
    case 'DIKONFIRMASI':
      return { label: 'DIKONFIRMASI', className: 'bg-emerald-100 text-emerald-800 border border-emerald-200' };
    case 'SEBAGIAN_DIPERHITUNGKAN':
      return { label: 'SEBAGIAN ALOKASI', className: 'bg-sky-100 text-sky-800 border border-sky-200' };
    case 'DIPERHITUNGKAN':
      return { label: 'DIPERHITUNGKAN', className: 'bg-violet-100 text-violet-800 border border-violet-200' };
    case 'BATAL':
      return { label: 'BATAL', className: 'bg-rose-100 text-rose-700 border border-rose-200' };
    default:
      return { label: status, className: 'bg-slate-100 text-slate-700 border border-slate-200' };
  }
}

function makeEmptyForm(defaultDpCoaId: string): DpFormState {
  const today = todayStr();
  return {
    id: 0,
    po_id: '',
    tanggal_dokumen: today,
    tanggal_bayar: today,
    kas_bank_coa_id: '',
    dp_coa_id: defaultDpCoaId,
    metode_pembayaran: 'Transfer Bank',
    bank_ref_no: '',
    nominal_dp: '',
    bukti_transfer_url: '',
    catatan: '',
  };
}

export default function UangMukaPembelianPage() {
  const { activeSatelitId } = useActiveSatelit();

  const [auth, setAuth] = useState<AuthState | null>(null);
  const [rows, setRows] = useState<DpRow[]>([]);
  const [meta, setMeta] = useState<PembelianListMeta>({ total: 0, limit: PAGE_LIMIT, offset: 0, summary: {} });
  const [loading, setLoading] = useState(true);

  const [openPos, setOpenPos] = useState<OpenPoOption[]>([]);
  const [coaKas, setCoaKas] = useState<CoaOption[]>([]);
  const [coaDetail, setCoaDetail] = useState<CoaOption[]>([]);
  const [defaults, setDefaults] = useState<PembelianDefaults | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [offset, setOffset] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<DpFormState>(() => makeEmptyForm(''));
  const [editingRow, setEditingRow] = useState<DpRow | null>(null);
  const [uploading, setUploading] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<DpRow | null>(null);

  const [submitState, setSubmitState] = useState<{
    status: 'idle' | 'loading' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    variant: 'primary' | 'danger';
    confirmText: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    variant: 'primary',
    confirmText: 'Konfirmasi',
    onConfirm: () => {},
  });

  const canManage = useMemo(
    () => Boolean(auth?.is_super_admin || auth?.permissions.includes('pembelian_manage')),
    [auth]
  );
  const canCreate = useMemo(
    () => Boolean(canManage || auth?.permissions.includes('pembelian_create')),
    [auth, canManage]
  );

  const effectiveSatelitId = useMemo(() => {
    if (auth?.is_super_admin && activeSatelitId) return activeSatelitId;
    if (activeSatelitId && auth?.permissions.includes('pembelian_manage')) return activeSatelitId;
    return '';
  }, [auth, activeSatelitId]);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setAuth({
          user_id: Number(data.user_id || 0),
          satelit_id: Number(data.satelit_id || 0),
          is_super_admin: Boolean(data.is_super_admin),
          permissions: Array.isArray(data.permissions) ? data.permissions : [],
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadRefs = async () => {
      try {
        const satQs = effectiveSatelitId ? `&satelit_id=${encodeURIComponent(effectiveSatelitId)}` : '';
        const [poRes, kasRes, coaRes, defRes] = await Promise.all([
          fetch(`/api/pembelian/options?type=open_po${satQs}`),
          fetch('/api/pembelian/options?type=coa_kas'),
          fetch('/api/pembelian/options?type=coa_detail'),
          fetch('/api/pembelian/options?type=defaults'),
        ]);
        const [poJson, kasJson, coaJson, defJson] = await Promise.all([
          poRes.json(),
          kasRes.json(),
          coaRes.json(),
          defRes.json(),
        ]);
        if (!active) return;
        if (poJson.success && Array.isArray(poJson.data)) setOpenPos(poJson.data);
        if (kasJson.success && Array.isArray(kasJson.data)) setCoaKas(kasJson.data);
        if (coaJson.success && Array.isArray(coaJson.data)) setCoaDetail(coaJson.data);
        if (defJson.success && defJson.data) setDefaults(defJson.data as PembelianDefaults);
      } catch (e) {
        console.error('[UangMukaPembelian] loadRefs error:', e);
      }
    };
    loadRefs();
    return () => {
      active = false;
    };
  }, [effectiveSatelitId]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('limit', String(PAGE_LIMIT));
      qs.set('offset', String(offset));
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (startDate) qs.set('start_date', startDate);
      if (endDate) qs.set('end_date', endDate);
      if (effectiveSatelitId) qs.set('satelit_id', effectiveSatelitId);

      const res = await fetch(`/api/pembelian/dp?${qs.toString()}`);
      const json = await res.json();
      if (json.success) {
        setRows(Array.isArray(json.data) ? json.data : []);
        setMeta(json.meta || { total: 0, limit: PAGE_LIMIT, offset, summary: {} });
      }
    } catch (e) {
      console.error('[UangMukaPembelian] loadList error:', e);
    } finally {
      setLoading(false);
    }
  }, [offset, search, statusFilter, startDate, endDate, effectiveSatelitId]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    setOffset(0);
  }, [search, statusFilter, startDate, endDate, effectiveSatelitId]);

  const selectedPo = useMemo(() => {
    if (!form.po_id) return null;
    const found = openPos.find((p) => String(p.id) === String(form.po_id));
    if (found) return found;
    if (editingRow && String(editingRow.po_id) === String(form.po_id)) {
      return {
        id: editingRow.po_id,
        nomor_po: editingRow.nomor_po || `PO #${editingRow.po_id}`,
        vendor_id: editingRow.vendor_id,
        nama_vendor: editingRow.nama_vendor || '-',
        satelit_id: editingRow.satelit_id,
        nama_satelit: editingRow.nama_satelit || null,
        tanggal_po: editingRow.tanggal_dokumen,
        status: 'DIPESAN',
        total_po: editingRow.total_po || 0,
        total_dp: editingRow.po_total_dp || 0,
      };
    }
    return null;
  }, [form.po_id, openPos, editingRow]);

  const poTotal = toNum(selectedPo?.total_po);
  const poPreviousDp = useMemo(() => {
    if (!selectedPo) return 0;
    const base = toNum(selectedPo.total_dp);
    return Math.max(0, base);
  }, [selectedPo]);
  const sisaPlafon = Math.max(0, poTotal - poPreviousDp);
  const nominalInput = Math.max(0, toNum(form.nominal_dp));
  const pctOfPo = poTotal > 0 ? (nominalInput / poTotal) * 100 : 0;
  const exceedsPlafon = Boolean(selectedPo && nominalInput > sisaPlafon + 0.01);

  const summary = meta.summary || {};

  const poSelectOptions = useMemo(
    () =>
      openPos.map((p) => ({
        value: p.id,
        label: `${p.nomor_po} — ${p.nama_vendor}`,
        sublabel: `Total PO: ${formatRupiah(p.total_po)} · DP Sebelumnya: ${formatRupiah(p.total_dp)} · ${p.status}`,
      })),
    [openPos]
  );

  const kasSelectOptions = useMemo(
    () =>
      coaKas.map((c) => ({
        value: c.id,
        label: `${c.kode_akun} - ${c.nama_akun}`,
      })),
    [coaKas]
  );

  const coaDetailOptions = useMemo(
    () =>
      coaDetail.map((c) => ({
        value: c.id,
        label: `${c.kode_akun} - ${c.nama_akun}`,
        sublabel: c.grup_laporan || undefined,
      })),
    [coaDetail]
  );

  const openCreate = () => {
    setEditingRow(null);
    setForm(makeEmptyForm(defaults?.dp_coa_id ? String(defaults.dp_coa_id) : ''));
    setModalOpen(true);
  };

  const openEdit = async (row: DpRow) => {
    if (row.status !== 'DRAFT') {
      openDetail(row);
      return;
    }
    setEditingRow(row);
    setForm({
      id: row.id,
      po_id: String(row.po_id),
      tanggal_dokumen: row.tanggal_dokumen?.slice(0, 10) || todayStr(),
      tanggal_bayar: row.tanggal_bayar?.slice(0, 10) || row.tanggal_dokumen?.slice(0, 10) || todayStr(),
      kas_bank_coa_id: String(row.kas_bank_coa_id || ''),
      dp_coa_id: String(row.dp_coa_id || defaults?.dp_coa_id || ''),
      metode_pembayaran: row.metode_pembayaran || 'Transfer Bank',
      bank_ref_no: row.bank_ref_no || '',
      nominal_dp: String(toNum(row.nominal_dp)),
      bukti_transfer_url: row.bukti_transfer_url || '',
      catatan: row.catatan || '',
    });
    setDetailOpen(false);
    setModalOpen(true);
  };

  const openDetail = async (row: DpRow) => {
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/pembelian/dp/${row.id}`);
      const json = await res.json();
      setDetailData(json.success ? (json.data as DpRow) : row);
    } catch {
      setDetailData(row);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleFileUpload = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('bucket', 'bukti-bayar');
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok || !json.success || !json.url) {
        throw new Error(json.message || 'Gagal mengunggah bukti transfer');
      }
      setForm((prev) => ({ ...prev, bukti_transfer_url: String(json.url) }));
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengunggah file',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.po_id) {
      setSubmitState({ status: 'error', message: 'Purchase Order referensi wajib dipilih.' });
      return;
    }
    if (!form.kas_bank_coa_id) {
      setSubmitState({ status: 'error', message: 'Akun Kas/Bank wajib dipilih.' });
      return;
    }
    if (nominalInput <= 0) {
      setSubmitState({ status: 'error', message: 'Nominal DP harus lebih dari 0.' });
      return;
    }
    if (exceedsPlafon) {
      setSubmitState({
        status: 'error',
        message: `Nominal DP (${formatRupiah(nominalInput)}) melebihi sisa plafon PO (${formatRupiah(sisaPlafon)}).`,
      });
      return;
    }

    const payload: DpUpsertInput = {
      po_id: Number(form.po_id),
      tanggal_dokumen: form.tanggal_dokumen,
      tanggal_bayar: form.tanggal_bayar || form.tanggal_dokumen,
      kas_bank_coa_id: Number(form.kas_bank_coa_id),
      dp_coa_id: form.dp_coa_id ? Number(form.dp_coa_id) : null,
      metode_pembayaran: form.metode_pembayaran || 'Transfer Bank',
      bank_ref_no: form.bank_ref_no.trim() || null,
      nominal_dp: nominalInput,
      bukti_transfer_url: form.bukti_transfer_url.trim() || null,
      catatan: form.catatan.trim() || null,
    };

    setSubmitState({ status: 'loading', message: form.id ? 'Memperbarui draft DP...' : 'Menyimpan draft DP...' });
    try {
      const url = form.id ? `/api/pembelian/dp/${form.id}` : '/api/pembelian/dp';
      const method = form.id ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Gagal menyimpan DP');
      setSubmitState({ status: 'success', message: json.message || 'DP berhasil disimpan' });
      setModalOpen(false);
      loadList();
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan DP',
      });
    }
  };

  const handleAction = (row: DpRow, action: 'submit' | 'confirm' | 'cancel') => {
    const config = {
      submit: {
        title: 'Ajukan Uang Muka (DP)?',
        message: `Dokumen ${row.nomor_dp} sebesar ${formatRupiah(row.nominal_dp)} akan diajukan untuk konfirmasi & posting jurnal.`,
        confirmText: 'Ya, Ajukan',
        variant: 'primary' as const,
        loadingMsg: 'Mengajukan DP...',
      },
      confirm: {
        title: 'Konfirmasi & Posting Jurnal DP?',
        message: `DP ${row.nomor_dp} sebesar ${formatRupiah(row.nominal_dp)} akan memposting jurnal (Dr Uang Muka / Cr Kas-Bank) dan tidak dapat diubah lagi.`,
        confirmText: 'Konfirmasi & Posting',
        variant: 'primary' as const,
        loadingMsg: 'Mengonfirmasi & memposting jurnal DP...',
      },
      cancel: {
        title: 'Batalkan Dokumen DP?',
        message: `Dokumen ${row.nomor_dp} akan ditandai BATAL dan plafon PO akan dikembalikan.`,
        confirmText: 'Ya, Batalkan',
        variant: 'danger' as const,
        loadingMsg: 'Membatalkan DP...',
      },
    }[action];

    setConfirmState({
      isOpen: true,
      title: config.title,
      message: config.message,
      variant: config.variant,
      confirmText: config.confirmText,
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: config.loadingMsg });
        try {
          const res = await fetch(`/api/pembelian/dp/${row.id}/confirm`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action }),
          });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.message || 'Gagal memproses aksi DP');
          setSubmitState({ status: 'success', message: json.message || 'Status DP berhasil diperbarui' });
          setDetailOpen(false);
          loadList();
        } catch (err: unknown) {
          setSubmitState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Gagal memproses aksi DP',
          });
        }
      },
    });
  };

  const handleDelete = (row: DpRow) => {
    setConfirmState({
      isOpen: true,
      title: 'Hapus Draft DP?',
      message: `Draft ${row.nomor_dp} akan dihapus permanen.`,
      variant: 'danger',
      confirmText: 'Hapus Draft',
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Menghapus draft DP...' });
        try {
          const res = await fetch(`/api/pembelian/dp/${row.id}`, { method: 'DELETE' });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.message || 'Gagal menghapus draft DP');
          setSubmitState({ status: 'success', message: json.message || 'Draft DP dihapus' });
          setDetailOpen(false);
          loadList();
        } catch (err: unknown) {
          setSubmitState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Gagal menghapus draft DP',
          });
        }
      },
    });
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-5">
      <SubmitOverlay
        status={submitState.status}
        message={submitState.message}
        onClose={() => setSubmitState({ status: 'idle', message: '' })}
      />
      <AlertModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        variant={confirmState.variant}
        confirmText={confirmState.confirmText}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((p) => ({ ...p, isOpen: false }))}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Wallet className="w-6 h-6 text-[#3B1F3D]" />
            <span>Uang Muka Pembelian (DP)</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Catat pembayaran uang muka atas Purchase Order, konfirmasi jurnal otomatis, dan pantau saldo alokasi
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Buat Uang Muka (DP)
          </button>
        )}
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Total DP Tercatat</div>
            <div className="text-xl font-extrabold text-slate-900 mt-1">{formatRupiah(summary.total_nominal_dp)}</div>
            <div className="text-[11px] text-slate-400">{toNum(summary.total_count)} dokumen DP</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#3B1F3D] flex items-center justify-center shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wide">Menunggu Konfirmasi</div>
            <div className="text-2xl font-extrabold text-amber-700 mt-1">{toNum(summary.waiting_count)}</div>
            <div className="text-[11px] text-amber-600">Perlu verifikasi &amp; posting</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">Dikonfirmasi</div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">{toNum(summary.confirmed_count)}</div>
            <div className="text-[11px] text-emerald-600">Siap dialokasikan ke faktur</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-violet-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-violet-700 uppercase tracking-wide">Diperhitungkan</div>
            <div className="text-2xl font-extrabold text-violet-700 mt-1">{toNum(summary.allocated_count)}</div>
            <div className="text-[11px] text-violet-600">Sebagian / penuh ke faktur</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters & Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari No. DP, No. PO, atau Vendor..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-[#3B1F3D]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 px-2.5 rounded-xl border border-slate-200 text-xs text-slate-700 bg-white"
              title="Tanggal mulai"
            />
            <span className="text-xs text-slate-400">s/d</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 px-2.5 rounded-xl border border-slate-200 text-xs text-slate-700 bg-white"
              title="Tanggal akhir"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
            >
              {DP_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs min-w-[920px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-3">ID DP</th>
                <th className="py-3 px-3">PO Ref</th>
                <th className="py-3 px-3">Tanggal</th>
                <th className="py-3 px-3">Vendor</th>
                <th className="py-3 px-3">Kas/Bank</th>
                <th className="py-3 px-3 text-right">Nominal DP</th>
                <th className="py-3 px-3 text-center">% dari PO</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Memuat data uang muka...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Belum ada dokumen uang muka pembelian yang cocok.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const badge = getDpStatusBadge(row.status);
                  const rowPct = toNum(row.total_po) > 0 ? Math.min(100, (toNum(row.nominal_dp) / toNum(row.total_po)) * 100) : 0;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-mono font-bold text-[#3B1F3D] whitespace-nowrap">
                        <button type="button" onClick={() => openDetail(row)} className="hover:underline cursor-pointer">
                          {row.nomor_dp}
                        </button>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {row.nomor_po || `PO #${row.po_id}`}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{formatDate(row.tanggal_dokumen)}</td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">{row.nama_vendor || '-'}</div>
                        {row.nama_satelit && <div className="text-[11px] text-slate-400">{row.nama_satelit}</div>}
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        <div className="font-medium text-slate-800">{row.kas_bank_kode || '-'}</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[160px]">{row.kas_bank_nama || ''}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        <div>{formatRupiah(row.nominal_dp)}</div>
                        {toNum(row.nominal_teralokasi) > 0 && (
                          <div className="text-[10px] font-sans font-normal text-sky-700">
                            Teralokasi: {formatRupiah(row.nominal_teralokasi)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1 w-20">
                          <span className="text-[11px] font-bold text-slate-700">{rowPct.toFixed(1)}%</span>
                          <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                            <div className="h-full bg-[#3B1F3D] rounded-full" style={{ width: `${rowPct}%` }} />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${badge.className}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetail(row)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="Detail"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canCreate && row.status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                              title="Edit Draft"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canCreate && row.status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => handleAction(row, 'submit')}
                              className="p-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 cursor-pointer"
                              title="Ajukan DP"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canManage && ['DRAFT', 'MENUNGGU_KONFIRMASI'].includes(row.status) && (
                            <button
                              type="button"
                              onClick={() => handleAction(row, 'confirm')}
                              className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              title="Konfirmasi & Posting Jurnal"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canCreate && row.status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => handleDelete(row)}
                              className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Hapus Draft"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Menampilkan {rows.length === 0 ? 0 : offset + 1}–{Math.min(offset + rows.length, meta.total)} dari{' '}
            <strong className="text-slate-800">{meta.total}</strong> dokumen
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset <= 0}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_LIMIT))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold disabled:opacity-40 cursor-pointer"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={offset + PAGE_LIMIT >= meta.total}
              onClick={() => setOffset((o) => o + PAGE_LIMIT)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold disabled:opacity-40 cursor-pointer"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-4xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#3B1F3D]/10 text-[#3B1F3D] flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    {form.id ? `Edit Draft ${editingRow?.nomor_dp || ''}` : 'Buat Uang Muka Pembelian (DP)'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Pilih PO referensi, akun kas/bank, dan nominal uang muka sesuai sisa plafon PO
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto flex flex-col text-xs">
              <div className="p-4 sm:p-5 space-y-4 flex-1">
                {/* PO Reference */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                    1. Referensi Purchase Order
                  </h4>
                  <SearchableSelect
                    options={poSelectOptions}
                    value={form.po_id}
                    onChange={(val) => setForm((p) => ({ ...p, po_id: val }))}
                    placeholder="-- Pilih Purchase Order (Open PO) --"
                    searchPlaceholder="Cari nomor PO atau nama vendor..."
                    disabled={Boolean(form.id)}
                  />
                  {selectedPo && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-[10px] font-bold text-slate-400 uppercase">Vendor</div>
                        <div className="font-bold text-slate-800 truncate mt-0.5">{selectedPo.nama_vendor}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-[10px] font-bold text-slate-400 uppercase">Total PO</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">{formatRupiah(poTotal)}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                        <div className="text-[10px] font-bold text-amber-700 uppercase">DP Sebelumnya</div>
                        <div className="font-mono font-bold text-amber-800 mt-0.5">{formatRupiah(poPreviousDp)}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                        <div className="text-[10px] font-bold text-emerald-700 uppercase">Sisa Plafon DP</div>
                        <div className="font-mono font-bold text-emerald-800 mt-0.5">{formatRupiah(sisaPlafon)}</div>
                      </div>
                    </div>
                  )}
                </section>

                {/* Payment Details */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                    2. Detail Pembayaran &amp; Akun
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Tanggal Dokumen <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={form.tanggal_dokumen}
                        onChange={(e) => setForm((p) => ({ ...p, tanggal_dokumen: e.target.value }))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Tanggal Bayar</label>
                      <input
                        type="date"
                        value={form.tanggal_bayar}
                        onChange={(e) => setForm((p) => ({ ...p, tanggal_bayar: e.target.value }))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Akun Kas / Bank <span className="text-rose-500">*</span>
                      </label>
                      <SearchableSelect
                        options={kasSelectOptions}
                        value={form.kas_bank_coa_id}
                        onChange={(val) => setForm((p) => ({ ...p, kas_bank_coa_id: val }))}
                        placeholder="-- Pilih Kas / Bank --"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Akun Uang Muka (Default 11601)
                      </label>
                      <SearchableSelect
                        options={coaDetailOptions}
                        value={form.dp_coa_id}
                        onChange={(val) => setForm((p) => ({ ...p, dp_coa_id: val }))}
                        placeholder="-- Pilih Akun DP --"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Metode Pembayaran</label>
                      <select
                        value={form.metode_pembayaran}
                        onChange={(e) => setForm((p) => ({ ...p, metode_pembayaran: e.target.value }))}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                      >
                        {METODE_PEMBAYARAN_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">No. Referensi Bank</label>
                      <input
                        type="text"
                        value={form.bank_ref_no}
                        onChange={(e) => setForm((p) => ({ ...p, bank_ref_no: e.target.value }))}
                        placeholder="No. transaksi / giro / VA"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
                      />
                    </div>
                  </div>
                </section>

                {/* Nominal DP & Proof */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      3. Nominal DP &amp; Bukti Transfer
                    </h4>
                    {selectedPo && sisaPlafon > 0 && (
                      <div className="flex items-center gap-1.5">
                        {[25, 30, 50, 100].map((pct) => {
                          const target = Math.min(sisaPlafon, Math.round((poTotal * pct) / 100));
                          return (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => setForm((p) => ({ ...p, nominal_dp: String(target) }))}
                              className="px-2 py-1 rounded-md bg-slate-100 hover:bg-[#3B1F3D] hover:text-white text-[10px] font-bold text-slate-700 transition-colors cursor-pointer"
                            >
                              {pct}%
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Nominal DP <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-slate-400 font-bold">Rp</span>
                      <input
                        type="number"
                        required
                        min={1}
                        step="any"
                        value={form.nominal_dp}
                        onChange={(e) => setForm((p) => ({ ...p, nominal_dp: e.target.value }))}
                        placeholder="0"
                        className={`w-full h-10 pl-9 pr-3 rounded-lg border font-mono font-bold text-sm outline-none focus:ring-2 ${
                          exceedsPlafon
                            ? 'border-rose-400 focus:ring-rose-300 bg-rose-50 text-rose-800'
                            : 'border-slate-300 focus:ring-[#3B1F3D]'
                        }`}
                      />
                    </div>
                    {selectedPo && (
                      <div className="mt-2 space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={exceedsPlafon ? 'text-rose-600 font-bold' : 'text-slate-500'}>
                            {exceedsPlafon
                              ? `Melebihi sisa plafon PO (${formatRupiah(sisaPlafon)})!`
                              : `${pctOfPo.toFixed(1)}% dari Total PO`}
                          </span>
                          <span className="font-mono text-slate-600">Maks: {formatRupiah(sisaPlafon)}</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              exceedsPlafon ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.min(100, pctOfPo)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">URL Bukti Transfer</label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={form.bukti_transfer_url}
                        onChange={(e) => setForm((p) => ({ ...p, bukti_transfer_url: e.target.value }))}
                        placeholder="https://... atau unggah file di samping"
                        className="flex-1 h-9 px-3 rounded-lg border border-slate-300"
                      />
                      <label className="h-9 px-3 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploading ? 'Mengunggah...' : 'Upload'}</span>
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          className="hidden"
                          disabled={uploading}
                          onChange={(e) => handleFileUpload(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Catatan</label>
                    <textarea
                      rows={2}
                      value={form.catatan}
                      onChange={(e) => setForm((p) => ({ ...p, catatan: e.target.value }))}
                      placeholder="Keterangan tambahan mengenai pembayaran uang muka..."
                      className="w-full p-2.5 rounded-lg border border-slate-300"
                    />
                  </div>
                </section>
              </div>

              {/* Sticky Dark Footer */}
              <div className="sticky bottom-0 px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex flex-wrap items-center gap-4 text-[11px]">
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Total PO</div>
                    <div className="font-mono font-bold text-sm">{formatRupiah(poTotal)}</div>
                  </div>
                  <div className="w-px h-7 bg-slate-700 hidden sm:block" />
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Total DP</div>
                    <div className="font-mono font-bold text-sm text-emerald-400">{formatRupiah(nominalInput)}</div>
                  </div>
                  <div className="w-px h-7 bg-slate-700 hidden sm:block" />
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Sisa</div>
                    <div className={`font-mono font-bold text-sm ${exceedsPlafon ? 'text-rose-400' : 'text-sky-300'}`}>
                      {formatRupiah(Math.max(0, sisaPlafon - nominalInput))}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={exceedsPlafon || uploading}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{form.id ? 'Simpan Perubahan' : 'Simpan Draft'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail / Workflow Modal */}
      {detailOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-3xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {detailData?.nomor_dp || 'Detail Uang Muka'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {detailData ? `PO ${detailData.nomor_po || '-'} · ${detailData.nama_vendor || '-'}` : 'Memuat...'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {detailLoading || !detailData ? (
                <div className="py-10 text-center text-slate-400">Memuat detail DP...</div>
              ) : (
                <>
                  <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Status</div>
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          getDpStatusBadge(detailData.status).className
                        }`}
                      >
                        {getDpStatusBadge(detailData.status).label}
                      </span>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Tanggal Dokumen</div>
                      <div className="font-semibold text-slate-800 mt-1">{formatDate(detailData.tanggal_dokumen)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Tanggal Bayar</div>
                      <div className="font-semibold text-slate-800 mt-1">{formatDate(detailData.tanggal_bayar)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Nominal DP</div>
                      <div className="font-mono font-extrabold text-slate-900 text-sm mt-1">
                        {formatRupiah(detailData.nominal_dp)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Teralokasi</div>
                      <div className="font-mono font-bold text-sky-700 mt-1">
                        {formatRupiah(detailData.nominal_teralokasi)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Sisa DP</div>
                      <div className="font-mono font-bold text-emerald-700 mt-1">
                        {formatRupiah(toNum(detailData.nominal_dp) - toNum(detailData.nominal_teralokasi))}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Kas / Bank</div>
                      <div className="font-semibold text-slate-800 mt-1">
                        {detailData.kas_bank_kode} - {detailData.kas_bank_nama}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Akun DP</div>
                      <div className="font-semibold text-slate-800 mt-1">
                        {detailData.dp_coa_kode} - {detailData.dp_coa_nama}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Ref Jurnal</div>
                      <div className="font-mono font-bold text-[#3B1F3D] mt-1">
                        {detailData.jurnal_nomor_referensi || '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Metode / Ref Bank</div>
                      <div className="font-semibold text-slate-800 mt-1">
                        {detailData.metode_pembayaran} {detailData.bank_ref_no ? `· ${detailData.bank_ref_no}` : ''}
                      </div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Bukti Transfer</div>
                      {detailData.bukti_transfer_url ? (
                        <a
                          href={detailData.bukti_transfer_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-700 font-semibold hover:underline mt-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Lihat Bukti Transfer
                        </a>
                      ) : (
                        <div className="text-slate-400 mt-1">-</div>
                      )}
                    </div>
                    {detailData.catatan && (
                      <div className="col-span-2 sm:col-span-3">
                        <div className="text-[10px] font-bold text-slate-400 uppercase">Catatan</div>
                        <div className="text-slate-700 mt-1 whitespace-pre-line">{detailData.catatan}</div>
                      </div>
                    )}
                  </div>

                  {detailData.audit_logs && detailData.audit_logs.length > 0 && (
                    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                      <h4 className="font-extrabold text-[11px] text-slate-800 uppercase">Riwayat Aktivitas</h4>
                      <div className="divide-y divide-slate-100">
                        {detailData.audit_logs.map((log) => (
                          <div key={log.id} className="py-2 flex items-start justify-between gap-2">
                            <div>
                              <span className="font-bold text-slate-800">{log.aksi}</span>
                              {log.keterangan && <span className="text-slate-600"> — {log.keterangan}</span>}
                              <div className="text-[10px] text-slate-400">Oleh: {log.user_name || '-'}</div>
                            </div>
                            <span className="text-[10px] text-slate-400 whitespace-nowrap">
                              {new Date(log.created_at).toLocaleString('id-ID')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {detailData && (
              <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setDetailOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 font-bold text-xs cursor-pointer"
                >
                  Tutup
                </button>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {canCreate && ['DRAFT', 'MENUNGGU_KONFIRMASI'].includes(detailData.status) && (
                    <button
                      type="button"
                      onClick={() => handleAction(detailData, 'cancel')}
                      className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" /> Batalkan
                    </button>
                  )}
                  {canCreate && detailData.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => openEdit(detailData)}
                      className="px-3 py-2 rounded-xl border border-slate-600 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit Draft
                    </button>
                  )}
                  {canCreate && detailData.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => handleAction(detailData, 'submit')}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" /> Ajukan
                    </button>
                  )}
                  {canManage && ['DRAFT', 'MENUNGGU_KONFIRMASI'].includes(detailData.status) && (
                    <button
                      type="button"
                      onClick={() => handleAction(detailData, 'confirm')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Konfirmasi &amp; Posting Jurnal
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
