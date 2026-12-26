'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Banknote,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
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
  type PembayaranHeaderRow,
  type PembayaranStatus,
  type PembayaranUpsertInput,
  type PembelianDefaults,
  type PembelianListMeta,
} from '@/components/pembelian/pembelianTypes';

interface AuthState {
  user_id: number;
  satelit_id: number;
  is_super_admin: boolean;
  permissions: string[];
}

interface VendorOption {
  id: number;
  kode_vendor: string;
  nama_vendor: string;
}

interface CoaOption {
  id: number;
  kode_akun: string;
  nama_akun: string;
}

interface SatelitOption {
  id: number;
  nama_satelit: string;
}

interface UnpaidFakturOption {
  id: number;
  nomor_faktur: string;
  no_faktur_vendor: string | null;
  tanggal_faktur: string;
  jatuh_tempo: string | null;
  total_faktur: number | string;
  total_net_hutang: number | string;
  sisa_hutang: number | string;
  status: string;
}

interface AllocState {
  checked: boolean;
  nominal: string;
}

interface PembayaranFormState {
  id: number;
  vendor_id: string;
  satelit_id: string;
  kas_bank_coa_id: string;
  tanggal_bayar: string;
  metode_pembayaran: string;
  bank_ref_no: string;
  biaya_admin_bank: string;
  admin_bank_coa_id: string;
  bukti_transfer_url: string;
  catatan: string;
}

