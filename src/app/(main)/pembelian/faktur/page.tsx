'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Plus,
  Receipt,
  Search,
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
  PPH_JENIS_OPTIONS,
  type FakturHeaderRow,
  type FakturStatus,
  type FakturUpsertInput,
  type PembelianDefaults,
  type PembelianListMeta,
  type PphJenis,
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
  syarat_pembayaran: string | null;
  akun_hutang_id: number | null;
}

interface CoaOption {
  id: number;
  kode_akun: string;
  nama_akun: string;
  grup_laporan?: string | null;
}

interface SatelitOption {
  id: number;
  kode_satelit: string;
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
}

interface KegiatanOption {
  id: number;
  kode_kegiatan: string;
  nama_kegiatan: string;
  satelit_id: number;
}

interface OpenPoDetailOption {
  id: number;
  barang_id: number | null;
  coa_id: number | null;
  nama_barang: string;
  qty: number | string;
  qty_diterima: number | string;
  qty_ditagih: number | string;
  satuan: string;
  harga_satuan: number | string;
  diskon_persen: number | string;
}

interface OpenPoOption {
  id: number;
  nomor_po: string;
  vendor_id: number;
  nama_vendor: string;
  satelit_id: number;
  komisi_id: number | null;
  anggaran_id: string | null;
  syarat_pembayaran: string | null;
  ppn_persen: number | string;
  diskon_nominal: number | string;
  total_po: number | string;
  details: OpenPoDetailOption[];
}

interface OpenGrnDetailOption {
  id: number;
  po_detail_id: number;
  barang_id: number | null;
  coa_id: number | null;
  nama_barang: string;
  satuan: string;
  qty_diterima_baik: number | string;
  harga_satuan: number | string;
}

interface OpenGrnOption {
  id: number;
  nomor_grn: string;
  po_id: number;
  nomor_po: string;
  vendor_id: number;
  nama_vendor: string;
  satelit_id: number;
  komisi_id: number | null;
  anggaran_id: string | null;
  details: OpenGrnDetailOption[];
}

interface AvailableDpOption {
  id: number;
  nomor_dp: string;
  po_id: number;
  nomor_po: string;
  tanggal_dokumen: string;
  nominal_dp: number | string;
  nominal_teralokasi: number | string;
  sisa_dp: number | string;
  dp_coa_kode?: string;
}

interface FakturLineForm {
  key: string;
  po_detail_id: number | null;
  grn_detail_id: number | null;
  barang_id: number | null;
  coa_id: string;
  nama_barang: string;
  qty: string;
  satuan: string;
  harga_satuan: string;
  diskon_persen: string;
  is_fixed_asset: boolean;
}

interface FakturDpAllocState {
  checked: boolean;
  nominal: string;
}

interface FakturFormState {
  id: number;
  vendor_id: string;
  satelit_id: string;
  po_id: string;
  grn_id: string;
  no_faktur_vendor: string;
  tanggal_faktur: string;
  posting_date: string;
  syarat_pembayaran: string;
  jatuh_tempo: string;
  nsfp: string;
  komisi_id: string;
  anggaran_id: string;
  kegiatan_id: string;
  ap_coa_id: string;
  diskon_nominal: string;
  ppn_persen: string;
  pph_jenis: PphJenis;
  pph_persen: string;
  pph_coa_id: string;
  lampiran_url: string;
  catatan: string;
  details: FakturLineForm[];
}

const PAGE_LIMIT = 20;

const SYARAT_OPTIONS = ['COD / Tunai', 'Net 7', 'Net 14', 'Net 30', 'Net 45', 'Net 60'];

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'Semua Status' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'BELUM_LUNAS', label: 'Belum Lunas' },
  { value: 'DIBAYAR_SEBAGIAN', label: 'Dibayar Sebagian' },
  { value: 'LUNAS', label: 'Lunas' },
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

