'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  Lock,
  Package,
  Plus,
  Search,
  Send,
  ShoppingCart,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';
import { SearchableSelect, SearchableSelectOption } from '@/components/ui/SearchableSelect';
import { useActiveSatelit } from '@/lib/activeSatelit';
import type {
  PoDetailInput,
  PoHeaderRow,
  PoStatus,
  PoUpsertInput,
} from '@/components/pembelian/pembelianTypes';

interface AuthInfo {
  user_id?: number;
  satelit_id?: number;
  is_super_admin?: boolean;
  permissions?: string[];
}

interface SatelitOption {
  id: number;
  kode_satelit: string | null;
  nama_satelit: string;
  alamat: string | null;
  kota: string | null;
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
  syarat_pembayaran: string | null;
  tipe_ppn: string | null;
}

interface BarangOption {
  id: number;
  kode_barang: string;
  nama: string;
  nilai_perolehan: number | string;
}

interface OpenPrLineOption {
  id: number;
  pr_id: number;
  nomor_pr: string;
  satelit_id: number;
  komisi_id: number | null;
  anggaran_id: string | null;
  tanggal_request: string;
  barang_id: number | null;
  barang_kode: string | null;
  coa_id: number | null;
  coa_kode: string | null;
  coa_nama: string | null;
  preferred_vendor_id: number | null;
  preferred_vendor_nama: string | null;
  nama_barang: string;
  qty: number | string;
  qty_dipesan: number | string;
  qty_sisa: number | string;
  satuan: string;
  estimasi_harga: number | string;
  alasan: string | null;
}

interface PoLineForm {
  key: string;
  pr_detail_id: string;
  nomor_pr: string;
  barang_id: string;
  nama_barang: string;
  coa_id: string;
  qty: string;
  satuan: string;
  harga_satuan: string;
  diskon_persen: string;
  ppn_persen: string;
  keterangan: string;
}

interface PoFormState {
  id: number;
  nomor_po: string;
  vendor_id: string;
  satelit_id: string;
  komisi_id: string;
  anggaran_id: string;
  tanggal_po: string;
  tanggal_kirim_diharapkan: string;
  syarat_pembayaran: string;
  alamat_pengiriman: string;
  keterangan: string;
  catatan_vendor: string;
  diskon_nominal: string;
  ppn_persen: string;
  ongkos_kirim: string;
  details: PoLineForm[];
}

const SYARAT_PEMBAYARAN_OPTIONS = [
  'COD / Tunai',
  'Net 7',
  'Net 14',
  'Net 30',
  'Net 45',
  'Net 60',
];

const PO_STATUS_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: 'Semua Status' },
  { value: 'DRAFT', label: 'DRAFT' },
  { value: 'DIPESAN', label: 'DIPESAN' },
  { value: 'DITERIMA_SEBAGIAN', label: 'DITERIMA SEBAGIAN' },
  { value: 'DITERIMA', label: 'DITERIMA' },
  { value: 'DITUTUP', label: 'DITUTUP' },
  { value: 'BATAL', label: 'BATAL' },
];

function getPoStatusBadge(status: PoStatus): { label: string; cls: string } {
  switch (status) {
    case 'DRAFT':
      return { label: 'DRAFT', cls: 'bg-slate-100 text-slate-700' };
    case 'DIPESAN':
      return { label: 'DIPESAN', cls: 'bg-sky-100 text-sky-700' };
    case 'DITERIMA_SEBAGIAN':
      return { label: 'SEBAGIAN', cls: 'bg-amber-100 text-amber-700' };
    case 'DITERIMA':
      return { label: 'DITERIMA', cls: 'bg-emerald-100 text-emerald-700' };
    case 'DITUTUP':
      return { label: 'DITUTUP', cls: 'bg-indigo-100 text-indigo-700' };
    case 'BATAL':
      return { label: 'BATAL', cls: 'bg-rose-100 text-rose-700' };
  }
}

function formatRupiah(val: number | string | null | undefined): string {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return 'Rp 0';
  return `Rp ${Math.round(num).toLocaleString('id-ID')}`;
}

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

function formatDate(val: string | null | undefined): string {
  if (!val) return '-';
  return val.slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatSatelitAddress(sat: SatelitOption | undefined): string {
  if (!sat) return '';
  return [sat.alamat, sat.kota].filter(Boolean).join(', ');
}

function inferVendorPpnPersen(tipePpn: string | null | undefined): number {
  if (!tipePpn) return 0;
  if (/11\s*%/i.test(tipePpn) || (/^pkp/i.test(tipePpn) && !/non/i.test(tipePpn))) {
    return 11;
  }
  return 0;
}

function makeEmptyLine(defaultPpn = '0'): PoLineForm {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    pr_detail_id: '',
    nomor_pr: '',
    barang_id: '',
    nama_barang: '',
    coa_id: '',
    qty: '1',
    satuan: 'Pcs',
    harga_satuan: '0',
    diskon_persen: '0',
    ppn_persen: defaultPpn,
    keterangan: '',
  };
}