const PAGE_LIMIT = 20;

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'Semua Status' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'MENUNGGU_VERIFIKASI', label: 'Menunggu Verifikasi' },
  { value: 'SUKSES', label: 'Sukses' },
  { value: 'BATAL', label: 'Batal' },
];

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function toNum(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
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

function getStatusBadge(status: PembayaranStatus): { label: string; className: string } {
  switch (status) {
    case 'DRAFT':
      return { label: 'DRAFT', className: 'bg-slate-100 text-slate-700 border border-slate-200' };
    case 'MENUNGGU_VERIFIKASI':
      return { label: 'MENUNGGU VERIFIKASI', className: 'bg-amber-100 text-amber-800 border border-amber-200' };
    case 'SUKSES':
      return { label: 'SUKSES', className: 'bg-emerald-100 text-emerald-800 border border-emerald-200' };
    case 'BATAL':
      return { label: 'BATAL', className: 'bg-rose-100 text-rose-700 border border-rose-200' };
    default:
      return { label: status, className: 'bg-slate-100 text-slate-700 border border-slate-200' };
  }
}

function makeEmptyForm(satelitId: string, adminBankCoaId: string): PembayaranFormState {
  return {
    id: 0,
    vendor_id: '',
    satelit_id: satelitId,
    kas_bank_coa_id: '',
    tanggal_bayar: todayStr(),
    metode_pembayaran: 'Transfer Bank',
    bank_ref_no: '',
    biaya_admin_bank: '0',
    admin_bank_coa_id: adminBankCoaId,
    bukti_transfer_url: '',
    catatan: '',
  };
}

export default function PembayaranPembelianPage() {
  const { activeSatelitId } = useActiveSatelit();

  const [auth, setAuth] = useState<AuthState | null>(null);
  const [rows, setRows] = useState<PembayaranHeaderRow[]>([]);
  const [meta, setMeta] = useState<PembelianListMeta>({ total: 0, limit: PAGE_LIMIT, offset: 0, summary: {} });
  const [loading, setLoading] = useState(true);

  const [vendors, setVendors] = useState<VendorOption[]>([]);
  const [coaKas, setCoaKas] = useState<CoaOption[]>([]);
  const [coaDetail, setCoaDetail] = useState<CoaOption[]>([]);
  const [satelitOpts, setSatelitOpts] = useState<SatelitOption[]>([]);
  const [defaults, setDefaults] = useState<PembelianDefaults | null>(null);

  const [unpaidInvoices, setUnpaidInvoices] = useState<UnpaidFakturOption[]>([]);
  const [allocMap, setAllocMap] = useState<Record<number, AllocState>>({});
  const [loadingInvoices, setLoadingInvoices] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [offset, setOffset] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<PembayaranFormState>(() => makeEmptyForm('', ''));
  const [editingRow, setEditingRow] = useState<PembayaranHeaderRow | null>(null);
  const [uploading, setUploading] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<PembayaranHeaderRow | null>(null);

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
        const [vRes, kRes, cRes, sRes, dRes] = await Promise.all([
          fetch('/api/pembelian/options?type=vendors'),
          fetch('/api/pembelian/options?type=coa_kas'),
          fetch('/api/pembelian/options?type=coa_detail'),
          fetch('/api/pembelian/options?type=satelit'),
          fetch('/api/pembelian/options?type=defaults'),
        ]);
        const [vJson, kJson, cJson, sJson, dJson] = await Promise.all([
          vRes.json(),
          kRes.json(),
          cRes.json(),
          sRes.json(),
          dRes.json(),
        ]);
        if (!active) return;
        if (vJson.success && Array.isArray(vJson.data)) setVendors(vJson.data);
        if (kJson.success && Array.isArray(kJson.data)) setCoaKas(kJson.data);
        if (cJson.success && Array.isArray(cJson.data)) setCoaDetail(cJson.data);
        if (sJson.success && Array.isArray(sJson.data)) setSatelitOpts(sJson.data);
        if (dJson.success && dJson.data) setDefaults(dJson.data as PembelianDefaults);
      } catch (e) {
        console.error('[PembayaranPembelian] loadRefs error:', e);
      }
    };
    loadRefs();
    return () => {
      active = false;
    };
  }, []);

  // Load unpaid faktur for vendor + satelit
  useEffect(() => {
    if (!modalOpen || !form.vendor_id) {
      setUnpaidInvoices([]);
      return;
    }
    let active = true;
    setLoadingInvoices(true);
    const qs = new URLSearchParams();
    qs.set('type', 'unpaid_faktur');
    qs.set('vendor_id', form.vendor_id);
    if (form.satelit_id) qs.set('satelit_id', form.satelit_id);

    fetch(`/api/pembelian/options?${qs.toString()}`)
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        if (json.success && Array.isArray(json.data)) {
          setUnpaidInvoices(json.data);
        } else {
          setUnpaidInvoices([]);
        }
      })
      .catch(() => {
        if (active) setUnpaidInvoices([]);
      })
      .finally(() => {
        if (active) setLoadingInvoices(false);
      });
    return () => {
      active = false;
    };
  }, [modalOpen, form.vendor_id, form.satelit_id]);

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

      const res = await fetch(`/api/pembelian/pembayaran?${qs.toString()}`);
      const json = await res.json();
      if (json.success) {
        setRows(Array.isArray(json.data) ? json.data : []);
        setMeta(json.meta || { total: 0, limit: PAGE_LIMIT, offset, summary: {} });
      }
    } catch (e) {
      console.error('[PembayaranPembelian] loadList error:', e);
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

  const totals = useMemo(() => {
    const totalAlokasi = roundMoney(
      Object.values(allocMap).reduce((acc, st) => {
        if (!st.checked) return acc;
        return acc + Math.max(0, toNum(st.nominal));
      }, 0)
    );
    const adminBank = Math.max(0, roundMoney(toNum(form.biaya_admin_bank)));
    const totalBayar = roundMoney(totalAlokasi + adminBank);
    const checkedCount = Object.values(allocMap).filter((st) => st.checked && toNum(st.nominal) > 0).length;
    return { totalAlokasi, adminBank, totalBayar, checkedCount };
  }, [allocMap, form.biaya_admin_bank]);

  const hasOverAlloc = useMemo(
    () =>
      unpaidInvoices.some((inv) => {
        const st = allocMap[inv.id];
        if (!st?.checked) return false;
        return toNum(st.nominal) > toNum(inv.sisa_hutang) + 0.01;
      }),
    [unpaidInvoices, allocMap]
  );

  const summary = meta.summary || {};

  const vendorOptions = useMemo(
    () =>
      vendors.map((v) => ({
        value: v.id,
        label: v.nama_vendor,
        sublabel: v.kode_vendor,
      })),
    [vendors]
  );

  const kasOptions = useMemo(
    () => coaKas.map((c) => ({ value: c.id, label: `${c.kode_akun} - ${c.nama_akun}` })),
    [coaKas]
  );

  const coaDetailOptions = useMemo(
    () => coaDetail.map((c) => ({ value: c.id, label: `${c.kode_akun} - ${c.nama_akun}` })),
    [coaDetail]
  );

  const openCreate = () => {
    setEditingRow(null);
    setAllocMap({});
    const defaultSat = effectiveSatelitId || (auth?.satelit_id ? String(auth.satelit_id) : '');
    const defaultAdminCoa = defaults?.admin_bank_coa_id ? String(defaults.admin_bank_coa_id) : '';
    setForm(makeEmptyForm(defaultSat, defaultAdminCoa));
    setModalOpen(true);
  };

  const openEdit = async (row: PembayaranHeaderRow) => {
    if (row.status !== 'DRAFT') {
      openDetail(row);
      return;
    }
    setSubmitState({ status: 'loading', message: 'Memuat detail pembayaran...' });
    try {
      const res = await fetch(`/api/pembelian/pembayaran/${row.id}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Gagal memuat pembayaran');
      const d = json.data as PembayaranHeaderRow;
      setEditingRow(d);
      const nextAlloc: Record<number, AllocState> = {};
      for (const ln of d.details || []) {
        nextAlloc[ln.faktur_id] = { checked: true, nominal: String(toNum(ln.nominal_alokasi)) };
      }
      setAllocMap(nextAlloc);
      setForm({
        id: d.id,
        vendor_id: String(d.vendor_id),
        satelit_id: String(d.satelit_id),
        kas_bank_coa_id: String(d.kas_bank_coa_id || ''),
        tanggal_bayar: d.tanggal_bayar?.slice(0, 10) || todayStr(),
        metode_pembayaran: d.metode_pembayaran || 'Transfer Bank',
        bank_ref_no: d.bank_ref_no || '',
        biaya_admin_bank: String(toNum(d.biaya_admin_bank)),
        admin_bank_coa_id: d.admin_bank_coa_id
          ? String(d.admin_bank_coa_id)
          : defaults?.admin_bank_coa_id
          ? String(defaults.admin_bank_coa_id)
          : '',
        bukti_transfer_url: d.bukti_transfer_url || '',
        catatan: d.catatan || '',
      });
      setSubmitState({ status: 'idle', message: '' });
      setDetailOpen(false);
      setModalOpen(true);
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal memuat pembayaran',
      });
    }
  };

  const openDetail = async (row: PembayaranHeaderRow) => {
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/pembelian/pembayaran/${row.id}`);
      const json = await res.json();
      setDetailData(json.success ? (json.data as PembayaranHeaderRow) : row);
    } catch {
      setDetailData(row);
    } finally {
      setDetailLoading(false);
    }
  };

  const selectAllInvoices = () => {
    const next: Record<number, AllocState> = {};
    for (const inv of unpaidInvoices) {
      next[inv.id] = { checked: true, nominal: String(toNum(inv.sisa_hutang)) };
    }
    setAllocMap(next);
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
      setForm((p) => ({ ...p, bukti_transfer_url: String(json.url) }));
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengunggah bukti transfer',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.vendor_id) {
      setSubmitState({ status: 'error', message: 'Vendor wajib dipilih.' });
      return;
    }
    if (!form.satelit_id) {
      setSubmitState({ status: 'error', message: 'Satelit wajib dipilih.' });
      return;
    }
    if (!form.kas_bank_coa_id) {
      setSubmitState({ status: 'error', message: 'Akun Kas/Bank wajib dipilih.' });
      return;
    }
    const details = Object.entries(allocMap)
      .filter(([, st]) => st.checked && toNum(st.nominal) > 0)
      .map(([fakturId, st]) => ({
        faktur_id: Number(fakturId),
        nominal_alokasi: roundMoney(toNum(st.nominal)),
      }));

    if (details.length === 0) {
      setSubmitState({ status: 'error', message: 'Pilih minimal 1 faktur dengan nominal alokasi > 0.' });
      return;
    }
    if (hasOverAlloc) {
      setSubmitState({ status: 'error', message: 'Ada nominal alokasi yang melebihi sisa hutang faktur.' });
      return;
    }

    const payload: PembayaranUpsertInput = {
      vendor_id: Number(form.vendor_id),
      satelit_id: Number(form.satelit_id),
      kas_bank_coa_id: Number(form.kas_bank_coa_id),
      tanggal_bayar: form.tanggal_bayar,
      metode_pembayaran: form.metode_pembayaran || 'Transfer Bank',
      bank_ref_no: form.bank_ref_no.trim() || null,
      biaya_admin_bank: totals.adminBank,
      admin_bank_coa_id: totals.adminBank > 0 && form.admin_bank_coa_id ? Number(form.admin_bank_coa_id) : null,
      bukti_transfer_url: form.bukti_transfer_url.trim() || null,
      catatan: form.catatan.trim() || null,
      details,
    };

    setSubmitState({
      status: 'loading',
      message: form.id ? 'Memperbarui draft pembayaran...' : 'Menyimpan draft pembayaran...',
    });
    try {
      const url = form.id ? `/api/pembelian/pembayaran/${form.id}` : '/api/pembelian/pembayaran';
      const method = form.id ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Gagal menyimpan pembayaran');
      setSubmitState({ status: 'success', message: json.message || 'Pembayaran berhasil disimpan' });
      setModalOpen(false);
      loadList();
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan pembayaran',
      });
    }
  };

  const handleAction = (row: PembayaranHeaderRow, action: 'submit' | 'post' | 'cancel') => {
    const config = {
      submit: {
        title: 'Ajukan Pembayaran?',
        message: `Pembayaran ${row.nomor_pembayaran} sebesar ${formatRupiah(row.total_dibayar)} akan diajukan untuk verifikasi.`,
        confirmText: 'Ya, Ajukan',
        variant: 'primary' as const,
        loadingMsg: 'Mengajukan pembayaran...',
      },
      post: {
        title: 'Verifikasi & Posting Pembayaran?',
        message: `Pembayaran ${row.nomor_pembayaran} sebesar ${formatRupiah(row.total_dibayar)} akan memposting jurnal (Dr Hutang + Admin Bank / Cr Kas-Bank) dan memperbarui sisa hutang faktur.`,
        confirmText: 'Verifikasi & Posting',
        variant: 'primary' as const,
        loadingMsg: 'Memposting pembayaran & jurnal...',
      },
      cancel: {
        title: 'Batalkan Pembayaran?',
        message: `Pembayaran ${row.nomor_pembayaran} akan ditandai BATAL.`,
        confirmText: 'Ya, Batalkan',
        variant: 'danger' as const,
        loadingMsg: 'Membatalkan pembayaran...',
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
          const res = await fetch(`/api/pembelian/pembayaran/${row.id}/post`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action }),
          });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.message || 'Gagal memproses pembayaran');
          setSubmitState({ status: 'success', message: json.message || 'Status pembayaran diperbarui' });
          setDetailOpen(false);
          loadList();
        } catch (err: unknown) {
          setSubmitState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Gagal memproses pembayaran',
          });
        }
      },
    });
  };

  const handleDelete = (row: PembayaranHeaderRow) => {
    setConfirmState({
      isOpen: true,
      title: 'Hapus Draft Pembayaran?',
      message: `Draft ${row.nomor_pembayaran} akan dihapus permanen.`,
      variant: 'danger',
      confirmText: 'Hapus Draft',
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Menghapus draft pembayaran...' });
        try {
          const res = await fetch(`/api/pembelian/pembayaran/${row.id}`, { method: 'DELETE' });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.message || 'Gagal menghapus draft pembayaran');
          setSubmitState({ status: 'success', message: json.message || 'Draft pembayaran dihapus' });
          setDetailOpen(false);
          loadList();
        } catch (err: unknown) {
          setSubmitState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Gagal menghapus draft pembayaran',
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
            <Banknote className="w-6 h-6 text-[#3B1F3D]" />
            <span>Pembayaran Pembelian</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Pelunasan satu atau multi-faktur vendor sekaligus, termasuk biaya admin bank dan posting jurnal otomatis
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Buat Pembayaran
          </button>
        )}
      </div>

      {/* 3 Compact KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">Total Dibayar (Sukses)</div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">{formatRupiah(summary.total_dibayar)}</div>
            <div className="text-[11px] text-emerald-600">{toNum(summary.success_count)} pembayaran terposting</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wide">Menunggu Verifikasi</div>
            <div className="text-2xl font-extrabold text-amber-700 mt-1">{toNum(summary.waiting_count)}</div>
            <div className="text-[11px] text-amber-600">Perlu konfirmasi bendahara</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Total Dokumen</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{toNum(summary.total_count)}</div>
            <div className="text-[11px] text-slate-400">Sesuai filter aktif</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#3B1F3D] flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters & Table */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari ID Bayar, Vendor, atau No. Ref Bank..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-[#3B1F3D]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 px-2.5 rounded-xl border border-slate-200 text-xs text-slate-700 bg-white"
            />
            <span className="text-xs text-slate-400">s/d</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 px-2.5 rounded-xl border border-slate-200 text-xs text-slate-700 bg-white"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs min-w-[1000px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-3">ID Bayar</th>
                <th className="py-3 px-3">Tanggal</th>
                <th className="py-3 px-3">Vendor</th>
                <th className="py-3 px-3">Kas/Bank</th>
                <th className="py-3 px-3">Metode</th>
                <th className="py-3 px-3 text-right">Alokasi</th>
                <th className="py-3 px-3 text-right">Admin Bank</th>
                <th className="py-3 px-3 text-right">Total Bayar</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    Memuat data pembayaran...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    Belum ada transaksi pembayaran yang cocok.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const badge = getStatusBadge(row.status);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-mono font-bold text-[#3B1F3D] whitespace-nowrap">
                        <button type="button" onClick={() => openDetail(row)} className="hover:underline cursor-pointer">
                          {row.nomor_pembayaran}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{formatDate(row.tanggal_bayar)}</td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">{row.nama_vendor || '-'}</div>
                        <div className="text-[10px] text-slate-400">
                          {toNum(row.jumlah_faktur)} faktur
                          {row.nama_satelit ? ` · ${row.nama_satelit}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        <div className="font-medium text-slate-800">{row.kas_bank_kode || '-'}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[140px]">{row.kas_bank_nama || ''}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        <div>{row.metode_pembayaran}</div>
                        {row.bank_ref_no && (
                          <div className="text-[10px] font-mono text-slate-400">{row.bank_ref_no}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-800 whitespace-nowrap">
                        {formatRupiah(row.total_alokasi)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-500 whitespace-nowrap">
                        {formatRupiah(row.biaya_admin_bank)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatRupiah(row.total_dibayar)}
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
                              title="Ajukan Verifikasi"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canManage && ['DRAFT', 'MENUNGGU_VERIFIKASI'].includes(row.status) && (
                            <button
                              type="button"
                              onClick={() => handleAction(row, 'post')}
                              className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              title="Verifikasi & Posting"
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
            <strong className="text-slate-800">{meta.total}</strong> pembayaran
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
          <div className="w-full max-w-5xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[93vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#3B1F3D]/10 text-[#3B1F3D] flex items-center justify-center shrink-0">
                  <Banknote className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    {form.id ? `Edit Draft ${editingRow?.nomor_pembayaran || ''}` : 'Buat Pembayaran Pembelian'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Pilih vendor untuk memuat seluruh faktur yang belum lunas dan tentukan nominal alokasi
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
                {/* Vendor & Payment Info */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                    1. Vendor &amp; Informasi Transfer
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Vendor <span className="text-rose-500">*</span>
                      </label>
                      <SearchableSelect
                        options={vendorOptions}
                        value={form.vendor_id}
                        onChange={(val) => {
                          setAllocMap({});
                          setForm((p) => ({ ...p, vendor_id: val }));
                        }}
                        placeholder="-- Pilih Vendor --"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Satelit <span className="text-rose-500">*</span>
                      </label>
                      <select
                        required
                        value={form.satelit_id}
                        disabled={!auth?.is_super_admin && !auth?.permissions.includes('pembelian_manage')}
                        onChange={(e) => {
                          setAllocMap({});
                          setForm((p) => ({ ...p, satelit_id: e.target.value }));
                        }}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                      >
                        <option value="">-- Pilih Satelit --</option>
                        {satelitOpts.map((s) => (
                          <option key={s.id} value={String(s.id)}>
                            {s.nama_satelit}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Tanggal Bayar <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="date"
                        required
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
                        options={kasOptions}
                        value={form.kas_bank_coa_id}
                        onChange={(val) => setForm((p) => ({ ...p, kas_bank_coa_id: val }))}
                        placeholder="-- Pilih Kas / Bank --"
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
                        placeholder="No. referensi transfer / cek"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
                      />
                    </div>
                  </div>
                </section>

                {/* Multi-invoice allocation */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      2. Alokasi Multi-Faktur ({totals.checkedCount} dipilih)
                    </h4>
                    {unpaidInvoices.length > 0 && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={selectAllInvoices}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-[#3B1F3D] hover:text-white text-[11px] font-bold text-slate-700 transition-colors cursor-pointer"
                        >
                          Lunasi Semua
                        </button>
                        <button
                          type="button"
                          onClick={() => setAllocMap({})}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-600 cursor-pointer"
                        >
                          Kosongkan
                        </button>
                      </div>
                    )}
                  </div>

                  {!form.vendor_id ? (
                    <div className="py-8 text-center text-slate-400 italic">
                      Pilih Vendor terlebih dahulu untuk memuat daftar faktur yang belum lunas.
                    </div>
                  ) : loadingInvoices ? (
                    <div className="py-8 text-center text-slate-400">Memuat faktur belum lunas...</div>
                  ) : unpaidInvoices.length === 0 ? (
                    <div className="py-8 text-center text-slate-400">
                      Tidak ada faktur belum lunas untuk vendor &amp; satelit ini.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                            <th className="py-2.5 px-3 w-10 text-center">Pilih</th>
                            <th className="py-2.5 px-3">ID Faktur</th>
                            <th className="py-2.5 px-3">Tgl Faktur</th>
                            <th className="py-2.5 px-3">Jatuh Tempo</th>
                            <th className="py-2.5 px-3 text-right">Net Hutang</th>
                            <th className="py-2.5 px-3 text-right">Sisa Hutang</th>
                            <th className="py-2.5 px-3 text-right w-44">Nominal Alokasi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {unpaidInvoices.map((inv) => {
                            const sisa = toNum(inv.sisa_hutang);
                            const st = allocMap[inv.id] || { checked: false, nominal: String(sisa) };
                            const over = st.checked && toNum(st.nominal) > sisa + 0.01;
                            const overdue = inv.jatuh_tempo ? inv.jatuh_tempo.slice(0, 10) < todayStr() : false;
                            return (
                              <tr key={inv.id} className={st.checked ? 'bg-emerald-50/40' : ''}>
                                <td className="py-2.5 px-3 text-center">
                                  <input
                                    type="checkbox"
                                    checked={st.checked}
                                    onChange={(e) =>
                                      setAllocMap((prev) => ({
                                        ...prev,
                                        [inv.id]: {
                                          checked: e.target.checked,
                                          nominal: prev[inv.id]?.nominal || String(sisa),
                                        },
                                      }))
                                    }
                                    className="w-4 h-4 accent-[#3B1F3D] cursor-pointer"
                                  />
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-mono font-bold text-[#3B1F3D]">{inv.nomor_faktur}</div>
                                  {inv.no_faktur_vendor && (
                                    <div className="text-[10px] text-slate-400 font-mono">{inv.no_faktur_vendor}</div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">{formatDate(inv.tanggal_faktur)}</td>
                                <td className={`py-2.5 px-3 ${overdue ? 'text-rose-600 font-bold' : 'text-slate-600'}`}>
                                  {formatDate(inv.jatuh_tempo)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                                  {formatRupiah(inv.total_net_hutang)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-700">
                                  {formatRupiah(sisa)}
                                </td>
                                <td className="py-2.5 px-3">
                                  <input
                                    type="number"
                                    min={0}
                                    max={sisa}
                                    step="any"
                                    disabled={!st.checked}
                                    value={st.nominal}
                                    onChange={(e) =>
                                      setAllocMap((prev) => ({
                                        ...prev,
                                        [inv.id]: { checked: true, nominal: e.target.value },
                                      }))
                                    }
                                    className={`w-full h-8 px-2.5 rounded-lg border font-mono text-right disabled:bg-slate-100 ${
                                      over ? 'border-rose-400 bg-rose-50 text-rose-700' : 'border-slate-300 bg-white'
                                    }`}
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* Admin bank & proof */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                    3. Biaya Admin Bank &amp; Bukti Transfer
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Biaya Admin Bank (Rp)</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={form.biaya_admin_bank}
                        onChange={(e) => setForm((p) => ({ ...p, biaya_admin_bank: e.target.value }))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Akun Beban Admin Bank (Default 81106)
                      </label>
                      <SearchableSelect
                        options={coaDetailOptions}
                        value={form.admin_bank_coa_id}
                        onChange={(val) => setForm((p) => ({ ...p, admin_bank_coa_id: val }))}
                        placeholder="-- Pilih Akun Admin Bank --"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="font-bold text-slate-700 block mb-1">URL Bukti Transfer</label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={form.bukti_transfer_url}
                          onChange={(e) => setForm((p) => ({ ...p, bukti_transfer_url: e.target.value }))}
                          placeholder="https://... atau unggah file di samping"
                          className="flex-1 h-9 px-3 rounded-lg border border-slate-300"
                        />
                        <label className="h-9 px-3 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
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
                    <div className="md:col-span-2">
                      <label className="font-bold text-slate-700 block mb-1">Catatan</label>
                      <textarea
                        rows={2}
                        value={form.catatan}
                        onChange={(e) => setForm((p) => ({ ...p, catatan: e.target.value }))}
                        placeholder="Catatan pembayaran..."
                        className="w-full p-2.5 rounded-lg border border-slate-300"
                      />
                    </div>
                  </div>
                </section>
              </div>

              {/* Sticky Dark Footer */}
              <div className="sticky bottom-0 px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex flex-wrap items-center gap-4 text-[11px]">
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Total Alokasi</div>
                    <div className="font-mono font-bold text-sm">{formatRupiah(totals.totalAlokasi)}</div>
                  </div>
                  <div className="w-px h-7 bg-slate-700 hidden sm:block" />
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Admin Bank</div>
                    <div className="font-mono font-bold text-sm text-amber-300">{formatRupiah(totals.adminBank)}</div>
                  </div>
                  <div className="w-px h-7 bg-slate-700 hidden sm:block" />
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Total Pembayaran</div>
                    <div className="font-mono font-bold text-sm text-emerald-400">{formatRupiah(totals.totalBayar)}</div>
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
                    disabled={hasOverAlloc || uploading}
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

      {/* Detail Modal */}
      {detailOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-3xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {detailData?.nomor_pembayaran || 'Detail Pembayaran'}
                </h3>
                <p className="text-[11px] text-slate-500">{detailData?.nama_vendor || ''}</p>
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
                <div className="py-10 text-center text-slate-400">Memuat detail pembayaran...</div>
              ) : (
                <>
                  <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Status</div>
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          getStatusBadge(detailData.status).className
                        }`}
                      >
                        {getStatusBadge(detailData.status).label}
                      </span>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Tanggal Bayar</div>
                      <div className="font-semibold text-slate-800 mt-1">{formatDate(detailData.tanggal_bayar)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Ref Jurnal</div>
                      <div className="font-mono font-bold text-[#3B1F3D] mt-1">
                        {detailData.jurnal_nomor_referensi || '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Kas / Bank</div>
                      <div className="font-semibold text-slate-800 mt-1">
                        {detailData.kas_bank_kode} - {detailData.kas_bank_nama}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Metode / Ref</div>
                      <div className="font-semibold text-slate-800 mt-1">
                        {detailData.metode_pembayaran} {detailData.bank_ref_no ? `· ${detailData.bank_ref_no}` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Total Dibayar</div>
                      <div className="font-mono font-extrabold text-emerald-700 text-sm mt-1">
                        {formatRupiah(detailData.total_dibayar)}
                      </div>
                    </div>
                    {detailData.bukti_transfer_url && (
                      <div className="col-span-2 sm:col-span-3">
                        <a
                          href={detailData.bukti_transfer_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-700 font-semibold hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Lihat Bukti Transfer
                        </a>
                      </div>
                    )}
                  </div>

                  {detailData.details && detailData.details.length > 0 && (
                    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                            <th className="py-2.5 px-3">ID Faktur</th>
                            <th className="py-2.5 px-3">No. Faktur Vendor</th>
                            <th className="py-2.5 px-3 text-right">Alokasi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detailData.details.map((ln) => (
                            <tr key={ln.id}>
                              <td className="py-2.5 px-3 font-mono font-bold text-[#3B1F3D]">
                                {ln.nomor_faktur || `Faktur #${ln.faktur_id}`}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-600">{ln.no_faktur_vendor || '-'}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                                {formatRupiah(ln.nominal_alokasi)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>

            {detailData && (
              <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setDetailOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 font-bold cursor-pointer"
                >
                  Tutup
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  {canCreate && ['DRAFT', 'MENUNGGU_VERIFIKASI'].includes(detailData.status) && (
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
                  {canManage && ['DRAFT', 'MENUNGGU_VERIFIKASI'].includes(detailData.status) && (
                    <button
                      type="button"
                      onClick={() => handleAction(detailData, 'post')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verifikasi &amp; Posting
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
