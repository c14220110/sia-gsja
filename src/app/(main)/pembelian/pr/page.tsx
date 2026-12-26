'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  Eye,
  Paperclip,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';
import { SearchableSelect, SearchableSelectOption } from '@/components/ui/SearchableSelect';
import { useActiveSatelit } from '@/lib/activeSatelit';
import type {
  PrDetailInput,
  PrHeaderRow,
  PrStatus,
  PrUpsertInput,
} from '@/components/pembelian/pembelianTypes';

interface AuthInfo {
  user_id?: number;
  satelit_id?: number;
  komisi_id?: number | null;
  is_super_admin?: boolean;
  permissions?: string[];
}

interface SatelitOption {
  id: number;
  kode_satelit: string | null;
  nama_satelit: string;
}

interface KomisiOption {
  id: number;
  nama_komisi: string;
  satelit_id: number;
}

interface AnggaranOption {
  id: string;
  kode_dokumen: string;
  nama_rancangan: string;
  tahun: number;
  satelit_id: number;
  komisi_id: number | null;
}

interface CoaOption {
  id: number;
  kode_akun: string;
  nama_akun: string;
}

interface VendorOption {
  id: number;
  kode_vendor: string;
  nama_vendor: string;
}

interface BarangOption {
  id: number;
  kode_barang: string;
  nama: string;
  nilai_perolehan: number | string;
}

interface PrLineForm {
  key: string;
  barang_id: string;
  nama_barang: string;
  coa_id: string;
  preferred_vendor_id: string;
  qty: string;
  satuan: string;
  estimasi_harga: string;
  alasan: string;
  lampiran_url: string;
}

interface PrFormState {
  id: number;
  nomor_pr: string;
  satelit_id: string;
  komisi_id: string;
  anggaran_id: string;
  tanggal_request: string;
  tanggal_dibutuhkan: string;
  keterangan: string;
  details: PrLineForm[];
}

const PR_STATUS_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: 'Semua Status' },
  { value: 'DRAFT', label: 'DRAFT' },
  { value: 'DIAJUKAN', label: 'DIAJUKAN' },
  { value: 'MENUNGGU_REVIEW', label: 'MENUNGGU REVIEW' },
  { value: 'DISETUJUI_SEBAGIAN', label: 'DISETUJUI SEBAGIAN' },
  { value: 'DISETUJUI_PENUH', label: 'DISETUJUI PENUH' },
  { value: 'DITOLAK', label: 'DITOLAK' },
  { value: 'BATAL', label: 'BATAL' },
];

function getPrStatusBadge(status: PrStatus): { label: string; cls: string } {
  switch (status) {
    case 'DRAFT':
      return { label: 'DRAFT', cls: 'bg-slate-100 text-slate-700' };
    case 'DIAJUKAN':
      return { label: 'DIAJUKAN', cls: 'bg-sky-100 text-sky-700' };
    case 'MENUNGGU_REVIEW':
      return { label: 'REVIEW', cls: 'bg-amber-100 text-amber-700' };
    case 'DISETUJUI_SEBAGIAN':
      return { label: 'DISETUJUI SEBAGIAN', cls: 'bg-indigo-100 text-indigo-700' };
    case 'DISETUJUI_PENUH':
      return { label: 'DISETUJUI PENUH', cls: 'bg-emerald-100 text-emerald-700' };
    case 'DITOLAK':
      return { label: 'DITOLAK', cls: 'bg-rose-100 text-rose-700' };
    case 'BATAL':
      return { label: 'BATAL', cls: 'bg-slate-200 text-slate-500' };
  }
}

function formatRupiah(val: number | string | null | undefined): string {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return 'Rp 0';
  return `Rp ${Math.round(num).toLocaleString('id-ID')}`;
}

function formatDate(val: string | null | undefined): string {
  if (!val) return '-';
  return val.slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function makeEmptyLine(): PrLineForm {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    barang_id: '',
    nama_barang: '',
    coa_id: '',
    preferred_vendor_id: '',
    qty: '1',
    satuan: 'Pcs',
    estimasi_harga: '0',
    alasan: '',
    lampiran_url: '',
  };
}

function makeEmptyForm(defaultSatelitId: string): PrFormState {
  return {
    id: 0,
    nomor_pr: '',
    satelit_id: defaultSatelitId,
    komisi_id: '',
    anggaran_id: '',
    tanggal_request: todayIso(),
    tanggal_dibutuhkan: '',
    keterangan: '',
    details: [makeEmptyLine()],
  };
}

