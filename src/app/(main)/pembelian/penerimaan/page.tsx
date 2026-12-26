'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Edit3,
  Eye,
  PackageCheck,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';
import { SearchableSelect, SearchableSelectOption } from '@/components/ui/SearchableSelect';
import { useActiveSatelit } from '@/lib/activeSatelit';
import {
  GRN_KONDISI_OPTIONS,
  type GrnDetailInput,
  type GrnHeaderRow,
  type GrnKondisi,
  type GrnStatus,
  type GrnUpsertInput,
} from '@/components/pembelian/pembelianTypes';

interface AuthInfo {
  user_id?: number;
  satelit_id?: number;
  is_super_admin?: boolean;
  permissions?: string[];
}

interface SatelitOption {
  id: number;
  nama_satelit: string;
}

interface SublokasiOption {
  id: number;
  satelit_id: number;
  kode: string | null;
  nama: string;
}

interface KategoriBarangOption {
  id: number;
  kode: string;
  nama: string;
}

interface OpenPoDetailOption {
  id: number;
  po_id: number;
  barang_id: number | null;
  barang_kode: string | null;
  nama_barang: string;
  satuan: string;
  qty: number | string;
  qty_diterima: number | string;
}

interface OpenPoOption {
  id: number;
  nomor_po: string;
  vendor_id: number;
  nama_vendor: string;
  satelit_id: number;
  nama_satelit: string;
  status: string;
  details: OpenPoDetailOption[];
}

interface GrnLineForm {
  include: boolean;
  po_detail_id: number;
  barang_id: number | null;
  nama_barang: string;
  satuan: string;
  qty_dipesan: number;
  qty_sebelumnya: number;
  qty_diterima_baik: string;
  qty_bermasalah: string;
  kondisi: GrnKondisi;
  catatan_kondisi: string;
  foto_bukti_url: string;
  sync_inventaris: boolean;
  kategori_barang_id: string;
}

interface GrnFormState {
  id: number;
  nomor_grn: string;
  po_id: string;
  po_satelit_id: string;
  tanggal_terima: string;
  no_surat_jalan: string;
  sublokasi_id: string;
  catatan_umum: string;
  lampiran_url: string;
  details: GrnLineForm[];
}

const GRN_STATUS_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: 'Semua Status' },
  { value: 'DRAFT', label: 'DRAFT' },
  { value: 'DITERIMA_SEBAGIAN', label: 'DITERIMA SEBAGIAN' },
  { value: 'DITERIMA', label: 'DITERIMA' },
  { value: 'BATAL', label: 'BATAL' },
];

function getGrnStatusBadge(status: GrnStatus): { label: string; cls: string } {
  switch (status) {
    case 'DRAFT':
      return { label: 'DRAFT', cls: 'bg-slate-100 text-slate-700' };
    case 'DITERIMA_SEBAGIAN':
      return { label: 'SEBAGIAN', cls: 'bg-amber-100 text-amber-700' };
    case 'DITERIMA':
      return { label: 'DITERIMA', cls: 'bg-emerald-100 text-emerald-700' };
    case 'BATAL':
      return { label: 'BATAL', cls: 'bg-rose-100 text-rose-700' };
  }
}