function makeEmptyForm(defaultSatelitId: string, defaultAlamat: string): PoFormState {
  return {
    id: 0,
    nomor_po: '',
    vendor_id: '',
    satelit_id: defaultSatelitId,
    komisi_id: '',
    anggaran_id: '',
    tanggal_po: todayIso(),
    tanggal_kirim_diharapkan: '',
    syarat_pembayaran: 'Net 30',
    alamat_pengiriman: defaultAlamat,
    keterangan: '',
    catatan_vendor: '',
    diskon_nominal: '0',
    ppn_persen: '0',
    ongkos_kirim: '0',
    details: [makeEmptyLine('0')],
  };
}

export default function PesananPembelianPage() {
  const { activeSatelitId } = useActiveSatelit();
  const [auth, setAuth] = useState<AuthInfo | null>(null);

  const [rows, setRows] = useState<PoHeaderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');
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
  const [form, setForm] = useState<PoFormState>(makeEmptyForm('', ''));

  // Multi-PR Loader Modal
  const [prPickerOpen, setPrPickerOpen] = useState(false);
  const [prPickerLoading, setPrPickerLoading] = useState(false);
  const [openPrLines, setOpenPrLines] = useState<OpenPrLineOption[]>([]);
  const [prPickerSearch, setPrPickerSearch] = useState('');
  const [selectedPrLineIds, setSelectedPrLineIds] = useState<number[]>([]);

  // Detail / Action Modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<PoHeaderRow | null>(null);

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
  const canAction = Boolean(
    auth?.is_super_admin ||
      auth?.permissions?.includes('pembelian_create') ||
      auth?.permissions?.includes('pembelian_approve') ||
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
        console.error('[PembelianPO] init error:', e);
      }
    };
    loadInit();
    return () => {
      active = false;
    };
  }, [activeSatelitId]);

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
      if (vendorFilter) qs.set('vendor_id', vendorFilter);
      const effectiveSat = canMultiSatelit ? satelitFilter : String(auth.satelit_id || '');
      if (effectiveSat) qs.set('satelit_id', effectiveSat);

      const res = await fetch(`/api/pembelian/po?${qs.toString()}`);
      const json = (await res.json()) as {
        success?: boolean;
        data?: PoHeaderRow[];
        meta?: { total?: number; summary?: Record<string, number> };
      };
      if (json.success) {
        setRows(json.data || []);
        setTotal(Number(json.meta?.total ?? 0));
        setSummary(json.meta?.summary || {});
      }
    } catch (e) {
      console.error('[PembelianPO] load error:', e);
    } finally {
      setLoading(false);
    }
  }, [auth, canMultiSatelit, offset, satelitFilter, search, statusFilter, vendorFilter]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const vendorSelectOptions: SearchableSelectOption[] = useMemo(
    () =>
      vendorOptions.map((v) => ({
        value: v.id,
        label: v.nama_vendor,
        sublabel: `${v.kode_vendor} · ${v.tipe_ppn || 'Non-PKP'}`,
      })),
    [vendorOptions]
  );

  const coaSelectOptions: SearchableSelectOption[] = useMemo(
    () => coaOptions.map((c) => ({ value: c.id, label: `${c.kode_akun} - ${c.nama_akun}` })),
    [coaOptions]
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

  const calc = useMemo(() => {
    let subtotal = 0;
    let linePpnTotal = 0;
    for (const l of form.details) {
      const qty = Math.max(0, Number(l.qty || 0));
      const harga = Math.max(0, Number(l.harga_satuan || 0));
      const disc = Math.min(Math.max(Number(l.diskon_persen || 0), 0), 100);
      const ppn = Math.min(Math.max(Number(l.ppn_persen || 0), 0), 100);
      const lineSub = roundMoney(qty * harga * (1 - disc / 100));
      subtotal = roundMoney(subtotal + lineSub);
      linePpnTotal = roundMoney(linePpnTotal + roundMoney((lineSub * ppn) / 100));
    }
    const diskonNominal = Math.max(0, roundMoney(Number(form.diskon_nominal || 0)));
    const headerPpnPersen = Math.min(Math.max(Number(form.ppn_persen || 0), 0), 100);
    const dpp = Math.max(0, roundMoney(subtotal - diskonNominal));
    const ppnNominal = headerPpnPersen > 0 ? roundMoney((dpp * headerPpnPersen) / 100) : linePpnTotal;
    const ongkir = Math.max(0, roundMoney(Number(form.ongkos_kirim || 0)));
    const totalPo = roundMoney(dpp + ppnNominal + ongkir);
    return { subtotal, diskonNominal, headerPpnPersen, ppnNominal, ongkir, totalPo };
  }, [form.details, form.diskon_nominal, form.ppn_persen, form.ongkos_kirim]);

  const filteredPrLines = useMemo(() => {
    const q = prPickerSearch.trim().toLowerCase();
    if (!q) return openPrLines;
    return openPrLines.filter((l) =>
      `${l.nomor_pr} ${l.nama_barang} ${l.preferred_vendor_nama || ''}`.toLowerCase().includes(q)
    );
  }, [openPrLines, prPickerSearch]);

  const openCreate = () => {
    const defaultSat = canMultiSatelit
      ? satelitFilter || (satelitOptions[0] ? String(satelitOptions[0].id) : String(auth?.satelit_id || ''))
      : String(auth?.satelit_id || '');
    const satObj = satelitOptions.find((s) => String(s.id) === defaultSat);
    setForm(makeEmptyForm(defaultSat, formatSatelitAddress(satObj)));
    setFormOpen(true);
  };

  const openEdit = async (row: PoHeaderRow) => {
    if (row.status !== 'DRAFT') return;
    setSubmitState({ status: 'loading', message: 'Memuat detail PO...' });
    try {
      const res = await fetch(`/api/pembelian/po/${row.id}`);
      const json = (await res.json()) as { success?: boolean; data?: PoHeaderRow; message?: string };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.message || 'Gagal memuat detail PO');
      }
      const d = json.data;
      setForm({
        id: d.id,
        nomor_po: d.nomor_po,
        vendor_id: String(d.vendor_id),
        satelit_id: String(d.satelit_id),
        komisi_id: d.komisi_id ? String(d.komisi_id) : '',
        anggaran_id: d.anggaran_id || '',
        tanggal_po: formatDate(d.tanggal_po),
        tanggal_kirim_diharapkan: d.tanggal_kirim_diharapkan ? formatDate(d.tanggal_kirim_diharapkan) : '',
        syarat_pembayaran: d.syarat_pembayaran || 'Net 30',
        alamat_pengiriman: d.alamat_pengiriman || '',
        keterangan: d.keterangan || '',
        catatan_vendor: d.catatan_vendor || '',
        diskon_nominal: String(d.diskon_nominal || 0),
        ppn_persen: String(d.ppn_persen || 0),
        ongkos_kirim: String(d.ongkos_kirim || 0),
        details: (d.details || []).map((line) => ({
          key: `row-${line.id}`,
          pr_detail_id: line.pr_detail_id ? String(line.pr_detail_id) : '',
          nomor_pr: line.nomor_pr || '',
          barang_id: line.barang_id ? String(line.barang_id) : '',
          nama_barang: line.nama_barang,
          coa_id: line.coa_id ? String(line.coa_id) : '',
          qty: String(line.qty),
          satuan: line.satuan || 'Pcs',
          harga_satuan: String(line.harga_satuan),
          diskon_persen: String(line.diskon_persen || 0),
          ppn_persen: String(line.ppn_persen || 0),
          keterangan: line.keterangan || '',
        })),
      });
      setSubmitState({ status: 'idle', message: '' });
      setDetailOpen(false);
      setFormOpen(true);
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal memuat detail PO',
      });
    }
  };

  const openDetail = async (row: PoHeaderRow) => {
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/pembelian/po/${row.id}`);
      const json = (await res.json()) as { success?: boolean; data?: PoHeaderRow };
      if (json.success && json.data) setDetailData(json.data);
      else setDetailData(row);
    } catch {
      setDetailData(row);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleVendorChange = (vendorIdStr: string) => {
    const v = vendorOptions.find((item) => String(item.id) === vendorIdStr);
    const defaultPpn = inferVendorPpnPersen(v?.tipe_ppn);
    setForm((prev) => ({
      ...prev,
      vendor_id: vendorIdStr,
      syarat_pembayaran: v?.syarat_pembayaran || prev.syarat_pembayaran || 'Net 30',
      ppn_persen: String(defaultPpn),
      details: prev.details.map((l) => ({
        ...l,
        ppn_persen: defaultPpn > 0 ? '0' : l.ppn_persen,
      })),
    }));
  };

  const handleSatelitChange = (satIdStr: string) => {
    const sat = satelitOptions.find((s) => String(s.id) === satIdStr);
    setForm((prev) => ({
      ...prev,
      satelit_id: satIdStr,
      komisi_id: '',
      anggaran_id: '',
      alamat_pengiriman: formatSatelitAddress(sat) || prev.alamat_pengiriman,
    }));
  };

  const openPrLoader = async () => {
    if (!form.satelit_id) {
      setSubmitState({ status: 'error', message: 'Pilih Satelit terlebih dahulu sebelum menarik item PR' });
      return;
    }
    setPrPickerOpen(true);
    setPrPickerLoading(true);
    setSelectedPrLineIds([]);
    setPrPickerSearch('');
    try {
      const qs = new URLSearchParams({ type: 'open_pr_lines', satelit_id: form.satelit_id });
      const res = await fetch(`/api/pembelian/options?${qs.toString()}`);
      const json = (await res.json()) as { success?: boolean; data?: OpenPrLineOption[] };
      if (json.success && Array.isArray(json.data)) {
        setOpenPrLines(json.data);
      } else {
        setOpenPrLines([]);
      }
    } catch {
      setOpenPrLines([]);
    } finally {
      setPrPickerLoading(false);
    }
  };

  const applySelectedPrLines = () => {
    if (selectedPrLineIds.length === 0) {
      setPrPickerOpen(false);
      return;
    }
    const existingPrDetailIds = new Set(form.details.map((l) => l.pr_detail_id).filter(Boolean));
    const chosen = openPrLines.filter(
      (l) => selectedPrLineIds.includes(l.id) && !existingPrDetailIds.has(String(l.id))
    );
    if (chosen.length === 0) {
      setPrPickerOpen(false);
      return;
    }
    const newLines: PoLineForm[] = chosen.map((c) => ({
      key: `pr-${c.id}-${Date.now()}`,
      pr_detail_id: String(c.id),
      nomor_pr: c.nomor_pr,
      barang_id: c.barang_id ? String(c.barang_id) : '',
      nama_barang: c.nama_barang,
      coa_id: c.coa_id ? String(c.coa_id) : '',
      qty: String(Number(c.qty_sisa || c.qty || 1)),
      satuan: c.satuan || 'Pcs',
      harga_satuan: String(Number(c.estimasi_harga || 0)),
      diskon_persen: '0',
      ppn_persen: '0',
      keterangan: c.alasan || '',
    }));

    setForm((prev) => {
      const cleanedExisting = prev.details.filter(
        (l) => l.nama_barang.trim() !== '' || l.pr_detail_id !== ''
      );
      const firstChosen = chosen[0];
      return {
        ...prev,
        komisi_id: prev.komisi_id || (firstChosen?.komisi_id ? String(firstChosen.komisi_id) : ''),
        anggaran_id: prev.anggaran_id || firstChosen?.anggaran_id || '',
        details: [...cleanedExisting, ...newLines],
      };
    });
    setPrPickerOpen(false);
  };

  const updateLine = (key: string, patch: Partial<PoLineForm>) => {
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
      harga_satuan: found && Number(found.nilai_perolehan) > 0 ? String(Number(found.nilai_perolehan)) : '0',
    });
  };

  const savePo = async (alsoOrder: boolean) => {
    if (!form.vendor_id) {
      setSubmitState({ status: 'error', message: 'Vendor wajib dipilih' });
      return;
    }
    if (!form.satelit_id) {
      setSubmitState({ status: 'error', message: 'Satelit wajib dipilih' });
      return;
    }
    if (!form.tanggal_po) {
      setSubmitState({ status: 'error', message: 'Tanggal PO wajib diisi' });
      return;
    }
    if (form.details.length === 0) {
      setSubmitState({ status: 'error', message: 'Minimal tambahkan 1 item PO' });
      return;
    }

    const detailsPayload: PoDetailInput[] = [];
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
      const harga = Number(l.harga_satuan || 0);
      if (!Number.isFinite(harga) || harga < 0) {
        setSubmitState({ status: 'error', message: `Baris ke-${i + 1}: Harga satuan tidak valid` });
        return;
      }
      detailsPayload.push({
        pr_detail_id: l.pr_detail_id ? Number(l.pr_detail_id) : null,
        barang_id: l.barang_id ? Number(l.barang_id) : null,
        coa_id: l.coa_id ? Number(l.coa_id) : null,
        nama_barang: l.nama_barang.trim(),
        qty,
        satuan: l.satuan.trim() || 'Pcs',
        harga_satuan: harga,
        diskon_persen: Math.min(Math.max(Number(l.diskon_persen || 0), 0), 100),
        ppn_persen: Math.min(Math.max(Number(l.ppn_persen || 0), 0), 100),
        keterangan: l.keterangan.trim() || null,
      });
    }

    const payload: PoUpsertInput = {
      vendor_id: Number(form.vendor_id),
      satelit_id: Number(form.satelit_id),
      komisi_id: form.komisi_id ? Number(form.komisi_id) : null,
      anggaran_id: form.anggaran_id || null,
      tanggal_po: form.tanggal_po,
      tanggal_kirim_diharapkan: form.tanggal_kirim_diharapkan || null,
      syarat_pembayaran: form.syarat_pembayaran || null,
      alamat_pengiriman: form.alamat_pengiriman.trim() || null,
      keterangan: form.keterangan.trim() || null,
      catatan_vendor: form.catatan_vendor.trim() || null,
      diskon_nominal: Number(form.diskon_nominal || 0),
      ppn_persen: Number(form.ppn_persen || 0),
      ongkos_kirim: Number(form.ongkos_kirim || 0),
      details: detailsPayload,
    };

    setSubmitState({
      status: 'loading',
      message: alsoOrder ? 'Menyimpan & menerbitkan PO...' : 'Menyimpan draft PO...',
    });

    try {
      const isEdit = form.id > 0;
      const res = await fetch(isEdit ? `/api/pembelian/po/${form.id}` : '/api/pembelian/po', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { success?: boolean; data?: PoHeaderRow; message?: string };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.message || 'Gagal menyimpan PO');
      }

      let finalMsg = json.message || 'PO berhasil disimpan';
      if (alsoOrder) {
        const actRes = await fetch(`/api/pembelian/po/${json.data.id}/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'order' }),
        });
        const actJson = (await actRes.json()) as { success?: boolean; message?: string };
        if (!actRes.ok || !actJson.success) {
          throw new Error(actJson.message || 'Draft tersimpan, namun gagal menerbitkan PO');
        }
        finalMsg = actJson.message || `PO ${json.data.nomor_po} berhasil diterbitkan`;
      }

      setSubmitState({ status: 'success', message: finalMsg });
      setFormOpen(false);
      loadList();
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan PO',
      });
    }
  };

  const executePoAction = async (po: PoHeaderRow, action: 'order' | 'close' | 'cancel') => {
    const labelMap: Record<typeof action, string> = {
      order: 'Menerbitkan PO...',
      close: 'Menutup PO...',
      cancel: 'Membatalkan PO...',
    };
    setSubmitState({ status: 'loading', message: labelMap[action] });
    try {
      const res = await fetch(`/api/pembelian/po/${po.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { success?: boolean; data?: PoHeaderRow; message?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Gagal memperbarui status PO');
      }
      setSubmitState({ status: 'success', message: json.message || 'Status PO diperbarui' });
      setDetailOpen(false);
      loadList();
    } catch (err: unknown) {
      setSubmitState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal memperbarui status PO',
      });
    }
  };

  const confirmPoAction = (po: PoHeaderRow, action: 'close' | 'cancel') => {
    setConfirmState({
      isOpen: true,
      title: action === 'cancel' ? 'Batalkan PO?' : 'Tutup PO?',
      message:
        action === 'cancel'
          ? `PO "${po.nomor_po}" akan dibatalkan dan alokasi qty ke PR (bila ada) akan dilepaskan.`
          : `PO "${po.nomor_po}" akan ditandai selesai/ditutup meskipun belum seluruhnya diterima.`,
      variant: action === 'cancel' ? 'danger' : 'primary',
      onConfirm: () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        executePoAction(po, action);
      },
    });
  };

  const handleDelete = (row: PoHeaderRow) => {
    setConfirmState({
      isOpen: true,
      title: 'Hapus Draft PO?',
      message: `Draft PO "${row.nomor_po}" akan dihapus permanen.`,
      variant: 'danger',
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Menghapus draft PO...' });
        try {
          const res = await fetch(`/api/pembelian/po/${row.id}`, { method: 'DELETE' });
          const json = (await res.json()) as { success?: boolean; message?: string };
          if (!res.ok || !json.success) throw new Error(json.message || 'Gagal menghapus PO');
          setSubmitState({ status: 'success', message: json.message || 'Draft PO dihapus' });
          loadList();
        } catch (err: unknown) {
          setSubmitState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Gagal menghapus PO',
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
            <ShoppingCart className="w-6 h-6 text-[#3B1F3D]" />
            <span>Pesanan Pembelian (PO)</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Terbitkan Purchase Order ke vendor secara langsung atau tarik item dari beberapa PR yang telah disetujui.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Buat Pesanan Baru
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Total PO</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{summary.total_count ?? total}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#3B1F3D] flex items-center justify-center shrink-0">
            <ShoppingCart className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-sky-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-sky-700 uppercase tracking-wide">Dipesan</div>
            <div className="text-2xl font-extrabold text-sky-700 mt-1">{summary.ordered_count ?? 0}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Send className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wide">Diterima Sebagian</div>
            <div className="text-2xl font-extrabold text-amber-700 mt-1">{summary.partial_count ?? 0}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">Total Nilai PO</div>
          <div className="text-lg sm:text-xl font-extrabold text-emerald-700 mt-1 truncate">
            {formatRupiah(summary.total_po ?? 0)}
          </div>
          <div className="text-[11px] text-emerald-600">DP: {formatRupiah(summary.total_dp ?? 0)}</div>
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
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white disabled:bg-slate-100"
            >
              {canMultiSatelit && <option value="">Semua Satelit</option>}
              {satelitOptions.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.nama_satelit}
                </option>
              ))}
            </select>
            <div className="min-w-[200px]">
              <SearchableSelect
                options={vendorSelectOptions}
                value={vendorFilter}
                onChange={(val) => {
                  setVendorFilter(val);
                  setOffset(0);
                }}
                placeholder="Semua Vendor"
                allowClear
                clearLabel="-- Semua Vendor --"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setOffset(0);
              }}
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
            >
              {PO_STATUS_FILTER_OPTIONS.map((opt) => (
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
              placeholder="Cari Nomor PO, Vendor, Keterangan..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-[#3B1F3D]"
            />
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-3">ID PO</th>
                <th className="py-3 px-3">Tanggal</th>
                <th className="py-3 px-3">Vendor</th>
                <th className="py-3 px-3">Satelit</th>
                <th className="py-3 px-3">Keterangan</th>
                <th className="py-3 px-3 text-right">Total</th>
                <th className="py-3 px-3 text-center">Diterima</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Memuat data PO...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Belum ada Pesanan Pembelian yang sesuai filter.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const badge = getPoStatusBadge(r.status);
                  const totalQty = Number(r.total_qty ?? 0);
                  const recvQty = Number(r.total_qty_diterima ?? 0);
                  const pct = totalQty > 0 ? Math.min(100, Math.round((recvQty / totalQty) * 100)) : 0;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-mono font-bold text-[#3B1F3D] whitespace-nowrap">
                        <button type="button" onClick={() => openDetail(r)} className="hover:underline cursor-pointer">
                          {r.nomor_po}
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600">{formatDate(r.tanggal_po)}</td>
                      <td className="py-3 px-3 text-slate-800 font-semibold">{r.nama_vendor || '-'}</td>
                      <td className="py-3 px-3 text-slate-600">{r.nama_satelit || '-'}</td>
                      <td className="py-3 px-3 text-slate-600 max-w-[200px]">
                        <div className="truncate">{r.keterangan || '-'}</div>
                        <div className="text-[10px] text-slate-400">{r.jumlah_item ?? 0} item</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-800 whitespace-nowrap">
                        {formatRupiah(r.total_po)}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="w-20 mx-auto">
                          <div className="text-[10px] font-bold text-slate-600">
                            {recvQty}/{totalQty} ({pct}%)
                          </div>
                          <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden mt-0.5">
                            <div
                              className={`h-full rounded-full ${
                                pct >= 100 ? 'bg-emerald-500' : pct > 0 ? 'bg-amber-500' : 'bg-slate-300'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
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
                            title="Lihat / Aksi PO"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canCreate && r.status === 'DRAFT' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(r)}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                                title="Edit Draft PO"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(r)}
                                className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Hapus Draft PO"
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

      {/* Create / Edit PO Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-6xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[#3B1F3D] shrink-0">
                  <ShoppingCart className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    {form.id ? `Edit Pesanan Pembelian (${form.nomor_po})` : 'Buat Pesanan Pembelian (PO) Baru'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Pilih vendor (auto-fill syarat bayar &amp; PPN), lalu tarik item dari PR disetujui atau tambah manual.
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
              {/* Header Info */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px] pb-2 border-b border-slate-100">
                  1. Informasi Vendor &amp; Pengiriman
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Vendor / Supplier <span className="text-rose-500">*</span>
                    </label>
                    <SearchableSelect
                      options={vendorSelectOptions}
                      value={form.vendor_id}
                      onChange={handleVendorChange}
                      placeholder="-- Pilih Vendor --"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Satelit <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={form.satelit_id}
                      disabled={!canMultiSatelit}
                      onChange={(e) => handleSatelitChange(e.target.value)}
                      className="w-full h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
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
                      className="w-full h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white"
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
                      Tanggal PO <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={form.tanggal_po}
                      onChange={(e) => setForm((p) => ({ ...p, tanggal_po: e.target.value }))}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Estimasi Kirim</label>
                    <input
                      type="date"
                      value={form.tanggal_kirim_diharapkan}
                      onChange={(e) => setForm((p) => ({ ...p, tanggal_kirim_diharapkan: e.target.value }))}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Syarat Pembayaran</label>
                    <select
                      value={form.syarat_pembayaran}
                      onChange={(e) => setForm((p) => ({ ...p, syarat_pembayaran: e.target.value }))}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                    >
                      {SYARAT_PEMBAYARAN_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1">Alamat Pengiriman</label>
                    <input
                      type="text"
                      value={form.alamat_pengiriman}
                      onChange={(e) => setForm((p) => ({ ...p, alamat_pengiriman: e.target.value }))}
                      placeholder="Otomatis dari alamat satelit terpilih"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1">Keterangan Internal</label>
                    <input
                      type="text"
                      value={form.keterangan}
                      onChange={(e) => setForm((p) => ({ ...p, keterangan: e.target.value }))}
                      placeholder="Catatan internal pengadaan"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Catatan untuk Vendor</label>
                    <input
                      type="text"
                      value={form.catatan_vendor}
                      onChange={(e) => setForm((p) => ({ ...p, catatan_vendor: e.target.value }))}
                      placeholder="Instruksi pengiriman/kemasan"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>
              </section>

              {/* Lines */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div>
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      2. Daftar Item PO ({form.details.length})
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Jika PPN Header diisi &gt; 0%, pajak dihitung dari DPP header; jika 0%, memakai PPN per baris.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={openPrLoader}
                      className="px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> Tarik Item dari PR Disetujui
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, details: [...p.details, makeEmptyLine('0')] }))}
                      className="px-3 py-1.5 rounded-lg bg-[#3B1F3D] hover:bg-[#4e2a51] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Item Manual
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {form.details.map((line, idx) => {
                    const qty = Math.max(0, Number(line.qty || 0));
                    const harga = Math.max(0, Number(line.harga_satuan || 0));
                    const disc = Math.min(Math.max(Number(line.diskon_persen || 0), 0), 100);
                    const sub = roundMoney(qty * harga * (1 - disc / 100));
                    return (
                      <div key={line.key} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-extrabold text-slate-500">Item #{idx + 1}</span>
                            {line.pr_detail_id && (
                              <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                                Ref PR: {line.nomor_pr || `#${line.pr_detail_id}`}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-bold text-slate-800">
                              Subtotal: {formatRupiah(sub)}
                            </span>
                            {form.details.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((p) => ({ ...p, details: p.details.filter((l) => l.key !== line.key) }))
                                }
                                className="p-1 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                          <div className="md:col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">
                              Link Master Barang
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
                          <div className="md:col-span-4">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">
                              Nama Barang / Jasa <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={line.nama_barang}
                              onChange={(e) => updateLine(line.key, { nama_barang: e.target.value })}
                              className="w-full h-[38px] px-3 rounded-lg border border-slate-300 bg-white"
                            />
                          </div>
                          <div className="md:col-span-5">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">Akun COA</label>
                            <SearchableSelect
                              options={coaSelectOptions}
                              value={line.coa_id}
                              onChange={(val) => updateLine(line.key, { coa_id: val })}
                              placeholder="Pilih akun COA..."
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
                              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">Harga Satuan (Rp)</label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={line.harga_satuan}
                              onChange={(e) => updateLine(line.key, { harga_satuan: e.target.value })}
                              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">Diskon %</label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              value={line.diskon_persen}
                              onChange={(e) => updateLine(line.key, { diskon_persen: e.target.value })}
                              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">
                              PPN Baris % {calc.headerPpnPersen > 0 ? '(pakai header)' : ''}
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              disabled={calc.headerPpnPersen > 0}
                              value={line.ppn_persen}
                              onChange={(e) => updateLine(line.key, { ppn_persen: e.target.value })}
                              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono disabled:bg-slate-100 disabled:text-slate-400"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Summary Inputs */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 lg:grid-cols-2 gap-4 shadow-2xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Diskon Header (Rp)</label>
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
                    <label className="font-bold text-slate-700 block mb-1">PPN Header (%)</label>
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
                    <label className="font-bold text-slate-700 block mb-1">Ongkos Kirim (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={form.ongkos_kirim}
                      onChange={(e) => setForm((p) => ({ ...p, ongkos_kirim: e.target.value }))}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
                    />
                  </div>
                </div>

                <div className="bg-slate-50 rounded-xl border border-slate-200 p-3 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Subtotal Item</span>
                    <span className="font-mono font-semibold">{formatRupiah(calc.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Diskon</span>
                    <span className="font-mono font-semibold text-rose-600">
                      - {formatRupiah(calc.diskonNominal)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      PPN {calc.headerPpnPersen > 0 ? `(${calc.headerPpnPersen}%)` : '(per baris)'}
                    </span>
                    <span className="font-mono font-semibold">{formatRupiah(calc.ppnNominal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Ongkos Kirim</span>
                    <span className="font-mono font-semibold">{formatRupiah(calc.ongkir)}</span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-slate-200 text-sm">
                    <span className="font-extrabold text-slate-900">Total PO</span>
                    <span className="font-mono font-extrabold text-[#3B1F3D]">{formatRupiah(calc.totalPo)}</span>
                  </div>
                </div>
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
                <div className="hidden md:flex items-center gap-4 text-[11px]">
                  <span>
                    <span className="text-slate-400">Subtotal: </span>
                    <span className="font-mono font-bold">{formatRupiah(calc.subtotal)}</span>
                  </span>
                  <span>
                    <span className="text-slate-400">PPN: </span>
                    <span className="font-mono font-bold">{formatRupiah(calc.ppnNominal)}</span>
                  </span>
                  <span>
                    <span className="text-slate-400">Total PO: </span>
                    <span className="font-mono font-extrabold text-emerald-400">{formatRupiah(calc.totalPo)}</span>
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => savePo(false)}
                  className="px-4 py-2 rounded-xl border border-slate-600 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  Simpan Draft
                </button>
                <button
                  type="button"
                  onClick={() => savePo(true)}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" /> Terbitkan PO
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Multi-PR Line Picker Modal */}
      {prPickerOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">Tarik Item dari PR Disetujui</h4>
                <p className="text-[11px] text-slate-500">Pilih satu atau lebih item dari berbagai PR untuk dimasukkan ke PO ini.</p>
              </div>
              <button
                type="button"
                onClick={() => setPrPickerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b border-slate-100 bg-slate-50">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={prPickerSearch}
                  onChange={(e) => setPrPickerSearch(e.target.value)}
                  placeholder="Cari Nomor PR, Nama Barang, atau Vendor Referensi..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-xs"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {prPickerLoading ? (
                <div className="py-10 text-center text-xs text-slate-400">Memuat item PR yang disetujui...</div>
              ) : filteredPrLines.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Tidak ada item PR disetujui yang tersisa untuk satelit ini.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                        <th className="py-2.5 px-2.5 text-center w-10">Pilih</th>
                        <th className="py-2.5 px-3">No. PR</th>
                        <th className="py-2.5 px-3">Barang / Jasa</th>
                        <th className="py-2.5 px-3 text-right">Sisa Qty</th>
                        <th className="py-2.5 px-3 text-right">Est. Harga</th>
                        <th className="py-2.5 px-3">Vendor Pref.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPrLines.map((l) => {
                        const alreadyAdded = form.details.some((d) => d.pr_detail_id === String(l.id));
                        const checked = selectedPrLineIds.includes(l.id);
                        return (
                          <tr key={l.id} className={alreadyAdded ? 'bg-slate-50 opacity-50' : 'hover:bg-slate-50'}>
                            <td className="py-2.5 px-2.5 text-center">
                              <input
                                type="checkbox"
                                disabled={alreadyAdded}
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) setSelectedPrLineIds((p) => [...p, l.id]);
                                  else setSelectedPrLineIds((p) => p.filter((x) => x !== l.id));
                                }}
                                className="w-4 h-4 accent-[#3B1F3D] cursor-pointer"
                              />
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-[#3B1F3D] whitespace-nowrap">
                              {l.nomor_pr}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-slate-800">{l.nama_barang}</div>
                              {l.coa_kode && (
                                <div className="text-[10px] text-slate-400">
                                  COA: {l.coa_kode} - {l.coa_nama}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                              {Number(l.qty_sisa)} {l.satuan}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                              {formatRupiah(l.estimasi_harga)}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">{l.preferred_vendor_nama || '-'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPrPickerOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={applySelectedPrLines}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                Masukkan ke PO ({selectedPrLineIds.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail / Action Modal */}
      {detailOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-5xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                    {detailData?.nomor_po || 'Detail PO'}
                  </h3>
                  {detailData && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        getPoStatusBadge(detailData.status).cls
                      }`}
                    >
                      {getPoStatusBadge(detailData.status).label}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {detailData?.nama_vendor || '-'} · {detailData?.nama_satelit || '-'} · Tgl:{' '}
                  {formatDate(detailData?.tanggal_po)}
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
                <div className="py-12 text-center text-slate-400">Memuat detail PO...</div>
              ) : (
                <>
                  <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Syarat Bayar</div>
                      <div className="font-bold text-slate-800 mt-0.5">{detailData.syarat_pembayaran || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Est. Kirim</div>
                      <div className="font-bold text-slate-800 mt-0.5">
                        {formatDate(detailData.tanggal_kirim_diharapkan)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">DP Tercatat</div>
                      <div className="font-mono font-bold text-amber-700 mt-0.5">
                        {formatRupiah(detailData.total_dp)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Total PO</div>
                      <div className="font-mono font-extrabold text-[#3B1F3D] mt-0.5">
                        {formatRupiah(detailData.total_po)}
                      </div>
                    </div>
                    {detailData.alamat_pengiriman && (
                      <div className="col-span-2 sm:col-span-4 pt-2 border-t border-slate-100">
                        <div className="text-[10px] font-bold text-slate-400 uppercase">Alamat Pengiriman</div>
                        <div className="text-slate-700 mt-0.5">{detailData.alamat_pengiriman}</div>
                      </div>
                    )}
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      Item Pesanan ({detailData.details?.length || 0})
                    </h4>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                            <th className="py-2.5 px-3">Barang / Jasa</th>
                            <th className="py-2.5 px-3 text-right">Qty PO</th>
                            <th className="py-2.5 px-3 text-right">Diterima</th>
                            <th className="py-2.5 px-3 text-right">Ditagih</th>
                            <th className="py-2.5 px-3 text-right">Harga</th>
                            <th className="py-2.5 px-3 text-right">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(detailData.details || []).map((l) => (
                            <tr key={l.id}>
                              <td className="py-2.5 px-3">
                                <div className="font-bold text-slate-800">{l.nama_barang}</div>
                                {l.nomor_pr && (
                                  <div className="text-[10px] text-indigo-600 font-semibold">PR: {l.nomor_pr}</div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                                {l.qty} {l.satuan}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-emerald-700 whitespace-nowrap">
                                {l.qty_diterima}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-sky-700 whitespace-nowrap">
                                {l.qty_ditagih}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                                {formatRupiah(l.harga_satuan)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap">
                                {formatRupiah(l.subtotal)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="flex justify-end pt-2">
                      <div className="w-full sm:w-72 space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Subtotal</span>
                          <span className="font-mono">{formatRupiah(detailData.subtotal)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Diskon</span>
                          <span className="font-mono text-rose-600">- {formatRupiah(detailData.diskon_nominal)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">PPN</span>
                          <span className="font-mono">{formatRupiah(detailData.ppn_nominal)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Ongkos Kirim</span>
                          <span className="font-mono">{formatRupiah(detailData.ongkos_kirim)}</span>
                        </div>
                        <div className="flex justify-between pt-1 border-t border-slate-200 font-extrabold text-sm">
                          <span>Total PO</span>
                          <span className="font-mono text-[#3B1F3D]">{formatRupiah(detailData.total_po)}</span>
                        </div>
                      </div>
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
                  {canAction && ['DRAFT', 'DIPESAN'].includes(detailData.status) && (
                    <button
                      type="button"
                      onClick={() => confirmPoAction(detailData, 'cancel')}
                      className="px-3.5 py-2 rounded-xl border border-rose-500/60 text-rose-300 hover:bg-rose-950/60 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Batalkan PO
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canCreate && detailData.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => openEdit(detailData)}
                      className="px-4 py-2 rounded-xl border border-slate-600 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                    >
                      Edit Draft
                    </button>
                  )}
                  {canAction && detailData.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => executePoAction(detailData, 'order')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" /> Terbitkan PO
                    </button>
                  )}
                  {canAction &&
                    ['DIPESAN', 'DITERIMA_SEBAGIAN', 'DITERIMA'].includes(detailData.status) && (
                      <button
                        type="button"
                        onClick={() => confirmPoAction(detailData, 'close')}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" /> Tutup PO
                      </button>
                    )}
                  {['DIPESAN', 'DITERIMA_SEBAGIAN'].includes(detailData.status) && (
                    <Link
                      href="/pembelian/penerimaan"
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Terima Barang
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