function computeDueDate(baseDate: string, term: string): string {
  if (!baseDate) return '';
  const match = term.match(/(\d+)/);
  const days = match ? Number(match[1]) : 0;
  const dt = new Date(`${baseDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return baseDate;
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

function getStatusBadge(status: FakturStatus): { label: string; className: string } {
  switch (status) {
    case 'DRAFT':
      return { label: 'DRAFT', className: 'bg-slate-100 text-slate-700 border border-slate-200' };
    case 'BELUM_LUNAS':
      return { label: 'BELUM LUNAS', className: 'bg-amber-100 text-amber-800 border border-amber-200' };
    case 'DIBAYAR_SEBAGIAN':
      return { label: 'DIBAYAR SEBAGIAN', className: 'bg-sky-100 text-sky-800 border border-sky-200' };
    case 'LUNAS':
      return { label: 'LUNAS', className: 'bg-emerald-100 text-emerald-800 border border-emerald-200' };
    case 'BATAL':
      return { label: 'BATAL', className: 'bg-rose-100 text-rose-700 border border-rose-200' };
    default:
      return { label: status, className: 'bg-slate-100 text-slate-700 border border-slate-200' };
  }
}

function isOverdue(row: FakturHeaderRow): boolean {
  if (!row.jatuh_tempo) return false;
  if (!['BELUM_LUNAS', 'DIBAYAR_SEBAGIAN'].includes(row.status)) return false;
  return row.jatuh_tempo.slice(0, 10) < todayStr();
}

function makeLineKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeEmptyLine(defaultCoaId = ''): FakturLineForm {
  return {
    key: makeLineKey(),
    po_detail_id: null,
    grn_detail_id: null,
    barang_id: null,
    coa_id: defaultCoaId,
    nama_barang: '',
    qty: '1',
    satuan: 'Pcs',
    harga_satuan: '0',
    diskon_persen: '0',
    is_fixed_asset: false,
  };
}

function defaultPphCoaId(jenis: PphJenis, defaults: PembelianDefaults | null): string {
  if (!defaults) return '';
  if (jenis === 'PPH_21' && defaults.pph_21_coa_id) return String(defaults.pph_21_coa_id);
  if (jenis === 'PPH_23' && defaults.pph_23_coa_id) return String(defaults.pph_23_coa_id);
  if (jenis === 'PPH_4_2' && defaults.pph_4_2_coa_id) return String(defaults.pph_4_2_coa_id);
  if (jenis === 'PPH_FINAL' && defaults.pph_final_coa_id) return String(defaults.pph_final_coa_id);
  return '';
}

function makeEmptyForm(satelitId: string, apCoaId: string): FakturFormState {
  const today = todayStr();
  return {
    id: 0,
    vendor_id: '',
    satelit_id: satelitId,
    po_id: '',
    grn_id: '',
    no_faktur_vendor: '',
    tanggal_faktur: today,
    posting_date: today,
    syarat_pembayaran: 'Net 30',
    jatuh_tempo: computeDueDate(today, 'Net 30'),
    nsfp: '',
    komisi_id: '',
    anggaran_id: '',
    kegiatan_id: '',
    ap_coa_id: apCoaId,
    diskon_nominal: '0',
    ppn_persen: '0',
    pph_jenis: 'NONE',
    pph_persen: '0',
    pph_coa_id: '',
    lampiran_url: '',
    catatan: '',
    details: [makeEmptyLine()],
  };
}

export default function FakturPembelianPage() {
  const { activeSatelitId } = useActiveSatelit();

  const [auth, setAuth] = useState<AuthState | null>(null);
  const [rows, setRows] = useState<FakturHeaderRow[]>([]);
  const [meta, setMeta] = useState<PembelianListMeta>({ total: 0, limit: PAGE_LIMIT, offset: 0, summary: {} });
  const [loading, setLoading] = useState(true);

  const [vendors, setVendors] = useState<VendorOption[]>([]);
  const [coaDetail, setCoaDetail] = useState<CoaOption[]>([]);
  const [satelitOpts, setSatelitOpts] = useState<SatelitOption[]>([]);
  const [komisiOpts, setKomisiOpts] = useState<KomisiOption[]>([]);
  const [anggaranOpts, setAnggaranOpts] = useState<AnggaranOption[]>([]);
  const [kegiatanOpts, setKegiatanOpts] = useState<KegiatanOption[]>([]);
  const [openPos, setOpenPos] = useState<OpenPoOption[]>([]);
  const [openGrns, setOpenGrns] = useState<OpenGrnOption[]>([]);
  const [availableDps, setAvailableDps] = useState<AvailableDpOption[]>([]);
  const [dpAllocMap, setDpAllocMap] = useState<Record<number, FakturDpAllocState>>({});
  const [defaults, setDefaults] = useState<PembelianDefaults | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [offset, setOffset] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FakturFormState>(() => makeEmptyForm('', ''));
  const [editingRow, setEditingRow] = useState<FakturHeaderRow | null>(null);
  const [uploading, setUploading] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<FakturHeaderRow | null>(null);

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
        const [vRes, cRes, sRes, kRes, aRes, kegRes, poRes, gRes, defRes] = await Promise.all([
          fetch('/api/pembelian/options?type=vendors'),
          fetch('/api/pembelian/options?type=coa_detail'),
          fetch('/api/pembelian/options?type=satelit'),
          fetch(`/api/pembelian/options?type=komisi${satQs}`),
          fetch(`/api/pembelian/options?type=anggaran${satQs}`),
          fetch(`/api/pembelian/options?type=kegiatan${satQs}`),
          fetch(`/api/pembelian/options?type=open_po${satQs}`),
          fetch(`/api/pembelian/options?type=open_grn${satQs}`),
          fetch('/api/pembelian/options?type=defaults'),
        ]);
        const [vJson, cJson, sJson, kJson, aJson, kegJson, poJson, gJson, defJson] = await Promise.all([
          vRes.json(),
          cRes.json(),
          sRes.json(),
          kRes.json(),
          aRes.json(),
          kegRes.json(),
          poRes.json(),
          gRes.json(),
          defRes.json(),
        ]);
        if (!active) return;
        if (vJson.success && Array.isArray(vJson.data)) setVendors(vJson.data);
        if (cJson.success && Array.isArray(cJson.data)) setCoaDetail(cJson.data);
        if (sJson.success && Array.isArray(sJson.data)) setSatelitOpts(sJson.data);
        if (kJson.success && Array.isArray(kJson.data)) setKomisiOpts(kJson.data);
        if (aJson.success && Array.isArray(aJson.data)) setAnggaranOpts(aJson.data);
        if (kegJson.success && Array.isArray(kegJson.data)) setKegiatanOpts(kegJson.data);
        if (poJson.success && Array.isArray(poJson.data)) setOpenPos(poJson.data);
        if (gJson.success && Array.isArray(gJson.data)) setOpenGrns(gJson.data);
        if (defJson.success && defJson.data) setDefaults(defJson.data as PembelianDefaults);
      } catch (e) {
        console.error('[FakturPembelian] loadRefs error:', e);
      }
    };
    loadRefs();
    return () => {
      active = false;
    };
  }, [effectiveSatelitId]);

  // Fetch available DPs when modal opens and vendor_id/po_id changes
  useEffect(() => {
    if (!modalOpen || !form.vendor_id) {
      setAvailableDps([]);
      return;
    }
    let active = true;
    const qs = new URLSearchParams();
    qs.set('type', 'available_dp');
    qs.set('vendor_id', form.vendor_id);
    if (form.satelit_id) qs.set('satelit_id', form.satelit_id);
    if (form.po_id) qs.set('po_id', form.po_id);

    fetch(`/api/pembelian/options?${qs.toString()}`)
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        if (json.success && Array.isArray(json.data)) {
          setAvailableDps(json.data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [modalOpen, form.vendor_id, form.satelit_id, form.po_id]);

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

      const res = await fetch(`/api/pembelian/faktur?${qs.toString()}`);
      const json = await res.json();
      if (json.success) {
        setRows(Array.isArray(json.data) ? json.data : []);
        setMeta(json.meta || { total: 0, limit: PAGE_LIMIT, offset, summary: {} });
      }
    } catch (e) {
      console.error('[FakturPembelian] loadList error:', e);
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
    const subtotal = roundMoney(
      form.details.reduce((acc, d) => {
        const qty = Math.max(0, toNum(d.qty));
        const price = Math.max(0, toNum(d.harga_satuan));
        const disc = Math.min(100, Math.max(0, toNum(d.diskon_persen)));
        return acc + roundMoney(qty * price * (1 - disc / 100));
      }, 0)
    );
    const diskonNominal = Math.max(0, roundMoney(toNum(form.diskon_nominal)));
    const dpp = Math.max(0, roundMoney(subtotal - diskonNominal));
    const ppnPersen = Math.min(100, Math.max(0, toNum(form.ppn_persen)));
    const ppnNominal = roundMoney((dpp * ppnPersen) / 100);
    const grossFaktur = roundMoney(dpp + ppnNominal);
    const pphPersen = form.pph_jenis === 'NONE' ? 0 : Math.min(100, Math.max(0, toNum(form.pph_persen)));
    const pphNominal = form.pph_jenis === 'NONE' ? 0 : roundMoney((dpp * pphPersen) / 100);
    const totalDp = roundMoney(
      Object.entries(dpAllocMap).reduce((acc, [, state]) => {
        if (!state.checked) return acc;
        return acc + Math.max(0, toNum(state.nominal));
      }, 0)
    );
    const netHutang = roundMoney(grossFaktur - pphNominal - totalDp);
    return { subtotal, diskonNominal, dpp, ppnNominal, grossFaktur, pphNominal, totalDp, netHutang };
  }, [form.details, form.diskon_nominal, form.ppn_persen, form.pph_jenis, form.pph_persen, dpAllocMap]);

  const summary = meta.summary || {};

  const vendorOptions = useMemo(
    () =>
      vendors.map((v) => ({
        value: v.id,
        label: v.nama_vendor,
        sublabel: `${v.kode_vendor} · ${v.syarat_pembayaran || 'Net 30'}`,
      })),
    [vendors]
  );

  const coaOptions = useMemo(
    () =>
      coaDetail.map((c) => ({
        value: c.id,
        label: `${c.kode_akun} - ${c.nama_akun}`,
        sublabel: c.grup_laporan || undefined,
      })),
    [coaDetail]
  );

  const poOptions = useMemo(
    () =>
      openPos
        .filter((p) => !form.vendor_id || String(p.vendor_id) === form.vendor_id)
        .map((p) => ({
          value: p.id,
          label: `${p.nomor_po} — ${p.nama_vendor}`,
          sublabel: `Total: ${formatRupiah(p.total_po)}`,
        })),
    [openPos, form.vendor_id]
  );

  const grnOptions = useMemo(
    () =>
      openGrns
        .filter((g) => {
          if (form.po_id && String(g.po_id) !== form.po_id) return false;
          if (form.vendor_id && String(g.vendor_id) !== form.vendor_id) return false;
          return true;
        })
        .map((g) => ({
          value: g.id,
          label: `${g.nomor_grn} — ${g.nama_vendor}`,
          sublabel: `PO: ${g.nomor_po}`,
        })),
    [openGrns, form.po_id, form.vendor_id]
  );

  const anggaranSelectOptions = useMemo(
    () =>
      anggaranOpts.map((a) => ({
        value: a.id,
        label: `${a.kode_dokumen} (${a.tahun})`,
        sublabel: a.nama_rancangan,
      })),
    [anggaranOpts]
  );

  const kegiatanSelectOptions = useMemo(
    () =>
      kegiatanOpts.map((k) => ({
        value: k.id,
        label: `${k.kode_kegiatan} - ${k.nama_kegiatan}`,
      })),
    [kegiatanOpts]
  );

  const handleSelectVendor = (vendorId: string) => {
    const v = vendors.find((item) => String(item.id) === vendorId);
    const term = v?.syarat_pembayaran || form.syarat_pembayaran || 'Net 30';
    setDpAllocMap({});
    setForm((prev) => ({
      ...prev,
      vendor_id: vendorId,
      po_id: prev.vendor_id === vendorId ? prev.po_id : '',
      grn_id: prev.vendor_id === vendorId ? prev.grn_id : '',
      syarat_pembayaran: term,
      jatuh_tempo: computeDueDate(prev.tanggal_faktur, term),
      ap_coa_id: v?.akun_hutang_id
        ? String(v.akun_hutang_id)
        : prev.ap_coa_id || (defaults?.ap_coa_id ? String(defaults.ap_coa_id) : ''),
    }));
  };

  const handleSelectPo = (poId: string) => {
    setDpAllocMap({});
    if (!poId) {
      setForm((p) => ({ ...p, po_id: '', grn_id: '' }));
      return;
    }
    const po = openPos.find((item) => String(item.id) === poId);
    if (!po) return;
    const vendor = vendors.find((v) => v.id === po.vendor_id);
    const term = po.syarat_pembayaran || vendor?.syarat_pembayaran || 'Net 30';
    const nextLines: FakturLineForm[] = po.details.map((d) => {
      const rem = Math.max(0, toNum(d.qty) - toNum(d.qty_ditagih));
      return {
        key: makeLineKey(),
        po_detail_id: d.id,
        grn_detail_id: null,
        barang_id: d.barang_id,
        coa_id: d.coa_id ? String(d.coa_id) : '',
        nama_barang: d.nama_barang,
        qty: String(rem > 0 ? rem : toNum(d.qty)),
        satuan: d.satuan || 'Pcs',
        harga_satuan: String(toNum(d.harga_satuan)),
        diskon_persen: String(toNum(d.diskon_persen)),
        is_fixed_asset: false,
      };
    });
    setForm((prev) => ({
      ...prev,
      po_id: String(po.id),
      grn_id: '',
      vendor_id: String(po.vendor_id),
      satelit_id: String(po.satelit_id),
      komisi_id: po.komisi_id ? String(po.komisi_id) : prev.komisi_id,
      anggaran_id: po.anggaran_id || prev.anggaran_id,
      syarat_pembayaran: term,
      jatuh_tempo: computeDueDate(prev.tanggal_faktur, term),
      ppn_persen: String(toNum(po.ppn_persen)),
      diskon_nominal: String(toNum(po.diskon_nominal)),
      ap_coa_id: vendor?.akun_hutang_id
        ? String(vendor.akun_hutang_id)
        : prev.ap_coa_id || (defaults?.ap_coa_id ? String(defaults.ap_coa_id) : ''),
      details: nextLines.length > 0 ? nextLines : prev.details,
    }));
  };

  const handleSelectGrn = (grnId: string) => {
    if (!grnId) {
      setForm((p) => ({ ...p, grn_id: '' }));
      return;
    }
    const grn = openGrns.find((item) => String(item.id) === grnId);
    if (!grn) return;
    const vendor = vendors.find((v) => v.id === grn.vendor_id);
    const nextLines: FakturLineForm[] = grn.details
      .filter((d) => toNum(d.qty_diterima_baik) > 0)
      .map((d) => ({
        key: makeLineKey(),
        po_detail_id: d.po_detail_id,
        grn_detail_id: d.id,
        barang_id: d.barang_id,
        coa_id: d.coa_id ? String(d.coa_id) : '',
        nama_barang: d.nama_barang,
        qty: String(toNum(d.qty_diterima_baik)),
        satuan: d.satuan || 'Pcs',
        harga_satuan: String(toNum(d.harga_satuan)),
        diskon_persen: '0',
        is_fixed_asset: false,
      }));
    setForm((prev) => ({
      ...prev,
      grn_id: String(grn.id),
      po_id: String(grn.po_id),
      vendor_id: String(grn.vendor_id),
      satelit_id: String(grn.satelit_id),
      komisi_id: grn.komisi_id ? String(grn.komisi_id) : prev.komisi_id,
      anggaran_id: grn.anggaran_id || prev.anggaran_id,
      ap_coa_id: vendor?.akun_hutang_id
        ? String(vendor.akun_hutang_id)
        : prev.ap_coa_id || (defaults?.ap_coa_id ? String(defaults.ap_coa_id) : ''),
      details: nextLines.length > 0 ? nextLines : prev.details,
    }));
  };

  const openCreate = () => {
    setEditingRow(null);
    setDpAllocMap({});
    const defaultSat = effectiveSatelitId || (auth?.satelit_id ? String(auth.satelit_id) : '');
    const defaultAp = defaults?.ap_coa_id ? String(defaults.ap_coa_id) : '';
    setForm(makeEmptyForm(defaultSat, defaultAp));
    setModalOpen(true);
  };

  const openEdit = async (row: FakturHeaderRow) => {
    if (row.status !== 'DRAFT') {
      openDetail(row);
      return;
    }
    setSubmitState({ status: 'loading', message: 'Memuat detail faktur...' });
    try {
      const res = await fetch(`/api/pembelian/faktur/${row.id}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Gagal memuat faktur');
      const d = json.data as FakturHeaderRow;
      setEditingRow(d);
      const nextDpMap: Record<number, FakturDpAllocState> = {};
      for (const alloc of d.dp_allocations || []) {
        nextDpMap[alloc.dp_id] = { checked: true, nominal: String(toNum(alloc.nominal_dialokasi)) };
      }
      setDpAllocMap(nextDpMap);
      setForm({
        id: d.id,
        vendor_id: String(d.vendor_id),
        satelit_id: String(d.satelit_id),
        po_id: d.po_id ? String(d.po_id) : '',
        grn_id: d.grn_id ? String(d.grn_id) : '',
        no_faktur_vendor: d.no_faktur_vendor || '',
        tanggal_faktur: d.tanggal_faktur?.slice(0, 10) || todayStr(),
        posting_date: d.posting_date?.slice(0, 10) || d.tanggal_faktur?.slice(0, 10) || todayStr(),
        syarat_pembayaran: d.syarat_pembayaran || 'Net 30',
        jatuh_tempo: d.jatuh_tempo?.slice(0, 10) || '',
        nsfp: d.nsfp || '',
        komisi_id: d.komisi_id ? String(d.komisi_id) : '',
        anggaran_id: d.anggaran_id || '',
        kegiatan_id: d.kegiatan_id ? String(d.kegiatan_id) : '',
        ap_coa_id: String(d.ap_coa_id || defaults?.ap_coa_id || ''),
        diskon_nominal: String(toNum(d.diskon_nominal)),
        ppn_persen: String(toNum(d.ppn_persen)),
        pph_jenis: (d.pph_jenis || 'NONE') as PphJenis,
        pph_persen: String(toNum(d.pph_persen)),
        pph_coa_id: d.pph_coa_id ? String(d.pph_coa_id) : defaultPphCoaId((d.pph_jenis || 'NONE') as PphJenis, defaults),
        lampiran_url: d.lampiran_url || '',
        catatan: d.catatan || '',
        details: (d.details || []).map((ln) => ({
          key: makeLineKey(),
          po_detail_id: ln.po_detail_id,
          grn_detail_id: ln.grn_detail_id,
          barang_id: ln.barang_id,
          coa_id: String(ln.coa_id),
          nama_barang: ln.nama_barang,
          qty: String(toNum(ln.qty)),
          satuan: ln.satuan || 'Pcs',
          harga_satuan: String(toNum(ln.harga_satuan)),
          diskon_persen: String(toNum(ln.diskon_persen)),
          is_fixed_asset: Boolean(ln.is_fixed_asset),
        })),
      });
      setSubmitState({ status: 'idle', message: '' });
      setDetailOpen(false);
      setModalOpen(true);
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal memuat detail faktur',
      });
    }
  };

  const openDetail = async (row: FakturHeaderRow) => {
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/pembelian/faktur/${row.id}`);
      const json = await res.json();
      setDetailData(json.success ? (json.data as FakturHeaderRow) : row);
    } catch {
      setDetailData(row);
    } finally {
      setDetailLoading(false);
    }
  };

  const updateLine = <K extends keyof FakturLineForm>(idx: number, key: K, val: FakturLineForm[K]) => {
    setForm((prev) => ({
      ...prev,
      details: prev.details.map((ln, i) => (i === idx ? { ...ln, [key]: val } : ln)),
    }));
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
        throw new Error(json.message || 'Gagal mengunggah lampiran');
      }
      setForm((p) => ({ ...p, lampiran_url: String(json.url) }));
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengunggah lampiran',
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
    if (form.details.length === 0) {
      setSubmitState({ status: 'error', message: 'Minimal harus ada 1 baris item faktur.' });
      return;
    }
    for (let i = 0; i < form.details.length; i++) {
      const ln = form.details[i];
      if (!ln.nama_barang.trim()) {
        setSubmitState({ status: 'error', message: `Baris ${i + 1}: Nama barang/jasa wajib diisi.` });
        return;
      }
      if (!ln.coa_id) {
        setSubmitState({ status: 'error', message: `Baris ${i + 1}: Akun COA wajib dipilih.` });
        return;
      }
      if (toNum(ln.qty) <= 0) {
        setSubmitState({ status: 'error', message: `Baris ${i + 1}: Qty harus lebih dari 0.` });
        return;
      }
    }
    if (totals.netHutang < -0.01) {
      setSubmitState({ status: 'error', message: 'Total PPh + Alokasi DP melebihi Gross Faktur.' });
      return;
    }

    const dpAllocations = Object.entries(dpAllocMap)
      .filter(([, state]) => state.checked && toNum(state.nominal) > 0)
      .map(([dpId, state]) => ({
        dp_id: Number(dpId),
        nominal_dialokasi: roundMoney(toNum(state.nominal)),
      }));

    const payload: FakturUpsertInput = {
      no_faktur_vendor: form.no_faktur_vendor.trim() || null,
      po_id: form.po_id ? Number(form.po_id) : null,
      grn_id: form.grn_id ? Number(form.grn_id) : null,
      vendor_id: Number(form.vendor_id),
      satelit_id: Number(form.satelit_id),
      komisi_id: form.komisi_id ? Number(form.komisi_id) : null,
      anggaran_id: form.anggaran_id.trim() || null,
      kegiatan_id: form.kegiatan_id ? Number(form.kegiatan_id) : null,
      ap_coa_id: form.ap_coa_id ? Number(form.ap_coa_id) : null,
      tanggal_faktur: form.tanggal_faktur,
      posting_date: form.posting_date || form.tanggal_faktur,
      syarat_pembayaran: form.syarat_pembayaran || null,
      jatuh_tempo: form.jatuh_tempo || null,
      nsfp: form.nsfp.trim() || null,
      diskon_nominal: totals.diskonNominal,
      ppn_persen: Math.max(0, toNum(form.ppn_persen)),
      pph_jenis: form.pph_jenis,
      pph_persen: form.pph_jenis === 'NONE' ? 0 : Math.max(0, toNum(form.pph_persen)),
      pph_coa_id: form.pph_jenis !== 'NONE' && form.pph_coa_id ? Number(form.pph_coa_id) : null,
      lampiran_url: form.lampiran_url.trim() || null,
      catatan: form.catatan.trim() || null,
      details: form.details.map((ln) => ({
        po_detail_id: ln.po_detail_id,
        grn_detail_id: ln.grn_detail_id,
        barang_id: ln.barang_id,
        coa_id: Number(ln.coa_id),
        nama_barang: ln.nama_barang.trim(),
        qty: toNum(ln.qty),
        satuan: ln.satuan.trim() || 'Pcs',
        harga_satuan: toNum(ln.harga_satuan),
        diskon_persen: Math.min(100, Math.max(0, toNum(ln.diskon_persen))),
        is_fixed_asset: ln.is_fixed_asset,
      })),
      dp_allocations: dpAllocations,
    };

    setSubmitState({ status: 'loading', message: form.id ? 'Memperbarui draft faktur...' : 'Menyimpan draft faktur...' });
    try {
      const url = form.id ? `/api/pembelian/faktur/${form.id}` : '/api/pembelian/faktur';
      const method = form.id ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Gagal menyimpan faktur');
      setSubmitState({ status: 'success', message: json.message || 'Faktur berhasil disimpan' });
      setModalOpen(false);
      loadList();
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan faktur',
      });
    }
  };

  const handleAction = (row: FakturHeaderRow, action: 'post' | 'cancel') => {
    const isPost = action === 'post';
    setConfirmState({
      isOpen: true,
      title: isPost ? 'Posting Faktur Pembelian?' : 'Batalkan Faktur Pembelian?',
      message: isPost
        ? `Faktur ${row.nomor_faktur} akan memposting jurnal hutang (Net Hutang: ${formatRupiah(row.total_net_hutang)}), memperhitungkan PPh & DP, dan mengunci dokumen.`
        : `Faktur ${row.nomor_faktur} akan ditandai BATAL.`,
      variant: isPost ? 'primary' : 'danger',
      confirmText: isPost ? 'Posting Faktur' : 'Ya, Batalkan',
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setSubmitState({
          status: 'loading',
          message: isPost ? 'Memposting faktur & jurnal...' : 'Membatalkan faktur...',
        });
        try {
          const res = await fetch(`/api/pembelian/faktur/${row.id}/post`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action }),
          });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.message || 'Gagal memproses faktur');
          setSubmitState({ status: 'success', message: json.message || 'Status faktur diperbarui' });
          setDetailOpen(false);
          loadList();
        } catch (err: unknown) {
          setSubmitState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Gagal memproses faktur',
          });
        }
      },
    });
  };

  const handleDelete = (row: FakturHeaderRow) => {
    setConfirmState({
      isOpen: true,
      title: 'Hapus Draft Faktur?',
      message: `Draft ${row.nomor_faktur} akan dihapus permanen.`,
      variant: 'danger',
      confirmText: 'Hapus Draft',
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Menghapus draft faktur...' });
        try {
          const res = await fetch(`/api/pembelian/faktur/${row.id}`, { method: 'DELETE' });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.message || 'Gagal menghapus draft faktur');
          setSubmitState({ status: 'success', message: json.message || 'Draft faktur dihapus' });
          setDetailOpen(false);
          loadList();
        } catch (err: unknown) {
          setSubmitState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Gagal menghapus draft faktur',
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
            <Receipt className="w-6 h-6 text-[#3B1F3D]" />
            <span>Faktur Pembelian (Vendor Bill)</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Catat tagihan vendor, kapitalisasi PPN Non-PKP, pemotongan PPh, alokasi uang muka (DP), dan jurnal hutang
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Buat Faktur Pembelian
          </button>
        )}
      </div>

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Total Faktur</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{formatRupiah(summary.total_faktur)}</div>
            <div className="text-[11px] text-slate-400">{toNum(summary.total_count)} dokumen faktur</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#3B1F3D] flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">Total Terbayar</div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">{formatRupiah(summary.total_terbayar)}</div>
            <div className="text-[11px] text-emerald-600">Pembayaran terverifikasi</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wide">Total Sisa Hutang</div>
            <div className="text-2xl font-extrabold text-amber-700 mt-1">{formatRupiah(summary.total_sisa)}</div>
            <div className="text-[11px] text-amber-600">Faktur belum lunas</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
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
              placeholder="Cari ID Faktur, No. Faktur Vendor, atau Vendor..."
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
          <table className="w-full text-left border-collapse text-xs min-w-[980px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-3">ID Faktur</th>
                <th className="py-3 px-3">Tgl Faktur</th>
                <th className="py-3 px-3">Jatuh Tempo</th>
                <th className="py-3 px-3">Vendor</th>
                <th className="py-3 px-3 text-right">Total Net</th>
                <th className="py-3 px-3 text-right">Terbayar</th>
                <th className="py-3 px-3 text-right">Sisa</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Memuat data faktur pembelian...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Belum ada faktur pembelian yang cocok.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const badge = getStatusBadge(row.status);
                  const overdue = isOverdue(row);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetail(row)}
                          className="font-mono font-bold text-[#3B1F3D] hover:underline cursor-pointer"
                        >
                          {row.nomor_faktur}
                        </button>
                        {row.no_faktur_vendor && (
                          <div className="text-[10px] text-slate-400 font-mono">{row.no_faktur_vendor}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{formatDate(row.tanggal_faktur)}</td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {overdue ? (
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                            <AlertTriangle className="w-3 h-3" />
                            <span>{formatDate(row.jatuh_tempo)}</span>
                          </div>
                        ) : (
                          <span className="text-slate-600">{formatDate(row.jatuh_tempo)}</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">{row.nama_vendor || '-'}</div>
                        <div className="text-[10px] text-slate-400">
                          {row.nomor_po ? `PO: ${row.nomor_po}` : 'Tanpa PO'}
                          {row.nama_satelit ? ` · ${row.nama_satelit}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        <div>{formatRupiah(row.total_net_hutang)}</div>
                        {(toNum(row.total_dp_dialokasi) > 0 || toNum(row.pph_nominal) > 0) && (
                          <div className="text-[10px] font-sans font-normal text-slate-400">
                            Gross: {formatRupiah(row.total_faktur)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-emerald-700 whitespace-nowrap">
                        {formatRupiah(row.total_terbayar)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-amber-700 whitespace-nowrap">
                        {formatRupiah(row.sisa_hutang)}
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
                          {canManage && row.status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => handleAction(row, 'post')}
                              className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              title="Posting Faktur"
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
            <strong className="text-slate-800">{meta.total}</strong> faktur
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
          <div className="w-full max-w-6xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[94vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#3B1F3D]/10 text-[#3B1F3D] flex items-center justify-center shrink-0">
                  <Receipt className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    {form.id ? `Edit Draft ${editingRow?.nomor_faktur || ''}` : 'Buat Faktur Pembelian Baru'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Pilih vendor &amp; opsional PO/GRN untuk auto-isi baris item. PPN dikapitalisasi (Non-PKP).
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
                {/* 1. Header & Reference */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                    1. Identitas Faktur &amp; Referensi
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Vendor <span className="text-rose-500">*</span>
                      </label>
                      <SearchableSelect
                        options={vendorOptions}
                        value={form.vendor_id}
                        onChange={handleSelectVendor}
                        placeholder="-- Pilih Vendor --"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Referensi PO (Opsional)</label>
                      <SearchableSelect
                        options={poOptions}
                        value={form.po_id}
                        onChange={handleSelectPo}
                        allowClear
                        clearLabel="-- Tanpa PO --"
                        placeholder="-- Pilih PO --"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Referensi GRN (Opsional)</label>
                      <SearchableSelect
                        options={grnOptions}
                        value={form.grn_id}
                        onChange={handleSelectGrn}
                        allowClear
                        clearLabel="-- Tanpa GRN --"
                        placeholder="-- Pilih GRN --"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">No. Faktur Vendor</label>
                      <input
                        type="text"
                        value={form.no_faktur_vendor}
                        onChange={(e) => setForm((p) => ({ ...p, no_faktur_vendor: e.target.value }))}
                        placeholder="INV/2026/001"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Tanggal Faktur <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={form.tanggal_faktur}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            tanggal_faktur: e.target.value,
                            posting_date: p.posting_date || e.target.value,
                            jatuh_tempo: computeDueDate(e.target.value, p.syarat_pembayaran),
                          }))
                        }
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Posting Date</label>
                      <input
                        type="date"
                        value={form.posting_date}
                        onChange={(e) => setForm((p) => ({ ...p, posting_date: e.target.value }))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Syarat Pembayaran</label>
                      <select
                        value={form.syarat_pembayaran}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            syarat_pembayaran: e.target.value,
                            jatuh_tempo: computeDueDate(p.tanggal_faktur, e.target.value),
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                      >
                        {SYARAT_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Jatuh Tempo</label>
                      <input
                        type="date"
                        value={form.jatuh_tempo}
                        onChange={(e) => setForm((p) => ({ ...p, jatuh_tempo: e.target.value }))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">NSFP (No. Seri Faktur Pajak)</label>
                      <input
                        type="text"
                        value={form.nsfp}
                        onChange={(e) => setForm((p) => ({ ...p, nsfp: e.target.value }))}
                        placeholder="010.000-26.XXXXXXXX"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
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
                        onChange={(e) => setForm((p) => ({ ...p, satelit_id: e.target.value }))}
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
                      <label className="font-bold text-slate-700 block mb-1">Komisi</label>
                      <select
                        value={form.komisi_id}
                        onChange={(e) => setForm((p) => ({ ...p, komisi_id: e.target.value }))}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="">-- Pilih Komisi --</option>
                        {komisiOpts
                          .filter((k) => !form.satelit_id || String(k.satelit_id) === form.satelit_id)
                          .map((k) => (
                            <option key={k.id} value={String(k.id)}>
                              {k.nama_komisi}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Referensi Anggaran</label>
                      <SearchableSelect
                        options={anggaranSelectOptions}
                        value={form.anggaran_id}
                        onChange={(val) => setForm((p) => ({ ...p, anggaran_id: val }))}
                        allowClear
                        clearLabel="-- Tanpa Anggaran --"
                        placeholder="-- Pilih Anggaran --"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Kegiatan</label>
                      <SearchableSelect
                        options={kegiatanSelectOptions}
                        value={form.kegiatan_id}
                        onChange={(val) => setForm((p) => ({ ...p, kegiatan_id: val }))}
                        allowClear
                        clearLabel="-- Tanpa Kegiatan --"
                        placeholder="-- Pilih Kegiatan --"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="font-bold text-slate-700 block mb-1">Akun Hutang Usaha (Default 21201)</label>
                      <SearchableSelect
                        options={coaOptions}
                        value={form.ap_coa_id}
                        onChange={(val) => setForm((p) => ({ ...p, ap_coa_id: val }))}
                        placeholder="-- Pilih Akun Hutang --"
                      />
                    </div>
                  </div>
                </section>

                {/* 2. Line Items */}
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      2. Rincian Barang / Jasa ({form.details.length} baris)
                    </h4>
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, details: [...p.details, makeEmptyLine()] }))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Baris
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs min-w-[900px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                          <th className="py-2.5 px-2 w-[220px]">Nama Barang / Jasa *</th>
                          <th className="py-2.5 px-2 w-[220px]">Akun COA *</th>
                          <th className="py-2.5 px-2 w-[75px]">Qty *</th>
                          <th className="py-2.5 px-2 w-[80px]">Satuan</th>
                          <th className="py-2.5 px-2 w-[125px]">Harga Satuan</th>
                          <th className="py-2.5 px-2 w-[75px]">Disk %</th>
                          <th className="py-2.5 px-2 w-[120px] text-right">Subtotal</th>
                          <th className="py-2.5 px-2 w-[55px] text-center">Aset?</th>
                          <th className="py-2.5 px-2 w-[40px]" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {form.details.map((ln, idx) => {
                          const lineSub = roundMoney(
                            Math.max(0, toNum(ln.qty)) *
                              Math.max(0, toNum(ln.harga_satuan)) *
                              (1 - Math.min(100, Math.max(0, toNum(ln.diskon_persen))) / 100)
                          );
                          return (
                            <tr key={ln.key} className="align-top">
                              <td className="p-2">
                                <input
                                  type="text"
                                  required
                                  value={ln.nama_barang}
                                  onChange={(e) => updateLine(idx, 'nama_barang', e.target.value)}
                                  placeholder="Nama barang / jasa"
                                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300"
                                />
                              </td>
                              <td className="p-2">
                                <SearchableSelect
                                  options={coaOptions}
                                  value={ln.coa_id}
                                  onChange={(val) => updateLine(idx, 'coa_id', val)}
                                  placeholder="Pilih COA..."
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min={0.01}
                                  step="any"
                                  value={ln.qty}
                                  onChange={(e) => updateLine(idx, 'qty', e.target.value)}
                                  className="w-full h-9 px-2 rounded-lg border border-slate-300 font-mono text-right"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  value={ln.satuan}
                                  onChange={(e) => updateLine(idx, 'satuan', e.target.value)}
                                  className="w-full h-9 px-2 rounded-lg border border-slate-300"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={ln.harga_satuan}
                                  onChange={(e) => updateLine(idx, 'harga_satuan', e.target.value)}
                                  className="w-full h-9 px-2 rounded-lg border border-slate-300 font-mono text-right"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="any"
                                  value={ln.diskon_persen}
                                  onChange={(e) => updateLine(idx, 'diskon_persen', e.target.value)}
                                  className="w-full h-9 px-2 rounded-lg border border-slate-300 font-mono text-right"
                                />
                              </td>
                              <td className="p-2 pt-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                {formatRupiah(lineSub)}
                              </td>
                              <td className="p-2 pt-4 text-center">
                                <input
                                  type="checkbox"
                                  checked={ln.is_fixed_asset}
                                  onChange={(e) => updateLine(idx, 'is_fixed_asset', e.target.checked)}
                                  className="w-4 h-4 accent-[#3B1F3D] cursor-pointer"
                                  title="Tandai sebagai Aset Tetap"
                                />
                              </td>
                              <td className="p-2 pt-3 text-center">
                                {form.details.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setForm((p) => ({
                                        ...p,
                                        details: p.details.filter((_, i) => i !== idx),
                                      }))
                                    }
                                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    title="Hapus baris"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* 3. Tax & DP Offset */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      3. Diskon &amp; Perpajakan
                    </h4>
                    <div className="px-3 py-2 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 text-[11px]">
                      Untuk entitas Non-PKP (gereja), PPN Masukan otomatis <strong>dikapitalisasi</strong> ke nilai
                      beban/aset pada saat posting jurnal.
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Diskon Nominal (Rp)</label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={form.diskon_nominal}
                          onChange={(e) => setForm((p) => ({ ...p, diskon_nominal: e.target.value }))}
                          className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">PPN (%)</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={form.ppn_persen}
                          onChange={(e) => setForm((p) => ({ ...p, ppn_persen: e.target.value }))}
                          className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Jenis PPh</label>
                        <select
                          value={form.pph_jenis}
                          onChange={(e) => {
                            const jenis = e.target.value as PphJenis;
                            const opt = PPH_JENIS_OPTIONS.find((o) => o.value === jenis);
                            setForm((p) => ({
                              ...p,
                              pph_jenis: jenis,
                              pph_persen: String(opt?.defaultPersen ?? 0),
                              pph_coa_id: defaultPphCoaId(jenis, defaults),
                            }));
                          }}
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                        >
                          {PPH_JENIS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Tarif PPh (%)</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          disabled={form.pph_jenis === 'NONE'}
                          value={form.pph_persen}
                          onChange={(e) => setForm((p) => ({ ...p, pph_persen: e.target.value }))}
                          className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono disabled:bg-slate-100"
                        />
                      </div>
                      {form.pph_jenis !== 'NONE' && (
                        <div className="col-span-2">
                          <label className="font-bold text-slate-700 block mb-1">
                            Akun Hutang PPh (Default 21401–21404)
                          </label>
                          <SearchableSelect
                            options={coaOptions}
                            value={form.pph_coa_id}
                            onChange={(val) => setForm((p) => ({ ...p, pph_coa_id: val }))}
                            placeholder="-- Pilih Akun PPh --"
                          />
                        </div>
                      )}
                    </div>
                  </section>

                  <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      4. Alokasi Uang Muka (DP)
                    </h4>
                    {!form.vendor_id ? (
                      <p className="text-slate-400 italic py-4 text-center">
                        Pilih Vendor terlebih dahulu untuk melihat Uang Muka (DP) yang tersedia.
                      </p>
                    ) : availableDps.length === 0 ? (
                      <p className="text-slate-400 italic py-4 text-center">
                        Tidak ada DP terkonfirmasi yang masih bersaldo untuk vendor/PO ini.
                      </p>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                              <th className="py-2 px-2 w-8" />
                              <th className="py-2 px-2">No. DP / PO</th>
                              <th className="py-2 px-2 text-right">Sisa DP</th>
                              <th className="py-2 px-2 text-right w-32">Alokasi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {availableDps.map((dp) => {
                              const sisa = toNum(dp.sisa_dp);
                              const st = dpAllocMap[dp.id] || { checked: false, nominal: String(sisa) };
                              const allocVal = toNum(st.nominal);
                              const over = st.checked && allocVal > sisa + 0.01;
                              return (
                                <tr key={dp.id}>
                                  <td className="py-2 px-2 text-center">
                                    <input
                                      type="checkbox"
                                      checked={st.checked}
                                      onChange={(e) =>
                                        setDpAllocMap((prev) => ({
                                          ...prev,
                                          [dp.id]: {
                                            checked: e.target.checked,
                                            nominal: prev[dp.id]?.nominal || String(sisa),
                                          },
                                        }))
                                      }
                                      className="w-4 h-4 accent-[#3B1F3D] cursor-pointer"
                                    />
                                  </td>
                                  <td className="py-2 px-2">
                                    <div className="font-mono font-bold text-slate-800">{dp.nomor_dp}</div>
                                    <div className="text-[10px] text-slate-400">PO: {dp.nomor_po}</div>
                                  </td>
                                  <td className="py-2 px-2 text-right font-mono text-slate-700">
                                    {formatRupiah(sisa)}
                                  </td>
                                  <td className="py-2 px-2">
                                    <input
                                      type="number"
                                      min={0}
                                      max={sisa}
                                      step="any"
                                      disabled={!st.checked}
                                      value={st.nominal}
                                      onChange={(e) =>
                                        setDpAllocMap((prev) => ({
                                          ...prev,
                                          [dp.id]: { checked: true, nominal: e.target.value },
                                        }))
                                      }
                                      className={`w-full h-8 px-2 rounded-md border font-mono text-right disabled:bg-slate-100 ${
                                        over ? 'border-rose-400 bg-rose-50' : 'border-slate-300'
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

                    <div className="pt-2 space-y-2 border-t border-slate-100">
                      <label className="font-bold text-slate-700 block">Lampiran Faktur</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={form.lampiran_url}
                          onChange={(e) => setForm((p) => ({ ...p, lampiran_url: e.target.value }))}
                          placeholder="https://... atau upload file"
                          className="flex-1 h-9 px-3 rounded-lg border border-slate-300"
                        />
                        <label className="h-9 px-3 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{uploading ? '...' : 'Upload'}</span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            className="hidden"
                            disabled={uploading}
                            onChange={(e) => handleFileUpload(e.target.files?.[0] || null)}
                          />
                        </label>
                      </div>
                      <textarea
                        rows={2}
                        value={form.catatan}
                        onChange={(e) => setForm((p) => ({ ...p, catatan: e.target.value }))}
                        placeholder="Catatan tambahan..."
                        className="w-full p-2.5 rounded-lg border border-slate-300"
                      />
                    </div>
                  </section>
                </div>
              </div>

              {/* Sticky Dark Footer */}
              <div className="sticky bottom-0 px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex flex-wrap items-center gap-4 text-[11px]">
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Gross Faktur</div>
                    <div className="font-mono font-bold text-sm">{formatRupiah(totals.grossFaktur)}</div>
                  </div>
                  <div className="w-px h-7 bg-slate-700 hidden sm:block" />
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">PPh</div>
                    <div className="font-mono font-bold text-sm text-amber-300">{formatRupiah(totals.pphNominal)}</div>
                  </div>
                  <div className="w-px h-7 bg-slate-700 hidden sm:block" />
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Alokasi DP</div>
                    <div className="font-mono font-bold text-sm text-sky-300">{formatRupiah(totals.totalDp)}</div>
                  </div>
                  <div className="w-px h-7 bg-slate-700 hidden sm:block" />
                  <div>
                    <div className="text-slate-400 uppercase font-bold text-[9px]">Net Hutang</div>
                    <div
                      className={`font-mono font-bold text-sm ${
                        totals.netHutang < 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {formatRupiah(totals.netHutang)}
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
                    disabled={totals.netHutang < -0.01 || uploading}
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
                  {detailData?.nomor_faktur || 'Detail Faktur'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {detailData ? `${detailData.nama_vendor || '-'} · ${detailData.no_faktur_vendor || 'Tanpa No. Vendor'}` : ''}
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
                <div className="py-10 text-center text-slate-400">Memuat detail faktur...</div>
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
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Tgl Faktur / Posting</div>
                      <div className="font-semibold text-slate-800 mt-1">
                        {formatDate(detailData.tanggal_faktur)} / {formatDate(detailData.posting_date)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Jatuh Tempo</div>
                      <div
                        className={`font-semibold mt-1 ${
                          isOverdue(detailData) ? 'text-rose-600 font-bold' : 'text-slate-800'
                        }`}
                      >
                        {formatDate(detailData.jatuh_tempo)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Ref Jurnal</div>
                      <div className="font-mono font-bold text-[#3B1F3D] mt-1">
                        {detailData.jurnal_nomor_referensi || '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Gross Faktur</div>
                      <div className="font-mono font-bold text-slate-900 mt-1">{formatRupiah(detailData.total_faktur)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">PPh ({detailData.pph_jenis || 'NONE'})</div>
                      <div className="font-mono font-bold text-amber-700 mt-1">{formatRupiah(detailData.pph_nominal)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Alokasi DP</div>
                      <div className="font-mono font-bold text-sky-700 mt-1">{formatRupiah(detailData.total_dp_dialokasi)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Net Hutang / Sisa</div>
                      <div className="font-mono font-extrabold text-emerald-700 mt-1">
                        {formatRupiah(detailData.total_net_hutang)} / {formatRupiah(detailData.sisa_hutang)}
                      </div>
                    </div>
                    {detailData.lampiran_url && (
                      <div className="col-span-2 sm:col-span-4">
                        <a
                          href={detailData.lampiran_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-700 font-semibold hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Lihat Lampiran Faktur
                        </a>
                      </div>
                    )}
                  </div>

                  {detailData.details && detailData.details.length > 0 && (
                    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                            <th className="py-2.5 px-3">Barang / Jasa</th>
                            <th className="py-2.5 px-3">COA</th>
                            <th className="py-2.5 px-3 text-right">Qty</th>
                            <th className="py-2.5 px-3 text-right">Harga</th>
                            <th className="py-2.5 px-3 text-right">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detailData.details.map((ln) => (
                            <tr key={ln.id}>
                              <td className="py-2.5 px-3 font-semibold text-slate-800">
                                {ln.nama_barang}
                                {ln.is_fixed_asset && (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 text-[9px] font-bold">
                                    ASET
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">
                                {ln.coa_kode} - {ln.coa_nama}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono">
                                {toNum(ln.qty)} {ln.satuan}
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

                  {detailData.dp_allocations && detailData.dp_allocations.length > 0 && (
                    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                      <h4 className="font-extrabold text-[11px] text-slate-800 uppercase">Alokasi Uang Muka (DP)</h4>
                      {detailData.dp_allocations.map((a) => (
                        <div key={a.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                          <span className="font-mono font-bold text-slate-700">{a.nomor_dp || `DP #${a.dp_id}`}</span>
                          <span className="font-mono font-bold text-sky-700">{formatRupiah(a.nominal_dialokasi)}</span>
                        </div>
                      ))}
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
                  {canManage && ['DRAFT', 'BELUM_LUNAS'].includes(detailData.status) && toNum(detailData.total_terbayar) === 0 && (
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
                  {canManage && detailData.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => handleAction(detailData, 'post')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Posting Faktur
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