function formatDate(val: string | null | undefined): string {
  if (!val) return '-';
  return val.slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function makeEmptyForm(): GrnFormState {
  return {
    id: 0,
    nomor_grn: '',
    po_id: '',
    po_satelit_id: '',
    tanggal_terima: todayIso(),
    no_surat_jalan: '',
    sublokasi_id: '',
    catatan_umum: '',
    lampiran_url: '',
    details: [],
  };
}

export default function PenerimaanBarangPage() {
  const { activeSatelitId } = useActiveSatelit();
  const [auth, setAuth] = useState<AuthInfo | null>(null);

  const [rows, setRows] = useState<GrnHeaderRow[]>([]);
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
  const [openPoOptions, setOpenPoOptions] = useState<OpenPoOption[]>([]);
  const [sublokasiOptions, setSublokasiOptions] = useState<SublokasiOption[]>([]);
  const [kategoriOptions, setKategoriOptions] = useState<KategoriBarangOption[]>([]);

  // Form Modal
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<GrnFormState>(makeEmptyForm());
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  // Detail Modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<GrnHeaderRow | null>(null);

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
  const canReceive = Boolean(
    auth?.is_super_admin ||
      auth?.permissions?.includes('pembelian_receive') ||
      auth?.permissions?.includes('pembelian_manage')
  );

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

        const [satRes, katRes] = await Promise.all([
          fetch('/api/pembelian/options?type=satelit'),
          fetch('/api/pembelian/options?type=kategori_barang'),
        ]);
        if (!active) return;
        const satJson = satRes.ok ? ((await satRes.json()) as { success?: boolean; data?: SatelitOption[] }) : null;
        const katJson = katRes.ok ? ((await katRes.json()) as { success?: boolean; data?: KategoriBarangOption[] }) : null;
        if (satJson?.success && Array.isArray(satJson.data)) setSatelitOptions(satJson.data);
        if (katJson?.success && Array.isArray(katJson.data)) setKategoriOptions(katJson.data);
      } catch (e) {
        console.error('[PembelianGRN] init error:', e);
      }
    };
    loadInit();
    return () => {
      active = false;
    };
  }, [activeSatelitId]);

  // Load sublokasi when selected PO's satelit changes
  useEffect(() => {
    if (!formOpen || !form.po_satelit_id) return;
    let active = true;
    fetch(`/api/pembelian/options?type=sublokasi&satelit_id=${form.po_satelit_id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { success?: boolean; data?: SublokasiOption[] } | null) => {
        if (active && json?.success && Array.isArray(json.data)) {
          setSublokasiOptions(json.data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [formOpen, form.po_satelit_id]);

  const loadOpenPos = useCallback(
    async (satId?: string) => {
      const qs = new URLSearchParams({ type: 'open_po' });
      if (satId) qs.set('satelit_id', satId);
      const res = await fetch(`/api/pembelian/options?${qs.toString()}`);
      const json = (await res.json()) as { success?: boolean; data?: OpenPoOption[] };
      if (json.success && Array.isArray(json.data)) {
        setOpenPoOptions(json.data);
        return json.data;
      }
      setOpenPoOptions([]);
      return [];
    },
    []
  );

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

      const res = await fetch(`/api/pembelian/grn?${qs.toString()}`);
      const json = (await res.json()) as {
        success?: boolean;
        data?: GrnHeaderRow[];
        meta?: { total?: number; summary?: Record<string, number> };
      };
      if (json.success) {
        setRows(json.data || []);
        setTotal(Number(json.meta?.total ?? 0));
        setSummary(json.meta?.summary || {});
      }
    } catch (e) {
      console.error('[PembelianGRN] load error:', e);
    } finally {
      setLoading(false);
    }
  }, [auth, canMultiSatelit, offset, satelitFilter, search, statusFilter]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const poSelectOptions: SearchableSelectOption[] = useMemo(
    () =>
      openPoOptions
        .filter((po) => {
          if (form.id > 0 && String(po.id) === form.po_id) return true;
          return po.details.some((d) => Number(d.qty) > Number(d.qty_diterima));
        })
        .map((po) => ({
          value: po.id,
          label: `${po.nomor_po} · ${po.nama_vendor}`,
          sublabel: `${po.nama_satelit} · Status: ${po.status}`,
        })),
    [openPoOptions, form.id, form.po_id]
  );

  const totals = useMemo(() => {
    let itemCount = 0;
    let totalBaik = 0;
    let totalBermasalah = 0;
    for (const d of form.details) {
      if (!d.include) continue;
      itemCount++;
      totalBaik += Math.max(0, Number(d.qty_diterima_baik || 0));
      totalBermasalah += Math.max(0, Number(d.qty_bermasalah || 0));
    }
    return { itemCount, totalBaik, totalBermasalah };
  }, [form.details]);

  const openCreate = async () => {
    setForm(makeEmptyForm());
    setFormOpen(true);
    const effectiveSat = canMultiSatelit ? satelitFilter : String(auth?.satelit_id || '');
    await loadOpenPos(effectiveSat || undefined);
  };

  const handleSelectPo = (poIdStr: string) => {
    if (!poIdStr) {
      setForm((p) => ({ ...p, po_id: '', po_satelit_id: '', sublokasi_id: '', details: [] }));
      return;
    }
    const found = openPoOptions.find((po) => String(po.id) === poIdStr);
    if (!found) return;
    const lines: GrnLineForm[] = found.details.map((d) => {
      const qtyDipesan = Number(d.qty || 0);
      const qtySebelumnya = Number(d.qty_diterima || 0);
      const sisa = Math.max(0, qtyDipesan - qtySebelumnya);
      return {
        include: sisa > 0,
        po_detail_id: d.id,
        barang_id: d.barang_id,
        nama_barang: d.nama_barang,
        satuan: d.satuan || 'Pcs',
        qty_dipesan: qtyDipesan,
        qty_sebelumnya: qtySebelumnya,
        qty_diterima_baik: sisa > 0 ? String(sisa) : '0',
        qty_bermasalah: '0',
        kondisi: 'Baik',
        catatan_kondisi: '',
        foto_bukti_url: '',
        sync_inventaris: false,
        kategori_barang_id: kategoriOptions[0] ? String(kategoriOptions[0].id) : '',
      };
    });
    setForm((p) => ({
      ...p,
      po_id: poIdStr,
      po_satelit_id: String(found.satelit_id),
      sublokasi_id: '',
      details: lines,
    }));
  };

  const openEdit = async (row: GrnHeaderRow) => {
    if (row.status !== 'DRAFT') return;
    setSubmitState({ status: 'loading', message: 'Memuat detail GRN...' });
    try {
      const [detailRes, poList] = await Promise.all([
        fetch(`/api/pembelian/grn/${row.id}`),
        loadOpenPos(String(row.satelit_id)),
      ]);
      const json = (await detailRes.json()) as { success?: boolean; data?: GrnHeaderRow; message?: string };
      if (!detailRes.ok || !json.success || !json.data) {
        throw new Error(json.message || 'Gagal memuat detail GRN');
      }
      const d = json.data;
      const existingByPoDetail = new Map((d.details || []).map((l) => [l.po_detail_id, l]));
      const poRef = poList.find((p) => p.id === d.po_id);

      const mergedLines: GrnLineForm[] = poRef
        ? poRef.details.map((pod) => {
            const ex = existingByPoDetail.get(pod.id);
            const qtyDipesan = Number(pod.qty || 0);
            const qtySebelumnya = Number(pod.qty_diterima || 0);
            return {
              include: Boolean(ex),
              po_detail_id: pod.id,
              barang_id: ex?.barang_id ?? pod.barang_id,
              nama_barang: ex?.nama_barang || pod.nama_barang,
              satuan: ex?.satuan || pod.satuan || 'Pcs',
              qty_dipesan: qtyDipesan,
              qty_sebelumnya: qtySebelumnya,
              qty_diterima_baik: ex ? String(ex.qty_diterima_baik) : '0',
              qty_bermasalah: ex ? String(ex.qty_bermasalah) : '0',
              kondisi: ex?.kondisi || 'Baik',
              catatan_kondisi: ex?.catatan_kondisi || '',
              foto_bukti_url: ex?.foto_bukti_url || '',
              sync_inventaris: Boolean(ex?.sync_inventaris),
              kategori_barang_id: kategoriOptions[0] ? String(kategoriOptions[0].id) : '',
            };
          })
        : (d.details || []).map((ex) => ({
            include: true,
            po_detail_id: ex.po_detail_id,
            barang_id: ex.barang_id,
            nama_barang: ex.nama_barang,
            satuan: ex.satuan || 'Pcs',
            qty_dipesan: Number(ex.qty_dipesan),
            qty_sebelumnya: Number(ex.qty_sebelumnya),
            qty_diterima_baik: String(ex.qty_diterima_baik),
            qty_bermasalah: String(ex.qty_bermasalah),
            kondisi: ex.kondisi,
            catatan_kondisi: ex.catatan_kondisi || '',
            foto_bukti_url: ex.foto_bukti_url || '',
            sync_inventaris: Boolean(ex.sync_inventaris),
            kategori_barang_id: kategoriOptions[0] ? String(kategoriOptions[0].id) : '',
          }));

      setForm({
        id: d.id,
        nomor_grn: d.nomor_grn,
        po_id: String(d.po_id),
        po_satelit_id: String(d.satelit_id),
        tanggal_terima: formatDate(d.tanggal_terima),
        no_surat_jalan: d.no_surat_jalan || '',
        sublokasi_id: d.sublokasi_id ? String(d.sublokasi_id) : '',
        catatan_umum: d.catatan_umum || '',
        lampiran_url: d.lampiran_url || '',
        details: mergedLines,
      });
      setSubmitState({ status: 'idle', message: '' });
      setDetailOpen(false);
      setFormOpen(true);
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal memuat detail GRN',
      });
    }
  };

  const openDetail = async (row: GrnHeaderRow) => {
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/pembelian/grn/${row.id}`);
      const json = (await res.json()) as { success?: boolean; data?: GrnHeaderRow };
      if (json.success && json.data) setDetailData(json.data);
      else setDetailData(row);
    } catch {
      setDetailData(row);
    } finally {
      setDetailLoading(false);
    }
  };

  const updateLine = (poDetailId: number, patch: Partial<GrnLineForm>) => {
    setForm((prev) => ({
      ...prev,
      details: prev.details.map((l) => (l.po_detail_id === poDetailId ? { ...l, ...patch } : l)),
    }));
  };

  const uploadFile = async (key: string, file: File, onSuccess: (url: string) => void) => {
    setUploadingKey(key);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('bucket', 'inventaris');
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const json = (await res.json()) as { success?: boolean; url?: string; message?: string };
      if (!res.ok || !json.success || !json.url) {
        throw new Error(json.message || 'Gagal mengunggah file');
      }
      onSuccess(json.url);
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengunggah file (tempel URL manual jika perlu)',
      });
    } finally {
      setUploadingKey(null);
    }
  };

  const saveGrn = async (alsoPost: boolean) => {
    if (!form.po_id) {
      setSubmitState({ status: 'error', message: 'Pilih Purchase Order (PO) terlebih dahulu' });
      return;
    }
    if (!form.tanggal_terima) {
      setSubmitState({ status: 'error', message: 'Tanggal terima wajib diisi' });
      return;
    }

    const activeLines = form.details.filter((l) => l.include);
    if (activeLines.length === 0) {
      setSubmitState({ status: 'error', message: 'Centang minimal 1 item untuk diterima' });
      return;
    }

    const detailsPayload: GrnDetailInput[] = [];
    const kategoriByPoDetail = new Map<number, number>();
    for (const l of activeLines) {
      const qtyBaik = Math.max(0, Number(l.qty_diterima_baik || 0));
      const qtyBermasalah = Math.max(0, Number(l.qty_bermasalah || 0));
      const sisa = Math.max(0, l.qty_dipesan - l.qty_sebelumnya);
      if (qtyBaik <= 0 && qtyBermasalah <= 0) {
        setSubmitState({
          status: 'error',
          message: `Item "${l.nama_barang}": Qty baik atau bermasalah harus > 0`,
        });
        return;
      }
      if (qtyBaik > sisa + 0.0001) {
        setSubmitState({
          status: 'error',
          message: `Item "${l.nama_barang}": Qty baik (${qtyBaik}) melebihi sisa PO (${sisa})`,
        });
        return;
      }
      if (l.sync_inventaris && !l.barang_id && l.kategori_barang_id) {
        kategoriByPoDetail.set(l.po_detail_id, Number(l.kategori_barang_id));
      }
      detailsPayload.push({
        po_detail_id: l.po_detail_id,
        barang_id: l.barang_id,
        nama_barang: l.nama_barang,
        satuan: l.satuan,
        qty_diterima_baik: qtyBaik,
        qty_bermasalah: qtyBermasalah,
        kondisi: l.kondisi,
        catatan_kondisi: l.catatan_kondisi.trim() || null,
        foto_bukti_url: l.foto_bukti_url.trim() || null,
        sync_inventaris: l.sync_inventaris,
      });
    }

    const payload: GrnUpsertInput = {
      po_id: Number(form.po_id),
      sublokasi_id: form.sublokasi_id ? Number(form.sublokasi_id) : null,
      tanggal_terima: form.tanggal_terima,
      no_surat_jalan: form.no_surat_jalan.trim() || null,
      lampiran_url: form.lampiran_url.trim() || null,
      catatan_umum: form.catatan_umum.trim() || null,
      details: detailsPayload,
    };

    setSubmitState({
      status: 'loading',
      message: alsoPost ? 'Menyimpan & memposting penerimaan...' : 'Menyimpan draft GRN...',
    });

    try {
      const isEdit = form.id > 0;
      const res = await fetch(isEdit ? `/api/pembelian/grn/${form.id}` : '/api/pembelian/grn', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { success?: boolean; data?: GrnHeaderRow; message?: string };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.message || 'Gagal menyimpan GRN');
      }

      let finalMsg = json.message || 'GRN berhasil disimpan';
      if (alsoPost) {
        const kategoriMap: Record<string, number> = {};
        for (const savedLine of json.data.details || []) {
          const katId = kategoriByPoDetail.get(savedLine.po_detail_id);
          if (katId) kategoriMap[String(savedLine.id)] = katId;
        }
        const postRes = await fetch(`/api/pembelian/grn/${json.data.id}/post`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'post',
            kategori_barang_map: Object.keys(kategoriMap).length > 0 ? kategoriMap : undefined,
          }),
        });
        const postJson = (await postRes.json()) as { success?: boolean; message?: string };
        if (!postRes.ok || !postJson.success) {
          throw new Error(postJson.message || 'Draft GRN tersimpan, namun gagal diposting');
        }
        finalMsg = postJson.message || `GRN ${json.data.nomor_grn} berhasil diposting`;
      }

      setSubmitState({ status: 'success', message: finalMsg });
      setFormOpen(false);
      loadList();
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan GRN',
      });
    }
  };

  const handleGrnAction = async (grn: GrnHeaderRow, action: 'post' | 'cancel') => {
    setSubmitState({
      status: 'loading',
      message: action === 'post' ? 'Memposting penerimaan barang...' : 'Membatalkan GRN...',
    });
    try {
      const res = await fetch(`/api/pembelian/grn/${grn.id}/post`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { success?: boolean; message?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Gagal memperbarui status GRN');
      }
      setSubmitState({ status: 'success', message: json.message || 'Status GRN diperbarui' });
      setDetailOpen(false);
      loadList();
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal memperbarui status GRN',
      });
    }
  };

  const handleDelete = (row: GrnHeaderRow) => {
    setConfirmState({
      isOpen: true,
      title: 'Hapus Draft GRN?',
      message: `Draft GRN "${row.nomor_grn}" akan dihapus permanen.`,
      variant: 'danger',
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Menghapus draft GRN...' });
        try {
          const res = await fetch(`/api/pembelian/grn/${row.id}`, { method: 'DELETE' });
          const json = (await res.json()) as { success?: boolean; message?: string };
          if (!res.ok || !json.success) throw new Error(json.message || 'Gagal menghapus GRN');
          setSubmitState({ status: 'success', message: json.message || 'Draft GRN dihapus' });
          loadList();
        } catch (err: unknown) {
          setSubmitState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Gagal menghapus GRN',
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
            <PackageCheck className="w-6 h-6 text-[#3B1F3D]" />
            <span>Penerimaan Barang (GRN)</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Catat barang diterima baik maupun bermasalah dari PO, unggah bukti surat jalan, dan sinkronkan ke Master Barang.
          </p>
        </div>
        {canReceive && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Buat Penerimaan Baru
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Total GRN</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{summary.total_count ?? total}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#3B1F3D] flex items-center justify-center shrink-0">
            <PackageCheck className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Draft</div>
          <div className="text-2xl font-extrabold text-slate-800 mt-1">{summary.draft_count ?? 0}</div>
          <div className="text-[11px] text-slate-400">Menunggu posting</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wide">Diterima Sebagian</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">{summary.partial_count ?? 0}</div>
          <div className="text-[11px] text-amber-600">Parsial dari PO</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">Diterima Penuh</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">{summary.received_count ?? 0}</div>
          <div className="text-[11px] text-emerald-600">Selesai diterima</div>
        </div>
      </div>

      {/* Filter & Table */}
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
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white disabled:bg-slate-100"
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
              {GRN_STATUS_FILTER_OPTIONS.map((opt) => (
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
              placeholder="Cari Nomor GRN, PO, Surat Jalan..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-[#3B1F3D]"
            />
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-3">ID GRN</th>
                <th className="py-3 px-3">No. PO</th>
                <th className="py-3 px-3">Vendor</th>
                <th className="py-3 px-3">Tgl Terima</th>
                <th className="py-3 px-3">Surat Jalan</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Memuat data GRN...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Belum ada dokumen Penerimaan Barang yang sesuai filter.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const badge = getGrnStatusBadge(r.status);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-mono font-bold text-[#3B1F3D] whitespace-nowrap">
                        <button type="button" onClick={() => openDetail(r)} className="hover:underline cursor-pointer">
                          {r.nomor_grn}
                        </button>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {r.nomor_po || '-'}
                      </td>
                      <td className="py-3 px-3 text-slate-800 font-semibold">
                        <div>{r.nama_vendor || '-'}</div>
                        <div className="text-[10px] font-normal text-slate-400">{r.nama_satelit || '-'}</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600">
                        <div>{formatDate(r.tanggal_terima)}</div>
                        <div className="text-[10px] text-slate-400">
                          Baik: {r.total_qty_baik ?? 0}
                          {(r.total_qty_bermasalah ?? 0) > 0 ? ` · Bermasalah: ${r.total_qty_bermasalah}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-600">{r.no_surat_jalan || '-'}</td>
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
                            title="Lihat Detail GRN"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canReceive && r.status === 'DRAFT' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(r)}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                                title="Edit Draft GRN"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(r)}
                                className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Hapus Draft GRN"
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

      {/* Create / Edit GRN Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-6xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[#3B1F3D] shrink-0">
                  <PackageCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    {form.id ? `Edit Penerimaan Barang (${form.nomor_grn})` : 'Buat Penerimaan Barang (GRN) Baru'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Pilih PO terbuka untuk memuat daftar item. Pisahkan jumlah baik &amp; bermasalah bila diperlukan.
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
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px] pb-2 border-b border-slate-100">
                  1. Referensi PO &amp; Surat Jalan
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 lg:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1">
                      Purchase Order (PO) <span className="text-rose-500">*</span>
                    </label>
                    <SearchableSelect
                      options={poSelectOptions}
                      value={form.po_id}
                      disabled={form.id > 0}
                      onChange={handleSelectPo}
                      placeholder="-- Pilih PO Terbuka --"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Tanggal Terima <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={form.tanggal_terima}
                      onChange={(e) => setForm((p) => ({ ...p, tanggal_terima: e.target.value }))}
                      className="w-full h-[38px] px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">No. Surat Jalan Vendor</label>
                    <input
                      type="text"
                      value={form.no_surat_jalan}
                      onChange={(e) => setForm((p) => ({ ...p, no_surat_jalan: e.target.value }))}
                      placeholder="Contoh: SJ/2026/001"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Sublokasi Penyimpanan</label>
                    <select
                      value={form.sublokasi_id}
                      onChange={(e) => setForm((p) => ({ ...p, sublokasi_id: e.target.value }))}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">-- Pilih Sublokasi (Opsional) --</option>
                      {sublokasiOptions.map((sub) => (
                        <option key={sub.id} value={String(sub.id)}>
                          {sub.kode ? `${sub.kode} - ` : ''}{sub.nama}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Lampiran Surat Jalan (URL)</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={form.lampiran_url}
                        onChange={(e) => setForm((p) => ({ ...p, lampiran_url: e.target.value }))}
                        placeholder="https://..."
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300"
                      />
                      <label
                        className={`h-9 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 inline-flex items-center justify-center shrink-0 cursor-pointer ${
                          uploadingKey === 'header' ? 'opacity-50 pointer-events-none' : ''
                        }`}
                        title="Upload Surat Jalan"
                      >
                        <Upload className="w-3.5 h-3.5 text-slate-600" />
                        <input
                          type="file"
                          className="hidden"
                          accept="image/*,.pdf"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) uploadFile('header', f, (url) => setForm((p) => ({ ...p, lampiran_url: url })));
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="font-bold text-slate-700 block mb-1">Catatan Umum Penerimaan</label>
                    <input
                      type="text"
                      value={form.catatan_umum}
                      onChange={(e) => setForm((p) => ({ ...p, catatan_umum: e.target.value }))}
                      placeholder="Kondisi kemasan, nama kurir, atau catatan pemeriksaan"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>
              </section>

              {/* Lines */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="pb-2 border-b border-slate-100">
                  <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                    2. Daftar Pemeriksaan Item PO ({form.details.length})
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Qty diterima baik akan menambah progres PO. Centang &quot;Sinkron Master Barang&quot; untuk menambahkan stok otomatis saat diposting.
                  </p>
                </div>

                {form.details.length === 0 ? (
                  <div className="py-8 text-center text-slate-400">
                    Pilih PO di atas untuk memuat item pesanan.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {form.details.map((l) => {
                      const sisa = Math.max(0, l.qty_dipesan - l.qty_sebelumnya);
                      const hasProblem = Number(l.qty_bermasalah || 0) > 0;
                      return (
                        <div
                          key={l.po_detail_id}
                          className={`p-3 rounded-xl border space-y-2.5 transition-colors ${
                            !l.include
                              ? 'border-slate-200 bg-slate-50/50 opacity-60'
                              : hasProblem
                                ? 'border-amber-300 bg-amber-50/40'
                                : 'border-slate-200 bg-slate-50/70'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={l.include}
                                onChange={(e) => updateLine(l.po_detail_id, { include: e.target.checked })}
                                className="w-4 h-4 accent-[#3B1F3D]"
                              />
                              <span className="font-extrabold text-slate-900">{l.nama_barang}</span>
                            </label>
                            <div className="flex items-center gap-3 text-[11px] text-slate-600 font-mono">
                              <span>PO: {l.qty_dipesan} {l.satuan}</span>
                              <span>Diterima sblm: {l.qty_sebelumnya}</span>
                              <span className="font-bold text-[#3B1F3D]">Sisa: {sisa}</span>
                            </div>
                          </div>

                          {l.include && (
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                              <div className="md:col-span-2">
                                <label className="text-[10px] font-bold text-emerald-700 block mb-1">
                                  Qty Diterima Baik
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={sisa}
                                  step="any"
                                  value={l.qty_diterima_baik}
                                  onChange={(e) =>
                                    updateLine(l.po_detail_id, { qty_diterima_baik: e.target.value })
                                  }
                                  className="w-full h-9 px-2.5 rounded-lg border border-emerald-300 bg-white font-mono"
                                />
                              </div>
                              <div className="md:col-span-2">
                                <label className="text-[10px] font-bold text-amber-700 block mb-1">
                                  Qty Bermasalah
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={l.qty_bermasalah}
                                  onChange={(e) =>
                                    updateLine(l.po_detail_id, { qty_bermasalah: e.target.value })
                                  }
                                  className="w-full h-9 px-2.5 rounded-lg border border-amber-300 bg-white font-mono"
                                />
                              </div>
                              <div className="md:col-span-2">
                                <label className="text-[10px] font-bold text-slate-500 block mb-1">Kondisi</label>
                                <select
                                  value={l.kondisi}
                                  onChange={(e) =>
                                    updateLine(l.po_detail_id, { kondisi: e.target.value as GrnKondisi })
                                  }
                                  className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white"
                                >
                                  {GRN_KONDISI_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="md:col-span-3">
                                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                                  Catatan Kondisi
                                </label>
                                <input
                                  type="text"
                                  value={l.catatan_kondisi}
                                  onChange={(e) =>
                                    updateLine(l.po_detail_id, { catatan_kondisi: e.target.value })
                                  }
                                  placeholder="Jelaskan kondisi / kerusakan"
                                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                                />
                              </div>
                              <div className="md:col-span-3">
                                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                                  Foto Bukti URL {hasProblem ? '(disarankan)' : '(opsional)'}
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={l.foto_bukti_url}
                                    onChange={(e) =>
                                      updateLine(l.po_detail_id, { foto_bukti_url: e.target.value })
                                    }
                                    placeholder="https://..."
                                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                                  />
                                  <label
                                    className={`h-9 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 inline-flex items-center justify-center shrink-0 cursor-pointer ${
                                      uploadingKey === `line-${l.po_detail_id}` ? 'opacity-50 pointer-events-none' : ''
                                    }`}
                                    title="Upload Foto Bukti"
                                  >
                                    <Upload className="w-3.5 h-3.5 text-slate-600" />
                                    <input
                                      type="file"
                                      className="hidden"
                                      accept="image/*"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) {
                                          uploadFile(`line-${l.po_detail_id}`, f, (url) =>
                                            updateLine(l.po_detail_id, { foto_bukti_url: url })
                                          );
                                        }
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                </div>
                              </div>

                              <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                                <div className="flex flex-wrap items-center gap-3">
                                  <label className="inline-flex items-center gap-2 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={l.sync_inventaris}
                                      onChange={(e) =>
                                        updateLine(l.po_detail_id, { sync_inventaris: e.target.checked })
                                      }
                                      className="w-4 h-4 accent-emerald-600"
                                    />
                                    <span className="font-bold text-slate-700">
                                      Sinkronkan qty baik ke Master Barang
                                    </span>
                                  </label>
                                  {l.sync_inventaris && !l.barang_id && kategoriOptions.length > 0 && (
                                    <select
                                      value={l.kategori_barang_id}
                                      onChange={(e) =>
                                        updateLine(l.po_detail_id, { kategori_barang_id: e.target.value })
                                      }
                                      className="h-8 px-2 rounded-lg border border-emerald-300 bg-white text-[11px]"
                                    >
                                      {kategoriOptions.map((k) => (
                                        <option key={k.id} value={String(k.id)}>
                                          Kategori: {k.kode} - {k.nama}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                                {hasProblem && !l.foto_bukti_url && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700">
                                    <AlertTriangle className="w-3.5 h-3.5" /> Disarankan lampirkan foto bukti untuk item bermasalah
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Sticky Dark Footer */}
            <div className="sticky bottom-0 px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Batalkan
                </button>
                <div className="hidden sm:flex items-center gap-4 text-[11px]">
                  <span>
                    <span className="text-slate-400">Item: </span>
                    <span className="font-bold">{totals.itemCount}</span>
                  </span>
                  <span>
                    <span className="text-slate-400">Baik: </span>
                    <span className="font-mono font-bold text-emerald-400">{totals.totalBaik}</span>
                  </span>
                  <span>
                    <span className="text-slate-400">Bermasalah: </span>
                    <span className="font-mono font-bold text-amber-400">{totals.totalBermasalah}</span>
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => saveGrn(false)}
                  className="px-4 py-2 rounded-xl border border-slate-600 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  Simpan Draft
                </button>
                <button
                  type="button"
                  onClick={() => saveGrn(true)}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Posting Penerimaan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {detailOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-5xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                    {detailData?.nomor_grn || 'Detail GRN'}
                  </h3>
                  {detailData && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        getGrnStatusBadge(detailData.status).cls
                      }`}
                    >
                      {getGrnStatusBadge(detailData.status).label}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  PO: {detailData?.nomor_po || '-'} · {detailData?.nama_vendor || '-'} · Tgl:{' '}
                  {formatDate(detailData?.tanggal_terima)}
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
                <div className="py-12 text-center text-slate-400">Memuat rincian GRN...</div>
              ) : (
                <>
                  <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Satelit</div>
                      <div className="font-bold text-slate-800 mt-0.5">{detailData.nama_satelit || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Sublokasi</div>
                      <div className="font-bold text-slate-800 mt-0.5">{detailData.nama_sublokasi || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">No. Surat Jalan</div>
                      <div className="font-bold text-slate-800 mt-0.5">{detailData.no_surat_jalan || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Lampiran</div>
                      {detailData.lampiran_url ? (
                        <a
                          href={detailData.lampiran_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline mt-0.5"
                        >
                          <Paperclip className="w-3.5 h-3.5" /> Lihat Dokumen
                        </a>
                      ) : (
                        <div className="text-slate-400 mt-0.5">-</div>
                      )}
                    </div>
                    {detailData.catatan_umum && (
                      <div className="col-span-2 sm:col-span-4 pt-2 border-t border-slate-100">
                        <div className="text-[10px] font-bold text-slate-400 uppercase">Catatan Umum</div>
                        <div className="text-slate-700 mt-0.5">{detailData.catatan_umum}</div>
                      </div>
                    )}
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      Rincian Penerimaan Item ({detailData.details?.length || 0})
                    </h4>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                            <th className="py-2.5 px-3">Barang</th>
                            <th className="py-2.5 px-3 text-right">Qty PO</th>
                            <th className="py-2.5 px-3 text-right">Baik</th>
                            <th className="py-2.5 px-3 text-right">Bermasalah</th>
                            <th className="py-2.5 px-3">Kondisi</th>
                            <th className="py-2.5 px-3">Inventaris</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(detailData.details || []).map((l) => (
                            <tr key={l.id}>
                              <td className="py-2.5 px-3">
                                <div className="font-bold text-slate-800">{l.nama_barang}</div>
                                {l.catatan_kondisi && (
                                  <div className="text-[10px] text-slate-500">{l.catatan_kondisi}</div>
                                )}
                                {l.foto_bukti_url && (
                                  <a
                                    href={l.foto_bukti_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 hover:underline mt-0.5"
                                  >
                                    <Paperclip className="w-3 h-3" /> Foto Bukti
                                  </a>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                                {l.qty_dipesan} {l.satuan}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                                {l.qty_diterima_baik}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-700">
                                {l.qty_bermasalah}
                              </td>
                              <td className="py-2.5 px-3">{l.kondisi}</td>
                              <td className="py-2.5 px-3">
                                {l.synced_barang_kode ? (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                                    Synced: {l.synced_barang_kode}
                                  </span>
                                ) : l.sync_inventaris ? (
                                  <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 text-[10px] font-bold">
                                    Akan Disinkron
                                  </span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {detailData.audit_logs && detailData.audit_logs.length > 0 && (
                    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                      <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                        Riwayat Aktivitas
                      </h4>
                      <div className="space-y-1.5">
                        {detailData.audit_logs.map((log) => (
                          <div key={log.id} className="text-[11px] text-slate-600 flex items-start justify-between gap-2">
                            <span>
                              <span className="font-bold text-slate-800">{log.aksi}</span> · {log.keterangan || '-'}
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
                  {canReceive && detailData.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          isOpen: true,
                          title: 'Batalkan Draft GRN?',
                          message: `GRN "${detailData.nomor_grn}" akan dibatalkan.`,
                          variant: 'danger',
                          onConfirm: () => {
                            setConfirmState((p) => ({ ...p, isOpen: false }));
                            handleGrnAction(detailData, 'cancel');
                          },
                        })
                      }
                      className="px-3.5 py-2 rounded-xl border border-rose-500/60 text-rose-300 hover:bg-rose-950/60 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Batalkan
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canReceive && detailData.status === 'DRAFT' && (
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
                        onClick={() => handleGrnAction(detailData, 'post')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Posting Penerimaan
                      </button>
                    </>
                  )}
                  {['DITERIMA_SEBAGIAN', 'DITERIMA'].includes(detailData.status) && (
                    <Link
                      href="/pembelian/retur"
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Buat Retur Barang
                    </Link>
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
