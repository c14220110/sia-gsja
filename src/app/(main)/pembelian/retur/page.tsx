'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Edit3,
  Eye,
  Minus,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { useActiveSatelit } from '@/lib/activeSatelit';
import {
  RETUR_ALASAN_OPTIONS,
  type PembelianListMeta,
  type ReturHeaderRow,
  type ReturResolusi,
  type ReturStatus,
  type ReturUpsertInput,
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
}

interface SublokasiOption {
  id: number;
  satelit_id: number;
  kode: string;
  nama: string;
}

interface OpenGrnDetailOption {
  id: number;
  grn_id: number;
  po_detail_id: number;
  barang_id: number | null;
  coa_id: number | null;
  harga_satuan: number | string;
  nama_barang: string;
  satuan: string;
  qty_diterima_baik: number | string;
  qty_bermasalah: number | string;
  qty_sudah_retur: number | string;
}

interface OpenGrnOption {
  id: number;
  nomor_grn: string;
  po_id: number;
  nomor_po: string;
  vendor_id: number;
  nama_vendor: string;
  satelit_id: number;
  nama_satelit: string | null;
  sublokasi_id: number | null;
  tanggal_terima: string;
  status: string;
  details: OpenGrnDetailOption[];
}

interface UnpaidFakturOption {
  id: number;
  nomor_faktur: string;
  no_faktur_vendor: string | null;
  sisa_hutang: number | string;
  status: string;
}

interface ReturLineSelection {
  grn_detail_id: number;
  barang_id: number | null;
  coa_id: number | null;
  nama_barang: string;
  satuan: string;
  qty_diterima: number;
  qty_sudah_retur: number;
  sisa_retur: number;
  harga_satuan: number;
  checked: boolean;
  qty_retur: string;
  alasan_retur: string;
  catatan: string;
}

interface ReturFormState {
  id: number;
  grn_id: string;
  faktur_id: string;
  sublokasi_id: string;
  tanggal_retur: string;
  resolusi: ReturResolusi;
  kas_bank_coa_id: string;
  no_surat_jalan_retur: string;
  dokumen_credit_note: string;
  info_kurir: string;
  catatan: string;
}

const PAGE_LIMIT = 20;

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'Semua Status' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'MENUNGGU_PICKUP', label: 'Menunggu Pick-Up' },
  { value: 'SELESAI', label: 'Selesai' },
  { value: 'BATAL', label: 'Batal' },
];