export default function PermintaanPembelianPage() {
  const { activeSatelitId } = useActiveSatelit();
  const [auth, setAuth] = useState<AuthInfo | null>(null);

  const [rows, setRows] = useState<PrHeaderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [satelitFilter, setSatelitFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [offset, setOffset] = useState(0);
  const limit = 20;

  // Options
  const [satelitOptions, setSatelitOptions] = useState<SatelitOption[]>([]);
  const [komisiOptions, setKomisiOptions] = useState<KomisiOption[]>([]);
  const [anggaranOptions, setAnggaranOptions] = useState<AnggaranOption[]>([]);
  const [coaOptions, setCoaOptions] = useState<CoaOption[]>([]);
  const [vendorOptions, setVendorOptions] = useState<VendorOption[]>([]);
  const [barangOptions, setBarangOptions] = useState<BarangOption[]>([]);

  // Form Modal
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<PrFormState>(makeEmptyForm(''));
  const [uploadingLineKey, setUploadingLineKey] = useState<string | null>(null);

  // Detail / Approval Modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<PrHeaderRow | null>(null);
  const [checkedDetailIds, setCheckedDetailIds] = useState<number[]>([]);
  const [approvalNote, setApprovalNote] = useState('');

  // Overlays
  const [submitState, setSubmitState] = useState<{
    status: 'idle' | 'loading' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    variant?: 'primary' | 'danger';
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const canMultiSatelit = Boolean(
    auth?.is_super_admin || auth?.permissions?.includes('multi_satelit_view')
  );
  const canCreate = Boolean(
    auth?.is_super_admin ||
      auth?.permissions?.includes('pembelian_create') ||
      auth?.permissions?.includes('pembelian_manage')
  );
  const canApprove = Boolean(
    auth?.is_super_admin ||
      auth?.permissions?.includes('pembelian_approve') ||
      auth?.permissions?.includes('pembelian_manage')
  );

  // Load auth & global master options
  useEffect(() => {
    let active = true;
    const loadInit = async () => {
      try {
        const authRes = await fetch('/api/auth/me');
        const authJson = authRes.ok ? ((await authRes.json()) as AuthInfo) : null;
        if (!active) return;
        setAuth(authJson);

        const isMulti = Boolean(
          authJson?.is_super_admin || authJson?.permissions?.includes('multi_satelit_view')
        );
        if (!isMulti && authJson?.satelit_id) {
          setSatelitFilter(String(authJson.satelit_id));
        } else if (isMulti && activeSatelitId) {
          setSatelitFilter(activeSatelitId);
        }

        const [satRes, coaRes, vndRes] = await Promise.all([
          fetch('/api/pembelian/options?type=satelit'),
          fetch('/api/pembelian/options?type=coa_detail'),
          fetch('/api/pembelian/options?type=vendors'),
        ]);
        if (!active) return;
        const satJson = satRes.ok ? ((await satRes.json()) as { success?: boolean; data?: SatelitOption[] }) : null;
        const coaJson = coaRes.ok ? ((await coaRes.json()) as { success?: boolean; data?: CoaOption[] }) : null;
        const vndJson = vndRes.ok ? ((await vndRes.json()) as { success?: boolean; data?: VendorOption[] }) : null;

        if (satJson?.success && Array.isArray(satJson.data)) setSatelitOptions(satJson.data);
        if (coaJson?.success && Array.isArray(coaJson.data)) setCoaOptions(coaJson.data);
        if (vndJson?.success && Array.isArray(vndJson.data)) setVendorOptions(vndJson.data);
      } catch (e) {
        console.error('[PembelianPR] init error:', e);
      }
    };
    loadInit();
    return () => {
      active = false;
    };
  }, [activeSatelitId]);

  // Load satelit-scoped options when modal satelit changes
  useEffect(() => {
    if (!formOpen || !form.satelit_id) return;
    let active = true;
    const sat = form.satelit_id;
    Promise.all([
      fetch(`/api/pembelian/options?type=komisi&satelit_id=${sat}`).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/pembelian/options?type=anggaran&satelit_id=${sat}`).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/pembelian/options?type=barang&satelit_id=${sat}`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([komJson, angJson, brgJson]) => {
        if (!active) return;
        if (komJson?.success && Array.isArray(komJson.data)) setKomisiOptions(komJson.data);
        if (angJson?.success && Array.isArray(angJson.data)) setAnggaranOptions(angJson.data);
        if (brgJson?.success && Array.isArray(brgJson.data)) setBarangOptions(brgJson.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [formOpen, form.satelit_id]);

  const loadList = useCallback(async () => {
    if (!auth) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      });
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      const effectiveSat = canMultiSatelit ? satelitFilter : String(auth.satelit_id || '');
      if (effectiveSat) qs.set('satelit_id', effectiveSat);

      const res = await fetch(`/api/pembelian/pr?${qs.toString()}`);
      const json = (await res.json()) as {
        success?: boolean;
        data?: PrHeaderRow[];
        meta?: { total?: number; summary?: Record<string, number> };
      };
      if (json.success) {
        setRows(json.data || []);
        setTotal(Number(json.meta?.total ?? 0));
        setSummary(json.meta?.summary || {});
      }
    } catch (e) {
      console.error('[PembelianPR] load error:', e);
    } finally {
      setLoading(false);
    }
  }, [auth, canMultiSatelit, offset, satelitFilter, search, statusFilter]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const coaSelectOptions: SearchableSelectOption[] = useMemo(
    () => coaOptions.map((c) => ({ value: c.id, label: `${c.kode_akun} - ${c.nama_akun}` })),
    [coaOptions]
  );

  const vendorSelectOptions: SearchableSelectOption[] = useMemo(
    () => vendorOptions.map((v) => ({ value: v.id, label: v.nama_vendor, sublabel: v.kode_vendor })),
    [vendorOptions]
  );

  const barangSelectOptions: SearchableSelectOption[] = useMemo(
    () =>
      barangOptions.map((b) => ({
        value: b.id,
        label: b.nama,
        sublabel: `${b.kode_barang} · ${formatRupiah(b.nilai_perolehan)}`,
      })),
    [barangOptions]
  );

  const totalEstimasiForm = useMemo(
    () =>
      form.details.reduce((acc, l) => {
        const qty = Number(l.qty || 0);
        const harga = Number(l.estimasi_harga || 0);
        return acc + (Number.isFinite(qty) && Number.isFinite(harga) ? qty * harga : 0);
      }, 0),
    [form.details]
  );

  const openCreate = () => {
    const defaultSat = canMultiSatelit
      ? satelitFilter || (satelitOptions[0] ? String(satelitOptions[0].id) : String(auth?.satelit_id || ''))
      : String(auth?.satelit_id || '');
    setForm(makeEmptyForm(defaultSat));
    setFormOpen(true);
  };

  const openEdit = async (row: PrHeaderRow) => {
    if (row.status !== 'DRAFT') return;
    setSubmitState({ status: 'loading', message: 'Memuat detail PR...' });
    try {
      const res = await fetch(`/api/pembelian/pr/${row.id}`);
      const json = (await res.json()) as { success?: boolean; data?: PrHeaderRow; message?: string };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.message || 'Gagal memuat detail PR');
      }
      const d = json.data;
      setForm({
        id: d.id,
        nomor_pr: d.nomor_pr,
        satelit_id: String(d.satelit_id),
        komisi_id: d.komisi_id ? String(d.komisi_id) : '',
        anggaran_id: d.anggaran_id || '',
        tanggal_request: formatDate(d.tanggal_request),
        tanggal_dibutuhkan: d.tanggal_dibutuhkan ? formatDate(d.tanggal_dibutuhkan) : '',
        keterangan: d.keterangan || '',
        details: (d.details || []).map((line) => ({
          key: `row-${line.id}`,
          barang_id: line.barang_id ? String(line.barang_id) : '',
          nama_barang: line.nama_barang,
          coa_id: line.coa_id ? String(line.coa_id) : '',
          preferred_vendor_id: line.preferred_vendor_id ? String(line.preferred_vendor_id) : '',
          qty: String(line.qty),
          satuan: line.satuan || 'Pcs',
          estimasi_harga: String(line.estimasi_harga),
          alasan: line.alasan || '',
          lampiran_url: line.lampiran_url || '',
        })),
      });
      setSubmitState({ status: 'idle', message: '' });
      setDetailOpen(false);
      setFormOpen(true);
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal memuat detail PR',
      });
    }
  };

  const openDetail = async (row: PrHeaderRow) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setApprovalNote('');
    try {
      const res = await fetch(`/api/pembelian/pr/${row.id}`);
      const json = (await res.json()) as { success?: boolean; data?: PrHeaderRow };
      if (json.success && json.data) {
        setDetailData(json.data);
        setCheckedDetailIds(
          (json.data.details || [])
            .filter((l) => l.is_approved !== false)
            .map((l) => l.id)
        );
        setApprovalNote(json.data.catatan_approval || '');
      } else {
        setDetailData(row);
      }
    } catch {
      setDetailData(row);
    } finally {
      setDetailLoading(false);
    }
  };

  const updateLine = (key: string, patch: Partial<PrLineForm>) => {
    setForm((prev) => ({
      ...prev,
      details: prev.details.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    }));
  };

  const handleSelectBarang = (key: string, barangIdStr: string) => {
    if (!barangIdStr) {
      updateLine(key, { barang_id: '' });
      return;
    }
    const found = barangOptions.find((b) => String(b.id) === barangIdStr);
    updateLine(key, {
      barang_id: barangIdStr,
      nama_barang: found ? found.nama : '',
      estimasi_harga: found && Number(found.nilai_perolehan) > 0 ? String(Number(found.nilai_perolehan)) : '0',
    });
  };

  const handleUploadLampiran = async (lineKey: string, file: File) => {
    setUploadingLineKey(lineKey);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('bucket', 'bukti-bayar');
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const json = (await res.json()) as { success?: boolean; url?: string; message?: string };
      if (!res.ok || !json.success || !json.url) {
        throw new Error(json.message || 'Gagal mengunggah lampiran');
      }
      updateLine(lineKey, { lampiran_url: json.url });
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengunggah lampiran (anda tetap bisa tempel URL manual)',
      });
    } finally {
      setUploadingLineKey(null);
    }
  };

  const savePr = async (alsoSubmit: boolean) => {
    if (!form.satelit_id) {
      setSubmitState({ status: 'error', message: 'Satelit wajib dipilih' });
      return;
    }
    if (!form.tanggal_request) {
      setSubmitState({ status: 'error', message: 'Tanggal request wajib diisi' });
      return;
    }
    if (form.details.length === 0) {
      setSubmitState({ status: 'error', message: 'Minimal tambahkan 1 item permintaan' });
      return;
    }

    const detailsPayload: PrDetailInput[] = [];
    for (let i = 0; i < form.details.length; i++) {
      const l = form.details[i];
      if (!l.nama_barang.trim()) {
        setSubmitState({ status: 'error', message: `Baris ke-${i + 1}: Nama barang wajib diisi` });
        return;
      }
      const qty = Number(l.qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        setSubmitState({ status: 'error', message: `Baris ke-${i + 1}: Qty harus lebih dari 0` });
        return;
      }
      const harga = Number(l.estimasi_harga || 0);
      if (!Number.isFinite(harga) || harga < 0) {
        setSubmitState({ status: 'error', message: `Baris ke-${i + 1}: Estimasi harga tidak valid` });
        return;
      }
      detailsPayload.push({
        barang_id: l.barang_id ? Number(l.barang_id) : null,
        coa_id: l.coa_id ? Number(l.coa_id) : null,
        preferred_vendor_id: l.preferred_vendor_id ? Number(l.preferred_vendor_id) : null,
        nama_barang: l.nama_barang.trim(),
        qty,
        satuan: l.satuan.trim() || 'Pcs',
        estimasi_harga: harga,
        alasan: l.alasan.trim() || null,
        lampiran_url: l.lampiran_url.trim() || null,
      });
    }

    const payload: PrUpsertInput = {
      satelit_id: Number(form.satelit_id),
      komisi_id: form.komisi_id ? Number(form.komisi_id) : null,
      anggaran_id: form.anggaran_id || null,
      tanggal_request: form.tanggal_request,
      tanggal_dibutuhkan: form.tanggal_dibutuhkan || null,
      keterangan: form.keterangan.trim() || null,
      details: detailsPayload,
    };

    setSubmitState({
      status: 'loading',
      message: alsoSubmit ? 'Menyimpan & mengajukan PR...' : 'Menyimpan draft PR...',
    });

    try {
      const isEdit = form.id > 0;
      const res = await fetch(isEdit ? `/api/pembelian/pr/${form.id}` : '/api/pembelian/pr', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { success?: boolean; data?: PrHeaderRow; message?: string };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.message || 'Gagal menyimpan PR');
      }

      let finalMsg = json.message || 'PR berhasil disimpan';
      if (alsoSubmit) {
        const subRes = await fetch(`/api/pembelian/pr/${json.data.id}/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'submit' }),
        });
        const subJson = (await subRes.json()) as { success?: boolean; message?: string };
        if (!subRes.ok || !subJson.success) {
          throw new Error(subJson.message || 'Draft tersimpan, namun gagal diajukan');
        }
        finalMsg = subJson.message || `PR ${json.data.nomor_pr} berhasil diajukan`;
      }

      setSubmitState({ status: 'success', message: finalMsg });
      setFormOpen(false);
      loadList();
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan PR',
      });
    }
  };

  const handlePrAction = async (
    pr: PrHeaderRow,
    action: 'submit' | 'approve' | 'approve_partial' | 'reject' | 'cancel'
  ) => {
    const labelMap: Record<typeof action, string> = {
      submit: 'Mengajukan PR...',
      approve: 'Menyetujui penuh PR...',
      approve_partial: 'Menyetujui sebagian PR...',
      reject: 'Menolak PR...',
      cancel: 'Membatalkan PR...',
    };
    setSubmitState({ status: 'loading', message: labelMap[action] });
    try {
      const res = await fetch(`/api/pembelian/pr/${pr.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          catatan: approvalNote.trim() || null,
          approved_detail_ids: action === 'approve_partial' ? checkedDetailIds : undefined,
        }),
      });
      const json = (await res.json()) as { success?: boolean; data?: PrHeaderRow; message?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Gagal memperbarui status PR');
      }
      setSubmitState({ status: 'success', message: json.message || 'Status PR diperbarui' });
      if (json.data) setDetailData(json.data);
      setDetailOpen(false);
      loadList();
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal memperbarui status PR',
      });
    }
  };

  const handleDelete = (row: PrHeaderRow) => {
    setConfirmState({
      isOpen: true,
      title: 'Hapus Draft PR?',
      message: `Draft PR "${row.nomor_pr}" akan dihapus permanen.`,
      variant: 'danger',
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Menghapus draft PR...' });
        try {
          const res = await fetch(`/api/pembelian/pr/${row.id}`, { method: 'DELETE' });
          const json = (await res.json()) as { success?: boolean; message?: string };
          if (!res.ok || !json.success) throw new Error(json.message || 'Gagal menghapus PR');
          setSubmitState({ status: 'success', message: json.message || 'Draft PR dihapus' });
          loadList();
        } catch (err: unknown) {
          setSubmitState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Gagal menghapus PR',
          });
        }
      },
    });
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.floor(offset / limit) + 1;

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
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((p) => ({ ...p, isOpen: false }))}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link
            href="/pembelian"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#3B1F3D] mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Hub Pembelian
          </Link>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-[#3B1F3D]" />
            <span>Permintaan Pembelian (PR)</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Buat, ajukan, dan tinjau permintaan pengadaan barang atau jasa dari satelit &amp; komisi.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Buat Permintaan Baru
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Total PR</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{summary.total_count ?? total}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#3B1F3D] flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wide">Menunggu Review</div>
            <div className="text-2xl font-extrabold text-amber-700 mt-1">{summary.pending_count ?? 0}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">Disetujui</div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">{summary.approved_count ?? 0}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Total Estimasi</div>
          <div className="text-lg sm:text-xl font-extrabold text-slate-900 mt-1 truncate">
            {formatRupiah(summary.total_estimasi ?? 0)}
          </div>
          <div className="text-[11px] text-slate-400">Sesuai filter aktif</div>
        </div>
      </div>

      {/* Filter & Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={canMultiSatelit ? satelitFilter : String(auth?.satelit_id || '')}
              disabled={!canMultiSatelit}
              onChange={(e) => {
                setSatelitFilter(e.target.value);
                setOffset(0);
              }}
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white disabled:bg-slate-100 disabled:text-slate-500"
            >
              {canMultiSatelit && <option value="">Semua Satelit</option>}
              {satelitOptions.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.nama_satelit}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setOffset(0);
              }}
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
            >
              {PR_STATUS_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="relative min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setOffset(0);
              }}
              placeholder="Cari Nomor PR atau Keterangan..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-[#3B1F3D]"
            />
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-3">ID PR</th>
                <th className="py-3 px-3">Tanggal</th>
                <th className="py-3 px-3">Satelit</th>
                <th className="py-3 px-3">Komisi</th>
                <th className="py-3 px-3">Keterangan</th>
                <th className="py-3 px-3 text-right">Total</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Memuat data PR...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Belum ada Permintaan Pembelian yang sesuai filter.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const badge = getPrStatusBadge(r.status);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-mono font-bold text-[#3B1F3D] whitespace-nowrap">
                        <button type="button" onClick={() => openDetail(r)} className="hover:underline cursor-pointer">
                          {r.nomor_pr}
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600">{formatDate(r.tanggal_request)}</td>
                      <td className="py-3 px-3 text-slate-700 font-medium">{r.nama_satelit || '-'}</td>
                      <td className="py-3 px-3 text-slate-600">{r.nama_komisi || '-'}</td>
                      <td className="py-3 px-3 text-slate-600 max-w-[220px]">
                        <div className="truncate">{r.keterangan || '-'}</div>
                        <div className="text-[10px] text-slate-400">{r.jumlah_item ?? 0} item</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-800 whitespace-nowrap">
                        {formatRupiah(r.total_estimasi)}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetail(r)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="Lihat / Review PR"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canCreate && r.status === 'DRAFT' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(r)}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                                title="Edit Draft PR"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(r)}
                                className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Hapus Draft PR"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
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
        {total > limit && (
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>
              Halaman <span className="font-bold">{currentPage}</span> dari{' '}
              <span className="font-bold">{totalPages}</span> ({total} dokumen)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - limit))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={offset + limit >= total}
                onClick={() => setOffset(offset + limit)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-6xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[#3B1F3D] shrink-0">
                  <ClipboardList className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    {form.id ? `Edit Permintaan Pembelian (${form.nomor_pr})` : 'Buat Permintaan Pembelian Baru'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Lengkapi informasi pengajuan dan daftar barang/jasa yang dibutuhkan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
              {/* Header Section */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px] pb-2 border-b border-slate-100">
                  1. Informasi Permintaan
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Satelit <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={form.satelit_id}
                      disabled={!canMultiSatelit}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          satelit_id: e.target.value,
                          komisi_id: '',
                          anggaran_id: '',
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                    >
                      <option value="">-- Pilih Satelit --</option>
                      {satelitOptions.map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.nama_satelit}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Komisi</label>
                    <select
                      value={form.komisi_id}
                      onChange={(e) => setForm((p) => ({ ...p, komisi_id: e.target.value }))}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">-- Umum / Tanpa Komisi --</option>
                      {komisiOptions.map((k) => (
                        <option key={k.id} value={String(k.id)}>
                          {k.nama_komisi}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Ref. Anggaran Tahunan</label>
                    <select
                      value={form.anggaran_id}
                      onChange={(e) => setForm((p) => ({ ...p, anggaran_id: e.target.value }))}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">-- Tidak Terikat Anggaran --</option>
                      {anggaranOptions.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.kode_dokumen} · {a.nama_rancangan} ({a.tahun})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Tanggal Pengajuan <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={form.tanggal_request}
                      onChange={(e) => setForm((p) => ({ ...p, tanggal_request: e.target.value }))}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Tanggal Dibutuhkan</label>
                    <input
                      type="date"
                      value={form.tanggal_dibutuhkan}
                      onChange={(e) => setForm((p) => ({ ...p, tanggal_dibutuhkan: e.target.value }))}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label className="font-bold text-slate-700 block mb-1">Keterangan Umum</label>
                    <input
                      type="text"
                      value={form.keterangan}
                      onChange={(e) => setForm((p) => ({ ...p, keterangan: e.target.value }))}
                      placeholder="Tujuan pengadaan / catatan singkat"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>
              </section>

              {/* Line Items Section */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div>
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      2. Daftar Item Permintaan ({form.details.length})
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Pilih barang dari Master Inventaris atau ketik manual nama barang/jasa.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, details: [...p.details, makeEmptyLine()] }))}
                    className="px-3 py-1.5 rounded-lg bg-[#3B1F3D] hover:bg-[#4e2a51] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah Baris Item
                  </button>
                </div>

                <div className="space-y-3">
                  {form.details.map((line, idx) => {
                    const lineSub = Number(line.qty || 0) * Number(line.estimasi_harga || 0);
                    return (
                      <div
                        key={line.key}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-slate-500">
                            Item #{idx + 1}
                          </span>
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-bold text-slate-800">
                              Subtotal: {formatRupiah(lineSub)}
                            </span>
                            {form.details.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((p) => ({
                                    ...p,
                                    details: p.details.filter((l) => l.key !== line.key),
                                  }))
                                }
                                className="p-1 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Hapus Baris"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                          <div className="md:col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">
                              Link Master Barang (Opsional)
                            </label>
                            <SearchableSelect
                              options={barangSelectOptions}
                              value={line.barang_id}
                              onChange={(val) => handleSelectBarang(line.key, val)}
                              placeholder="Pilih barang..."
                              allowClear
                              clearLabel="-- Input Manual --"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">
                              Nama Barang / Jasa <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={line.nama_barang}
                              onChange={(e) => updateLine(line.key, { nama_barang: e.target.value })}
                              placeholder="Contoh: Kabel XLR 10m"
                              className="w-full h-[38px] px-3 rounded-lg border border-slate-300 bg-white"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">Akun COA</label>
                            <SearchableSelect
                              options={coaSelectOptions}
                              value={line.coa_id}
                              onChange={(val) => updateLine(line.key, { coa_id: val })}
                              placeholder="Pilih akun COA..."
                              allowClear
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">
                              Vendor Referensi (Opsional)
                            </label>
                            <SearchableSelect
                              options={vendorSelectOptions}
                              value={line.preferred_vendor_id}
                              onChange={(val) => updateLine(line.key, { preferred_vendor_id: val })}
                              placeholder="Pilih vendor..."
                              allowClear
                            />
                          </div>

                          <div className="md:col-span-2">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">Qty *</label>
                            <input
                              type="number"
                              min={0.01}
                              step="any"
                              value={line.qty}
                              onChange={(e) => updateLine(line.key, { qty: e.target.value })}
                              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">Satuan</label>
                            <input
                              type="text"
                              value={line.satuan}
                              onChange={(e) => updateLine(line.key, { satuan: e.target.value })}
                              placeholder="Pcs / Unit / Box"
                              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">
                              Estimasi Harga (Rp)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={line.estimasi_harga}
                              onChange={(e) => updateLine(line.key, { estimasi_harga: e.target.value })}
                              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">Alasan / Spesifikasi</label>
                            <input
                              type="text"
                              value={line.alasan}
                              onChange={(e) => updateLine(line.key, { alasan: e.target.value })}
                              placeholder="Kebutuhan mendesak / spesifikasi"
                              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">
                              Lampiran URL (Opsional)
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={line.lampiran_url}
                                onChange={(e) => updateLine(line.key, { lampiran_url: e.target.value })}
                                placeholder="https://..."
                                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                              />
                              <label
                                className={`h-9 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 inline-flex items-center justify-center shrink-0 cursor-pointer ${
                                  uploadingLineKey === line.key ? 'opacity-50 pointer-events-none' : ''
                                }`}
                                title="Upload file lampiran"
                              >
                                <Upload className="w-3.5 h-3.5 text-slate-600" />
                                <input
                                  type="file"
                                  className="hidden"
                                  accept="image/*,.pdf"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) handleUploadLampiran(line.key, f);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Dark Sticky Footer */}
            <div className="sticky bottom-0 px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Batalkan
                </button>
                <div className="hidden sm:block">
                  <div className="text-[10px] uppercase tracking-wide text-slate-400">
                    Total Estimasi ({form.details.length} item)
                  </div>
                  <div className="text-sm font-mono font-extrabold text-emerald-400">
                    {formatRupiah(totalEstimasiForm)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => savePr(false)}
                  className="px-4 py-2 rounded-xl border border-slate-600 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  Simpan Draft
                </button>
                <button
                  type="button"
                  onClick={() => savePr(true)}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" /> Ajukan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Detail / Approval Modal */}
      {detailOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-5xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                    {detailData?.nomor_pr || 'Detail Permintaan'}
                  </h3>
                  {detailData && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        getPrStatusBadge(detailData.status).cls
                      }`}
                    >
                      {getPrStatusBadge(detailData.status).label}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {detailData?.nama_satelit || '-'} · {detailData?.nama_komisi || 'Tanpa Komisi'} · Tgl:{' '}
                  {formatDate(detailData?.tanggal_request)}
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

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
              {detailLoading || !detailData ? (
                <div className="py-12 text-center text-slate-400">Memuat rincian PR...</div>
              ) : (
                <>
                  <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Pemohon</div>
                      <div className="font-bold text-slate-800 mt-0.5">{detailData.pemohon_name || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Tgl Dibutuhkan</div>
                      <div className="font-bold text-slate-800 mt-0.5">
                        {formatDate(detailData.tanggal_dibutuhkan)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Anggaran</div>
                      <div className="font-bold text-slate-800 mt-0.5">
                        {detailData.kode_anggaran ? `${detailData.kode_anggaran}` : '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Total Estimasi</div>
                      <div className="font-mono font-extrabold text-[#3B1F3D] mt-0.5">
                        {formatRupiah(detailData.total_estimasi)}
                      </div>
                    </div>
                    {detailData.keterangan && (
                      <div className="col-span-2 sm:col-span-4 pt-2 border-t border-slate-100">
                        <div className="text-[10px] font-bold text-slate-400 uppercase">Keterangan</div>
                        <div className="text-slate-700 mt-0.5">{detailData.keterangan}</div>
                      </div>
                    )}
                  </div>

                  {/* Line Items Table (with approval checkboxes if reviewer) */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      Rincian Item ({detailData.details?.length || 0})
                    </h4>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                            {canApprove &&
                              ['DIAJUKAN', 'MENUNGGU_REVIEW', 'DISETUJUI_SEBAGIAN'].includes(detailData.status) && (
                                <th className="py-2.5 px-2.5 text-center w-10">Pilih</th>
                              )}
                            <th className="py-2.5 px-3">Barang / Jasa</th>
                            <th className="py-2.5 px-3">COA</th>
                            <th className="py-2.5 px-3 text-right">Qty</th>
                            <th className="py-2.5 px-3 text-right">Est. Harga</th>
                            <th className="py-2.5 px-3 text-right">Subtotal</th>
                            <th className="py-2.5 px-3 text-center">Status Item</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(detailData.details || []).map((l) => {
                            const checked = checkedDetailIds.includes(l.id);
                            return (
                              <tr key={l.id} className="hover:bg-slate-50/70">
                                {canApprove &&
                                  ['DIAJUKAN', 'MENUNGGU_REVIEW', 'DISETUJUI_SEBAGIAN'].includes(detailData.status) && (
                                    <td className="py-2.5 px-2.5 text-center">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={(e) => {
                                          if (e.target.checked) {
                                            setCheckedDetailIds((prev) => [...prev, l.id]);
                                          } else {
                                            setCheckedDetailIds((prev) => prev.filter((id) => id !== l.id));
                                          }
                                        }}
                                        className="w-4 h-4 accent-[#3B1F3D] cursor-pointer"
                                      />
                                    </td>
                                  )}
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-slate-800">{l.nama_barang}</div>
                                  {l.preferred_vendor_nama && (
                                    <div className="text-[10px] text-slate-500">Vendor: {l.preferred_vendor_nama}</div>
                                  )}
                                  {l.alasan && <div className="text-[10px] text-slate-400">{l.alasan}</div>}
                                  {l.lampiran_url && (
                                    <a
                                      href={l.lampiran_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 hover:underline mt-0.5"
                                    >
                                      <Paperclip className="w-3 h-3" /> Lampiran
                                    </a>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">
                                  {l.coa_kode ? `${l.coa_kode} - ${l.coa_nama || ''}` : '-'}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                                  {l.qty} {l.satuan}
                                  {l.qty_dipesan > 0 && (
                                    <div className="text-[10px] text-emerald-600">PO: {l.qty_dipesan}</div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                                  {formatRupiah(l.estimasi_harga)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap">
                                  {formatRupiah(l.subtotal)}
                                </td>
                                <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                  {l.is_approved ? (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                                      Disetujui
                                    </span>
                                  ) : detailData.status === 'DITOLAK' ||
                                    detailData.status === 'DISETUJUI_SEBAGIAN' ? (
                                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">
                                      Tidak Disetujui
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold">
                                      Menunggu
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Approval Note */}
                  {canApprove &&
                    ['DIAJUKAN', 'MENUNGGU_REVIEW', 'DISETUJUI_SEBAGIAN'].includes(detailData.status) && (
                      <div className="bg-white rounded-xl border border-amber-200 p-4 space-y-2">
                        <label className="font-extrabold text-slate-900 text-[11px] uppercase tracking-wide block">
                          Catatan Approval / Review
                        </label>
                        <textarea
                          rows={2}
                          value={approvalNote}
                          onChange={(e) => setApprovalNote(e.target.value)}
                          placeholder="Tambahkan catatan persetujuan atau alasan penolakan..."
                          className="w-full p-2.5 rounded-lg border border-slate-300"
                        />
                      </div>
                    )}

                  {detailData.catatan_approval &&
                    !['DIAJUKAN', 'MENUNGGU_REVIEW'].includes(detailData.status) && (
                      <div className="bg-white rounded-xl border border-slate-200 p-4">
                        <div className="text-[10px] font-bold text-slate-400 uppercase">Catatan Approval</div>
                        <div className="text-slate-700 mt-1">{detailData.catatan_approval}</div>
                        {detailData.disetujui_name && (
                          <div className="text-[10px] text-slate-400 mt-1">
                            Oleh: {detailData.disetujui_name} ({formatDate(detailData.disetujui_at)})
                          </div>
                        )}
                      </div>
                    )}

                  {/* Audit Logs */}
                  {detailData.audit_logs && detailData.audit_logs.length > 0 && (
                    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                      <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                        Riwayat Aktivitas
                      </h4>
                      <div className="space-y-1.5">
                        {detailData.audit_logs.map((log) => (
                          <div key={log.id} className="text-[11px] text-slate-600 flex items-start justify-between gap-2">
                            <span>
                              <span className="font-bold text-slate-800">{log.aksi}</span> ·{' '}
                              {log.keterangan || '-'}
                              {log.user_name ? ` (${log.user_name})` : ''}
                            </span>
                            <span className="text-slate-400 whitespace-nowrap">{formatDate(log.created_at)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {detailData && (
              <div className="sticky bottom-0 px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDetailOpen(false)}
                    className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    Tutup
                  </button>
                  {canCreate &&
                    !['BATAL', 'DITOLAK'].includes(detailData.status) &&
                    !(detailData.details || []).some((l) => l.qty_dipesan > 0) && (
                      <button
                        type="button"
                        onClick={() => handlePrAction(detailData, 'cancel')}
                        className="px-3.5 py-2 rounded-xl border border-rose-500/60 text-rose-300 hover:bg-rose-950/60 text-xs font-bold cursor-pointer"
                      >
                        Batalkan PR
                      </button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canCreate && detailData.status === 'DRAFT' && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(detailData)}
                        className="px-4 py-2 rounded-xl border border-slate-600 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Edit Draft
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrAction(detailData, 'submit')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" /> Ajukan
                      </button>
                    </>
                  )}

                  {canApprove &&
                    ['DIAJUKAN', 'MENUNGGU_REVIEW', 'DISETUJUI_SEBAGIAN'].includes(detailData.status) && (
                      <>
                        {['DIAJUKAN', 'MENUNGGU_REVIEW'].includes(detailData.status) && (
                          <button
                            type="button"
                            onClick={() => handlePrAction(detailData, 'reject')}
                            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Tolak
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handlePrAction(detailData, 'approve_partial')}
                          className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Setujui Sebagian ({checkedDetailIds.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrAction(detailData, 'approve')}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Setujui Penuh
                        </button>
                      </>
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