const RESOLUSI_OPTIONS: Array<{ value: ReturResolusi; label: string; desc: string }> = [
  { value: 'POTONG_HUTANG', label: 'Potong Hutang', desc: 'Mengurangi sisa hutang pada faktur referensi' },
  { value: 'REFUND', label: 'Refund', desc: 'Dana dikembalikan ke akun Kas / Bank' },
  { value: 'TUKAR_BARANG', label: 'Tukar Barang', desc: 'Penggantian fisik barang tanpa jurnal kas' },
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

function getStatusBadge(status: ReturStatus): { label: string; className: string } {
  switch (status) {
    case 'DRAFT':
      return { label: 'DRAFT', className: 'bg-slate-100 text-slate-700 border border-slate-200' };
    case 'MENUNGGU_PICKUP':
      return { label: 'MENUNGGU PICK-UP', className: 'bg-amber-100 text-amber-800 border border-amber-200' };
    case 'SELESAI':
      return { label: 'SELESAI', className: 'bg-emerald-100 text-emerald-800 border border-emerald-200' };
    case 'BATAL':
      return { label: 'BATAL', className: 'bg-rose-100 text-rose-700 border border-rose-200' };
    default:
      return { label: status, className: 'bg-slate-100 text-slate-700 border border-slate-200' };
  }
}

function getResolusiBadge(resolusi: ReturResolusi): { label: string; className: string } {
  switch (resolusi) {
    case 'POTONG_HUTANG':
      return { label: 'Potong Hutang', className: 'bg-violet-100 text-violet-800' };
    case 'REFUND':
      return { label: 'Refund', className: 'bg-sky-100 text-sky-800' };
    case 'TUKAR_BARANG':
      return { label: 'Tukar Barang', className: 'bg-slate-200 text-slate-800' };
    default:
      return { label: resolusi, className: 'bg-slate-100 text-slate-700' };
  }
}

function makeEmptyForm(): ReturFormState {
  return {
    id: 0,
    grn_id: '',
    faktur_id: '',
    sublokasi_id: '',
    tanggal_retur: todayStr(),
    resolusi: 'POTONG_HUTANG',
    kas_bank_coa_id: '',
    no_surat_jalan_retur: '',
    dokumen_credit_note: '',
    info_kurir: '',
    catatan: '',
  };
}

export default function ReturPembelianPage() {
  const { activeSatelitId } = useActiveSatelit();

  const [auth, setAuth] = useState<AuthState | null>(null);
  const [rows, setRows] = useState<ReturHeaderRow[]>([]);
  const [meta, setMeta] = useState<PembelianListMeta>({ total: 0, limit: PAGE_LIMIT, offset: 0, summary: {} });
  const [loading, setLoading] = useState(true);

  const [openGrns, setOpenGrns] = useState<OpenGrnOption[]>([]);
  const [coaKas, setCoaKas] = useState<CoaOption[]>([]);
  const [sublokasiOpts, setSublokasiOpts] = useState<SublokasiOption[]>([]);
  const [fakturOpts, setFakturOpts] = useState<UnpaidFakturOption[]>([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [resolusiFilter, setResolusiFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [offset, setOffset] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ReturFormState>(() => makeEmptyForm());
  const [lines, setLines] = useState<ReturLineSelection[]>([]);
  const [editingRow, setEditingRow] = useState<ReturHeaderRow | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<ReturHeaderRow | null>(null);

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
  const canReceive = useMemo(
    () => Boolean(canManage || auth?.permissions.includes('pembelian_receive')),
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
        const [gRes, kRes, subRes] = await Promise.all([
          fetch(`/api/pembelian/options?type=open_grn${satQs}`),
          fetch('/api/pembelian/options?type=coa_kas'),
          fetch(`/api/pembelian/options?type=sublokasi${satQs}`),
        ]);
        const [gJson, kJson, subJson] = await Promise.all([gRes.json(), kRes.json(), subRes.json()]);
        if (!active) return;
        if (gJson.success && Array.isArray(gJson.data)) setOpenGrns(gJson.data);
        if (kJson.success && Array.isArray(kJson.data)) setCoaKas(kJson.data);
        if (subJson.success && Array.isArray(subJson.data)) setSublokasiOpts(subJson.data);
      } catch (e) {
        console.error('[ReturPembelian] loadRefs error:', e);
      }
    };
    loadRefs();
    return () => {
      active = false;
    };
  }, [effectiveSatelitId]);

  const selectedGrn = useMemo(
    () => openGrns.find((g) => String(g.id) === form.grn_id) || null,
    [openGrns, form.grn_id]
  );

  // Load unpaid faktur for GRN's vendor/satelit
  useEffect(() => {
    if (!modalOpen || !selectedGrn) {
      setFakturOpts([]);
      return;
    }
    let active = true;
    const qs = new URLSearchParams();
    qs.set('type', 'unpaid_faktur');
    qs.set('vendor_id', String(selectedGrn.vendor_id));
    qs.set('satelit_id', String(selectedGrn.satelit_id));
    fetch(`/api/pembelian/options?${qs.toString()}`)
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        setFakturOpts(json.success && Array.isArray(json.data) ? json.data : []);
      })
      .catch(() => {
        if (active) setFakturOpts([]);
      });
    return () => {
      active = false;
    };
  }, [modalOpen, selectedGrn]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('limit', String(PAGE_LIMIT));
      qs.set('offset', String(offset));
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (resolusiFilter !== 'ALL') qs.set('resolusi', resolusiFilter);
      if (startDate) qs.set('start_date', startDate);
      if (endDate) qs.set('end_date', endDate);
      if (effectiveSatelitId) qs.set('satelit_id', effectiveSatelitId);

      const res = await fetch(`/api/pembelian/retur?${qs.toString()}`);
      const json = await res.json();
      if (json.success) {
        setRows(Array.isArray(json.data) ? json.data : []);
        setMeta(json.meta || { total: 0, limit: PAGE_LIMIT, offset, summary: {} });
      }
    } catch (e) {
      console.error('[ReturPembelian] loadList error:', e);
    } finally {
      setLoading(false);
    }
  }, [offset, search, statusFilter, resolusiFilter, startDate, endDate, effectiveSatelitId]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    setOffset(0);
  }, [search, statusFilter, resolusiFilter, startDate, endDate, effectiveSatelitId]);

  const totals = useMemo(() => {
    let checkedCount = 0;
    let totalQty = 0;
    let totalNilai = 0;
    for (const ln of lines) {
      if (!ln.checked) continue;
      const q = Math.max(0, toNum(ln.qty_retur));
      if (q <= 0) continue;
      checkedCount += 1;
      totalQty = roundMoney(totalQty + q);
      totalNilai = roundMoney(totalNilai + roundMoney(q * ln.harga_satuan));
    }
    return { checkedCount, totalQty, totalNilai };
  }, [lines]);

  const hasQtyError = useMemo(
    () =>
      lines.some((ln) => {
        if (!ln.checked) return false;
        const q = toNum(ln.qty_retur);
        return q <= 0 || q > ln.sisa_retur + 0.0001;
      }),
    [lines]
  );

  const summary = meta.summary || {};

  const grnOptions = useMemo(
    () =>
      openGrns.map((g) => ({
        value: g.id,
        label: `${g.nomor_grn} — ${g.nama_vendor}`,
        sublabel: `PO: ${g.nomor_po} · ${formatDate(g.tanggal_terima)}`,
      })),
    [openGrns]
  );

  const kasOptions = useMemo(
    () => coaKas.map((c) => ({ value: c.id, label: `${c.kode_akun} - ${c.nama_akun}` })),
    [coaKas]
  );

  const fakturSelectOptions = useMemo(
    () =>
      fakturOpts.map((f) => ({
        value: f.id,
        label: `${f.nomor_faktur}${f.no_faktur_vendor ? ` (${f.no_faktur_vendor})` : ''}`,
        sublabel: `Sisa hutang: ${formatRupiah(f.sisa_hutang)}`,
      })),
    [fakturOpts]
  );

  const buildLinesFromGrn = (grn: OpenGrnOption, existingDetails?: ReturHeaderRow['details']): ReturLineSelection[] => {
    const existingMap = new Map((existingDetails || []).map((d) => [d.grn_detail_id, d]));
    return grn.details.map((gd) => {
      const qtyDiterima = roundMoney(toNum(gd.qty_diterima_baik) + toNum(gd.qty_bermasalah));
      const existing = existingMap.get(gd.id);
      const alreadyOthers = Math.max(0, roundMoney(toNum(gd.qty_sudah_retur) - toNum(existing?.qty_retur || 0)));
      const sisaRetur = Math.max(0, roundMoney(qtyDiterima - alreadyOthers));
      return {
        grn_detail_id: gd.id,
        barang_id: gd.barang_id,
        coa_id: gd.coa_id,
        nama_barang: gd.nama_barang,
        satuan: gd.satuan || 'Pcs',
        qty_diterima: qtyDiterima,
        qty_sudah_retur: alreadyOthers,
        sisa_retur: sisaRetur,
        harga_satuan: toNum(gd.harga_satuan),
        checked: Boolean(existing),
        qty_retur: existing ? String(toNum(existing.qty_retur)) : sisaRetur > 0 ? '1' : '0',
        alasan_retur: existing?.alasan_retur || RETUR_ALASAN_OPTIONS[0],
        catatan: existing?.catatan || '',
      };
    });
  };

  const handleSelectGrn = (grnId: string) => {
    const grn = openGrns.find((g) => String(g.id) === grnId) || null;
    setForm((p) => ({
      ...p,
      grn_id: grnId,
      faktur_id: '',
      sublokasi_id: grn?.sublokasi_id ? String(grn.sublokasi_id) : '',
    }));
    setLines(grn ? buildLinesFromGrn(grn) : []);
  };

  const openCreate = () => {
    setEditingRow(null);
    setForm(makeEmptyForm());
    setLines([]);
    setModalOpen(true);
  };

  const openEdit = async (row: ReturHeaderRow) => {
    if (row.status !== 'DRAFT') {
      openDetail(row);
      return;
    }
    setSubmitState({ status: 'loading', message: 'Memuat detail retur...' });
    try {
      const res = await fetch(`/api/pembelian/retur/${row.id}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Gagal memuat retur');
      const d = json.data as ReturHeaderRow;
      setEditingRow(d);
      setForm({
        id: d.id,
        grn_id: String(d.grn_id),
        faktur_id: d.faktur_id ? String(d.faktur_id) : '',
        sublokasi_id: d.sublokasi_id ? String(d.sublokasi_id) : '',
        tanggal_retur: d.tanggal_retur?.slice(0, 10) || todayStr(),
        resolusi: d.resolusi,
        kas_bank_coa_id: d.kas_bank_coa_id ? String(d.kas_bank_coa_id) : '',
        no_surat_jalan_retur: d.no_surat_jalan_retur || '',
        dokumen_credit_note: d.dokumen_credit_note || '',
        info_kurir: d.info_kurir || '',
        catatan: d.catatan || '',
      });
      const grn = openGrns.find((g) => g.id === d.grn_id);
      if (grn) {
        setLines(buildLinesFromGrn(grn, d.details));
      } else {
        setLines(
          (d.details || []).map((ln) => ({
            grn_detail_id: ln.grn_detail_id,
            barang_id: ln.barang_id,
            coa_id: ln.coa_id,
            nama_barang: ln.nama_barang,
            satuan: ln.satuan,
            qty_diterima: toNum(ln.qty_diterima),
            qty_sudah_retur: 0,
            sisa_retur: toNum(ln.qty_diterima),
            harga_satuan: toNum(ln.harga_satuan),
            checked: true,
            qty_retur: String(toNum(ln.qty_retur)),
            alasan_retur: ln.alasan_retur,
            catatan: ln.catatan || '',
          }))
        );
      }
      setSubmitState({ status: 'idle', message: '' });
      setDetailOpen(false);
      setModalOpen(true);
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal memuat retur',
      });
    }
  };

  const openDetail = async (row: ReturHeaderRow) => {
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/pembelian/retur/${row.id}`);
      const json = await res.json();
      setDetailData(json.success ? (json.data as ReturHeaderRow) : row);
    } catch {
      setDetailData(row);
    } finally {
      setDetailLoading(false);
    }
  };

  const updateLine = <K extends keyof ReturLineSelection>(idx: number, key: K, val: ReturLineSelection[K]) => {
    setLines((prev) => prev.map((ln, i) => (i === idx ? { ...ln, [key]: val } : ln)));
  };

  const stepQty = (idx: number, delta: number) => {
    setLines((prev) =>
      prev.map((ln, i) => {
        if (i !== idx) return ln;
        const next = Math.max(0, Math.min(ln.sisa_retur, roundMoney(toNum(ln.qty_retur) + delta)));
        return { ...ln, qty_retur: String(next), checked: next > 0 ? true : ln.checked };
      })
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.grn_id) {
      setSubmitState({ status: 'error', message: 'GRN referensi wajib dipilih.' });
      return;
    }
    if (form.resolusi === 'POTONG_HUTANG' && !form.faktur_id) {
      setSubmitState({
        status: 'error',
        message: 'Faktur referensi wajib dipilih untuk resolusi Potong Hutang.',
      });
      return;
    }
    if (form.resolusi === 'REFUND' && !form.kas_bank_coa_id) {
      setSubmitState({
        status: 'error',
        message: 'Akun Kas/Bank tujuan wajib dipilih untuk resolusi Refund.',
      });
      return;
    }

    const selectedLines = lines.filter((ln) => ln.checked && toNum(ln.qty_retur) > 0);
    if (selectedLines.length === 0) {
      setSubmitState({ status: 'error', message: 'Pilih minimal 1 item retur dengan qty > 0.' });
      return;
    }
    if (hasQtyError) {
      setSubmitState({ status: 'error', message: 'Qty retur tidak boleh 0 atau melebihi sisa qty diterima.' });
      return;
    }

    const payload: ReturUpsertInput = {
      grn_id: Number(form.grn_id),
      faktur_id: form.faktur_id ? Number(form.faktur_id) : null,
      sublokasi_id: form.sublokasi_id ? Number(form.sublokasi_id) : null,
      tanggal_retur: form.tanggal_retur,
      resolusi: form.resolusi,
      kas_bank_coa_id: form.resolusi === 'REFUND' && form.kas_bank_coa_id ? Number(form.kas_bank_coa_id) : null,
      no_surat_jalan_retur: form.no_surat_jalan_retur.trim() || null,
      dokumen_credit_note: form.dokumen_credit_note.trim() || null,
      info_kurir: form.info_kurir.trim() || null,
      catatan: form.catatan.trim() || null,
      details: selectedLines.map((ln) => ({
        grn_detail_id: ln.grn_detail_id,
        barang_id: ln.barang_id,
        coa_id: ln.coa_id,
        nama_barang: ln.nama_barang,
        satuan: ln.satuan,
        qty_retur: toNum(ln.qty_retur),
        harga_satuan: ln.harga_satuan,
        alasan_retur: ln.alasan_retur,
        catatan: ln.catatan.trim() || null,
      })),
    };

    setSubmitState({
      status: 'loading',
      message: form.id ? 'Memperbarui draft retur...' : 'Menyimpan draft retur...',
    });
    try {
      const url = form.id ? `/api/pembelian/retur/${form.id}` : '/api/pembelian/retur';
      const method = form.id ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Gagal menyimpan retur');
      setSubmitState({ status: 'success', message: json.message || 'Retur berhasil disimpan' });
      setModalOpen(false);
      loadList();
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan retur',
      });
    }
  };

  const handleAction = (row: ReturHeaderRow, action: 'pickup' | 'complete' | 'cancel') => {
    const config = {
      pickup: {
        title: 'Ubah ke Menunggu Pick-Up?',
        message: `Retur ${row.nomor_retur} akan ditandai siap dijemput kurir / vendor.`,
        confirmText: 'Ya, Menunggu Pick-Up',
        variant: 'primary' as const,
        loadingMsg: 'Memperbarui status retur...',
      },
      complete: {
        title: 'Selesaikan & Posting Retur?',
        message: `Retur ${row.nomor_retur} (${getResolusiBadge(row.resolusi).label}, ${formatRupiah(row.total_nilai)}) akan diposting jurnal sesuai resolusi dan mengunci dokumen.`,
        confirmText: 'Selesaikan & Posting',
        variant: 'primary' as const,
        loadingMsg: 'Menyelesaikan & memposting retur...',
      },
      cancel: {
        title: 'Batalkan Retur Pembelian?',
        message: `Retur ${row.nomor_retur} akan ditandai BATAL.`,
        confirmText: 'Ya, Batalkan',
        variant: 'danger' as const,
        loadingMsg: 'Membatalkan retur...',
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
          const res = await fetch(`/api/pembelian/retur/${row.id}/post`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action }),
          });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.message || 'Gagal memproses retur');
          setSubmitState({ status: 'success', message: json.message || 'Status retur diperbarui' });
          setDetailOpen(false);
          loadList();
        } catch (err: unknown) {
          setSubmitState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Gagal memproses retur',
          });
        }
      },
    });
  };

  const handleDelete = (row: ReturHeaderRow) => {
    setConfirmState({
      isOpen: true,
      title: 'Hapus Draft Retur?',
      message: `Draft ${row.nomor_retur} akan dihapus permanen.`,
      variant: 'danger',
      confirmText: 'Hapus Draft',
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Menghapus draft retur...' });
        try {
          const res = await fetch(`/api/pembelian/retur/${row.id}`, { method: 'DELETE' });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.message || 'Gagal menghapus draft retur');
          setSubmitState({ status: 'success', message: json.message || 'Draft retur dihapus' });
          setDetailOpen(false);
          loadList();
        } catch (err: unknown) {
          setSubmitState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Gagal menghapus draft retur',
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
            <RotateCcw className="w-6 h-6 text-[#3B1F3D]" />
            <span>Retur Pembelian</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Kelola pengembalian barang atas GRN dengan resolusi Potong Hutang, Refund Kas/Bank, atau Tukar Barang
          </p>
        </div>
        {canReceive && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Buat Retur Pembelian
          </button>
        )}
      </div>

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Total Nilai Retur</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{formatRupiah(summary.total_nilai)}</div>
            <div className="text-[11px] text-slate-400">{toNum(summary.total_count)} dokumen retur</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#3B1F3D] flex items-center justify-center shrink-0">
            <RotateCcw className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wide">Menunggu Pick-Up</div>
            <div className="text-2xl font-extrabold text-amber-700 mt-1">{toNum(summary.pickup_count)}</div>
            <div className="text-[11px] text-amber-600">Siap dijemput kurir / vendor</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">Retur Selesai</div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">{toNum(summary.done_count)}</div>
            <div className="text-[11px] text-emerald-600">Sudah diposting &amp; selesai</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <PackageCheck className="w-5 h-5" />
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
              placeholder="Cari ID Retur, No. GRN, atau Vendor..."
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
              value={resolusiFilter}
              onChange={(e) => setResolusiFilter(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
            >
              <option value="ALL">Semua Resolusi</option>
              <option value="POTONG_HUTANG">Potong Hutang</option>
              <option value="REFUND">Refund</option>
              <option value="TUKAR_BARANG">Tukar Barang</option>
            </select>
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
          <table className="w-full text-left border-collapse text-xs min-w-[960px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-3">ID Retur</th>
                <th className="py-3 px-3">Ref GRN</th>
                <th className="py-3 px-3">Tanggal</th>
                <th className="py-3 px-3">Vendor</th>
                <th className="py-3 px-3 text-center">Resolusi</th>
                <th className="py-3 px-3 text-right">Total Qty</th>
                <th className="py-3 px-3 text-right">Total Nilai</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Memuat data retur pembelian...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Belum ada dokumen retur pembelian yang cocok.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const sBadge = getStatusBadge(row.status);
                  const rBadge = getResolusiBadge(row.resolusi);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-mono font-bold text-[#3B1F3D] whitespace-nowrap">
                        <button type="button" onClick={() => openDetail(row)} className="hover:underline cursor-pointer">
                          {row.nomor_retur}
                        </button>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                        <div>{row.nomor_grn || `GRN #${row.grn_id}`}</div>
                        {row.nomor_faktur && (
                          <div className="text-[10px] text-slate-400">Faktur: {row.nomor_faktur}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{formatDate(row.tanggal_retur)}</td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">{row.nama_vendor || '-'}</div>
                        {row.nama_satelit && <div className="text-[10px] text-slate-400">{row.nama_satelit}</div>}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${rBadge.className}`}>
                          {rBadge.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {toNum(row.total_qty)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatRupiah(row.total_nilai)}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${sBadge.className}`}>
                          {sBadge.label}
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
                          {canReceive && row.status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                              title="Edit Draft"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canReceive && row.status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => handleAction(row, 'pickup')}
                              className="p-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 cursor-pointer"
                              title="Menunggu Pick-Up"
                            >
                              <Truck className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canManage && ['DRAFT', 'MENUNGGU_PICKUP'].includes(row.status) && (
                            <button
                              type="button"
                              onClick={() => handleAction(row, 'complete')}
                              className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              title="Selesaikan & Posting"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canReceive && row.status === 'DRAFT' && (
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
            <strong className="text-slate-800">{meta.total}</strong> retur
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
          <div className="w-full max-w-5xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[94vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#3B1F3D]/10 text-[#3B1F3D] flex items-center justify-center shrink-0">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    {form.id ? `Edit Draft ${editingRow?.nomor_retur || ''}` : 'Buat Retur Pembelian'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Pilih GRN untuk memuat item diterima, lalu tentukan qty retur, alasan, dan resolusi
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
                {/* 1. GRN & Date */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                    1. Referensi GRN &amp; Tanggal
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label className="font-bold text-slate-700 block mb-1">
                        GRN Referensi <span className="text-rose-500">*</span>
                      </label>
                      <SearchableSelect
                        options={grnOptions}
                        value={form.grn_id}
                        onChange={handleSelectGrn}
                        disabled={Boolean(form.id)}
                        placeholder="-- Pilih Penerimaan Barang (GRN) --"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Tanggal Retur <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={form.tanggal_retur}
                        onChange={(e) => setForm((p) => ({ ...p, tanggal_retur: e.target.value }))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    {selectedGrn && (
                      <>
                        <div>
                          <label className="font-bold text-slate-700 block mb-1">Vendor</label>
                          <div className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center font-semibold text-slate-700">
                            {selectedGrn.nama_vendor}
                          </div>
                        </div>
                        <div>
                          <label className="font-bold text-slate-700 block mb-1">Sublokasi</label>
                          <select
                            value={form.sublokasi_id}
                            onChange={(e) => setForm((p) => ({ ...p, sublokasi_id: e.target.value }))}
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                          >
                            <option value="">-- Sesuai GRN --</option>
                            {sublokasiOpts
                              .filter((s) => s.satelit_id === selectedGrn.satelit_id)
                              .map((s) => (
                                <option key={s.id} value={String(s.id)}>
                                  {s.nama}
                                </option>
                              ))}
                          </select>
                        </div>
                        <div>
                          <label className="font-bold text-slate-700 block mb-1">
                            Faktur Referensi {form.resolusi === 'POTONG_HUTANG' && <span className="text-rose-500">*</span>}
                          </label>
                          <SearchableSelect
                            options={fakturSelectOptions}
                            value={form.faktur_id}
                            onChange={(val) => setForm((p) => ({ ...p, faktur_id: val }))}
                            allowClear={form.resolusi !== 'POTONG_HUTANG'}
                            clearLabel="-- Tanpa Faktur --"
                            placeholder="-- Pilih Faktur --"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </section>

                {/* 2. Resolution */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                    2. Resolusi Retur
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {RESOLUSI_OPTIONS.map((opt) => {
                      const active = form.resolusi === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setForm((p) => ({ ...p, resolusi: opt.value }))}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            active
                              ? 'border-[#3B1F3D] bg-[#3B1F3D]/5 ring-2 ring-[#3B1F3D]/20'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className={`font-extrabold text-xs ${active ? 'text-[#3B1F3D]' : 'text-slate-800'}`}>
                            {opt.label}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>

                  {form.resolusi === 'REFUND' && (
                    <div className="pt-1 max-w-md">
                      <label className="font-bold text-slate-700 block mb-1">
                        Akun Kas / Bank Penerima Refund <span className="text-rose-500">*</span>
                      </label>
                      <SearchableSelect
                        options={kasOptions}
                        value={form.kas_bank_coa_id}
                        onChange={(val) => setForm((p) => ({ ...p, kas_bank_coa_id: val }))}
                        placeholder="-- Pilih Akun Kas / Bank --"
                      />
                    </div>
                  )}
                </section>

                {/* 3. Item Selection */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                    3. Item Barang Diretur ({totals.checkedCount} dipilih)
                  </h4>
                  {lines.length === 0 ? (
                    <div className="py-8 text-center text-slate-400 italic">
                      Pilih GRN terlebih dahulu untuk memuat daftar item yang diterima.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-left border-collapse text-xs min-w-[880px]">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                            <th className="py-2.5 px-2 w-10 text-center">Retur</th>
                            <th className="py-2.5 px-2">Nama Barang</th>
                            <th className="py-2.5 px-2 text-right w-24">Qty Terima</th>
                            <th className="py-2.5 px-2 text-right w-28">Harga PO</th>
                            <th className="py-2.5 px-2 text-center w-36">Qty Retur</th>
                            <th className="py-2.5 px-2 w-48">Alasan Retur</th>
                            <th className="py-2.5 px-2 w-40">Catatan</th>
                            <th className="py-2.5 px-2 text-right w-28">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {lines.map((ln, idx) => {
                            const q = Math.max(0, toNum(ln.qty_retur));
                            const invalidQty = ln.checked && (q <= 0 || q > ln.sisa_retur + 0.0001);
                            const sub = ln.checked ? roundMoney(q * ln.harga_satuan) : 0;
                            return (
                              <tr key={ln.grn_detail_id} className={ln.checked ? 'bg-amber-50/30' : ''}>
                                <td className="py-2.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    disabled={ln.sisa_retur <= 0}
                                    checked={ln.checked}
                                    onChange={(e) => updateLine(idx, 'checked', e.target.checked)}
                                    className="w-4 h-4 accent-[#3B1F3D] cursor-pointer"
                                  />
                                </td>
                                <td className="py-2.5 px-2">
                                  <div className="font-semibold text-slate-800">{ln.nama_barang}</div>
                                  <div className="text-[10px] text-slate-400">
                                    Sisa bisa retur: {ln.sisa_retur} {ln.satuan}
                                    {ln.qty_sudah_retur > 0 ? ` (sudah retur: ${ln.qty_sudah_retur})` : ''}
                                  </div>
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-slate-700">
                                  {ln.qty_diterima} {ln.satuan}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-slate-600">
                                  {formatRupiah(ln.harga_satuan)}
                                </td>
                                <td className="py-2.5 px-2">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={!ln.checked}
                                      onClick={() => stepQty(idx, -1)}
                                      className="w-7 h-7 rounded-md border border-slate-300 bg-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    <input
                                      type="number"
                                      min={0}
                                      max={ln.sisa_retur}
                                      step="any"
                                      disabled={!ln.checked}
                                      value={ln.qty_retur}
                                      onChange={(e) => updateLine(idx, 'qty_retur', e.target.value)}
                                      className={`w-16 h-7 px-1.5 rounded-md border font-mono text-center disabled:bg-slate-100 ${
                                        invalidQty ? 'border-rose-400 bg-rose-50 text-rose-700' : 'border-slate-300 bg-white'
                                      }`}
                                    />
                                    <button
                                      type="button"
                                      disabled={!ln.checked}
                                      onClick={() => stepQty(idx, 1)}
                                      className="w-7 h-7 rounded-md border border-slate-300 bg-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>
                                </td>
                                <td className="py-2.5 px-2">
                                  <select
                                    disabled={!ln.checked}
                                    value={ln.alasan_retur}
                                    onChange={(e) => updateLine(idx, 'alasan_retur', e.target.value)}
                                    className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white disabled:bg-slate-100"
                                  >
                                    {RETUR_ALASAN_OPTIONS.map((alasan) => (
                                      <option key={alasan} value={alasan}>
                                        {alasan}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-2.5 px-2">
                                  <input
                                    type="text"
                                    disabled={!ln.checked}
                                    value={ln.catatan}
                                    onChange={(e) => updateLine(idx, 'catatan', e.target.value)}
                                    placeholder="Opsional..."
                                    className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white disabled:bg-slate-100"
                                  />
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                  {formatRupiah(sub)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* 4. Logistics */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                    4. Logistik &amp; Dokumen Pendukung
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">No. Surat Jalan Retur</label>
                      <input
                        type="text"
                        value={form.no_surat_jalan_retur}
                        onChange={(e) => setForm((p) => ({ ...p, no_surat_jalan_retur: e.target.value }))}
                        placeholder="SJ-RT/2026/001"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Dokumen Credit Note</label>
                      <input
                        type="text"
                        value={form.dokumen_credit_note}
                        onChange={(e) => setForm((p) => ({ ...p, dokumen_credit_note: e.target.value }))}
                        placeholder="No. / URL Credit Note"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Info Kurir / Resi</label>
                      <input
                        type="text"
                        value={form.info_kurir}
                        onChange={(e) => setForm((p) => ({ ...p, info_kurir: e.target.value }))}
                        placeholder="JNE / Pickup Vendor / Nama Kurir"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="font-bold text-slate-700 block mb-1">Catatan Umum</label>
                      <textarea
                        rows={2}
                        value={form.catatan}
                        onChange={(e) => setForm((p) => ({ ...p, catatan: e.target.value }))}
                        placeholder="Keterangan tambahan mengenai retur..."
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
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Total Item</div>
                    <div className="font-mono font-bold text-sm">{totals.checkedCount} baris</div>
                  </div>
                  <div className="w-px h-7 bg-slate-700 hidden sm:block" />
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Total Qty</div>
                    <div className="font-mono font-bold text-sm text-amber-300">{totals.totalQty}</div>
                  </div>
                  <div className="w-px h-7 bg-slate-700 hidden sm:block" />
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Total Nilai Retur</div>
                    <div className="font-mono font-bold text-sm text-emerald-400">{formatRupiah(totals.totalNilai)}</div>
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
                    disabled={hasQtyError}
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
          <div className="w-full max-w-4xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {detailData?.nomor_retur || 'Detail Retur'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {detailData ? `GRN ${detailData.nomor_grn || '-'} · ${detailData.nama_vendor || '-'}` : ''}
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
                <div className="py-10 text-center text-slate-400">Memuat detail retur...</div>
              ) : (
                <>
                  <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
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
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Resolusi</div>
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          getResolusiBadge(detailData.resolusi).className
                        }`}
                      >
                        {getResolusiBadge(detailData.resolusi).label}
                      </span>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Tanggal Retur</div>
                      <div className="font-semibold text-slate-800 mt-1">{formatDate(detailData.tanggal_retur)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Ref Jurnal</div>
                      <div className="font-mono font-bold text-[#3B1F3D] mt-1">
                        {detailData.jurnal_nomor_referensi || '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">No. SJ Retur</div>
                      <div className="font-mono text-slate-800 mt-1">{detailData.no_surat_jalan_retur || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Credit Note</div>
                      <div className="text-slate-800 mt-1">{detailData.dokumen_credit_note || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Kurir / Info</div>
                      <div className="text-slate-800 mt-1">{detailData.info_kurir || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Total Nilai</div>
                      <div className="font-mono font-extrabold text-emerald-700 text-sm mt-1">
                        {formatRupiah(detailData.total_nilai)}
                      </div>
                    </div>
                  </div>

                  {detailData.details && detailData.details.length > 0 && (
                    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                            <th className="py-2.5 px-3">Barang</th>
                            <th className="py-2.5 px-3">Alasan</th>
                            <th className="py-2.5 px-3 text-right">Qty Retur</th>
                            <th className="py-2.5 px-3 text-right">Harga</th>
                            <th className="py-2.5 px-3 text-right">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detailData.details.map((ln) => (
                            <tr key={ln.id}>
                              <td className="py-2.5 px-3 font-semibold text-slate-800">
                                {ln.nama_barang}
                                {ln.catatan && <div className="text-[10px] font-normal text-slate-400">{ln.catatan}</div>}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">{ln.alasan_retur}</td>
                              <td className="py-2.5 px-3 text-right font-mono">
                                {toNum(ln.qty_retur)} {ln.satuan}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono">{formatRupiah(ln.harga_satuan)}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                                {formatRupiah(ln.subtotal)}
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
                  {canReceive && ['DRAFT', 'MENUNGGU_PICKUP'].includes(detailData.status) && (
                    <button
                      type="button"
                      onClick={() => handleAction(detailData, 'cancel')}
                      className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" /> Batalkan
                    </button>
                  )}
                  {canReceive && detailData.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => openEdit(detailData)}
                      className="px-3 py-2 rounded-xl border border-slate-600 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit Draft
                    </button>
                  )}
                  {canReceive && detailData.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => handleAction(detailData, 'pickup')}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Truck className="w-3.5 h-3.5" /> Menunggu Pick-Up
                    </button>
                  )}
                  {canManage && ['DRAFT', 'MENUNGGU_PICKUP'].includes(detailData.status) && (
                    <button
                      type="button"
                      onClick={() => handleAction(detailData, 'complete')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Selesaikan &amp; Posting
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
