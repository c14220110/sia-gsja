'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, CheckCircle2, Clock, Edit3, Eye, Plus, Search, Trash2 } from 'lucide-react';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';
import { VendorFormModal } from '@/components/buku-besar/VendorFormModal';
import { VendorDetailModal } from '@/components/buku-besar/VendorDetailModal';
import {
  CoaOption,
  EMPTY_VENDOR_FORM,
  VendorDetailData,
  VendorFormState,
  VendorItem,
  getInitials,
} from '@/components/buku-besar/vendorTypes';

const CATEGORY_FILTER_PILLS = [
  { label: 'Semua', value: 'SEMUA' },
  { label: 'Elektronik', value: 'Elektronik' },
  { label: 'ATK', value: 'ATK' },
  { label: 'Jasa', value: 'Jasa' },
  { label: 'Konstruksi', value: 'Konstruksi' },
  { label: 'Konsumsi', value: 'Konsumsi' },
];

function vendorToForm(v: VendorItem): VendorFormState {
  return {
    id: v.id,
    kode_vendor: v.kode_vendor || '',
    nama_vendor: v.nama_vendor || '',
    kategori: v.kategori || 'Elektronik & Maintenance',
    nama_kontak: v.nama_kontak || '',
    no_hp: v.no_hp || '',
    email: v.email || '',
    alamat: v.alamat || '',
    kota: v.kota || '',
    npwp: v.npwp || '',
    syarat_pembayaran: v.syarat_pembayaran || 'Net 30',
    nama_bank: v.nama_bank || 'BCA',
    no_rekening: v.no_rekening || '',
    atas_nama_rekening: v.atas_nama_rekening || '',
    nama_npwp: v.nama_npwp || '',
    alamat_faktur_pajak: v.alamat_faktur_pajak || '',
    tipe_ppn: v.tipe_ppn || 'Non-PKP / Tanpa PPN',
    default_pph: v.default_pph || 'Tanpa PPh',
    batas_hutang: String(Number(v.batas_hutang || 0)),
    mata_uang: v.mata_uang || 'IDR — Rupiah Indonesia',
    tipe_vendor: v.tipe_vendor || 'Supplier (Pemasok Barang)',
    akun_hutang_id: v.akun_hutang_id ? String(v.akun_hutang_id) : '',
    pic_list: Array.isArray(v.pic_list) ? v.pic_list : [],
    catatan: v.catatan || '',
    status: v.status || (v.is_active ? 'AKTIF' : 'NON-AKTIF'),
  };
}

export default function MasterVendorPage() {
  const [vendors, setVendors] = useState<VendorItem[]>([]);
  const [coaOptions, setCoaOptions] = useState<CoaOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState('SEMUA');
  const [statusFilter, setStatusFilter] = useState('SEMUA');
  const [canManage, setCanManage] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<VendorFormState>(EMPTY_VENDOR_FORM);
  const [initialForm, setInitialForm] = useState<VendorFormState>(EMPTY_VENDOR_FORM);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<VendorDetailData | null>(null);

  const [submitState, setSubmitState] = useState<{
    status: 'idle' | 'loading' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((auth) => {
        if (!active) return;
        if (auth?.is_super_admin || auth?.permissions?.includes('buku_besar_manage')) {
          setCanManage(true);
        }
      })
      .catch(() => {});

    fetch('/api/buku-besar/coa')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json?.success && Array.isArray(json.data)) {
          setCoaOptions(json.data.filter((c: CoaOption) => c.is_active !== false));
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const loadVendors = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('include_inactive', 'true');
      if (search.trim()) qs.set('search', search.trim());
      if (kategoriFilter !== 'SEMUA') qs.set('kategori', kategoriFilter);
      if (statusFilter !== 'SEMUA') qs.set('status', statusFilter);
      const res = await fetch(`/api/buku-besar/vendor?${qs.toString()}`);
      const json = await res.json();
      if (json.success) setVendors(json.data || []);
    } catch (e) {
      console.error('[MasterVendor] load error:', e);
    } finally {
      setLoading(false);
    }
  }, [search, kategoriFilter, statusFilter]);

  useEffect(() => {
    loadVendors();
  }, [loadVendors]);

  const stats = useMemo(() => {
    const total = vendors.length;
    const aktif = vendors.filter((v) => (v.status || (v.is_active ? 'AKTIF' : 'NON-AKTIF')) === 'AKTIF').length;
    const menunggu = vendors.filter((v) => v.status === 'MENUNGGU').length;
    const pct = total > 0 ? Math.round((aktif / total) * 100) : 0;
    return { total, aktif, menunggu, pct };
  }, [vendors]);

  const openCreate = () => {
    const defaultHutang = coaOptions.find((c) => c.kode_akun.startsWith('21'));
    const nextForm: VendorFormState = {
      ...EMPTY_VENDOR_FORM,
      akun_hutang_id: defaultHutang ? String(defaultHutang.id) : '',
    };
    setForm(nextForm);
    setInitialForm(nextForm);
    setModalOpen(true);
  };

  const openEdit = (v: VendorItem) => {
    const mapped = vendorToForm(v);
    setForm(mapped);
    setInitialForm(mapped);
    setDetailOpen(false);
    setModalOpen(true);
  };

  const openDetail = async (v: VendorItem) => {
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/buku-besar/vendor?id=${v.id}`);
      const json = await res.json();
      if (json.success) {
        setDetailData(json.data);
      } else {
        setDetailData({ ...v, histori_transaksi: [] });
      }
    } catch {
      setDetailData({ ...v, histori_transaksi: [] });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nama_vendor.trim()) return;
    setSubmitState({ status: 'loading', message: 'Menyimpan data vendor...' });
    try {
      const method = form.id ? 'PUT' : 'POST';
      const res = await fetch('/api/buku-besar/vendor', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message);
      setSubmitState({ status: 'success', message: json.message });
      setModalOpen(false);
      loadVendors();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan vendor';
      setSubmitState({ status: 'error', message: msg });
    }
  };

  const handleDeactivate = (v: VendorItem) => {
    setConfirmState({
      isOpen: true,
      title: 'Nonaktifkan Vendor?',
      message: `Vendor "${v.nama_vendor}" akan dinonaktifkan dari pilihan baru (jurnal lama tetap aman).`,
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Menonaktifkan vendor...' });
        try {
          const res = await fetch(`/api/buku-besar/vendor?id=${v.id}`, { method: 'DELETE' });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.message);
          setSubmitState({ status: 'success', message: json.message });
          loadVendors();
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Gagal menonaktifkan vendor';
          setSubmitState({ status: 'error', message: msg });
        }
      },
    });
  };

  const statusPillClass = (v: VendorItem) => {
    const s = (v.status || (v.is_active ? 'AKTIF' : 'NON-AKTIF')).toUpperCase();
    if (s === 'NON-AKTIF') return 'bg-rose-100 text-rose-700';
    if (s === 'MENUNGGU') return 'bg-amber-100 text-amber-700';
    return 'bg-emerald-100 text-emerald-700';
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
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((p) => ({ ...p, isOpen: false }))}
      />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Building2 className="w-6 h-6 text-[#3B1F3D]" />
            <span>Daftar Vendor &amp; Supplier</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Kelola data master vendor dan supplier yang terdaftar dalam sistem
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Tambah Vendor Baru
          </button>
        )}
      </div>

      {/* 3 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
              Total Vendor Terdaftar
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.total}</div>
            <div className="text-[11px] text-slate-400">Vendor &amp; Supplier</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#3B1F3D] flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">
              Vendor Aktif
            </div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">{stats.aktif}</div>
            <div className="text-[11px] text-emerald-600">{stats.pct}% dari total vendor</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wide">
              Menunggu Verifikasi
            </div>
            <div className="text-2xl font-extrabold text-amber-700 mt-1">{stats.menunggu}</div>
            <div className="text-[11px] text-amber-600">Perlu tinjauan admin</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter & Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-400 mr-1">Filter:</span>
            {CATEGORY_FILTER_PILLS.map((pill) => {
              const active = kategoriFilter === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() => setKategoriFilter(pill.value)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#3B1F3D] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {/* Search & Status Select */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
            >
              <option value="SEMUA">Semua Status</option>
              <option value="AKTIF">AKTIF</option>
              <option value="MENUNGGU">MENUNGGU</option>
              <option value="NON-AKTIF">NON-AKTIF</option>
            </select>
            <div className="relative min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari Nama Vendor, ID, atau Kontak..."
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-[#3B1F3D]"
              />
            </div>
          </div>
        </div>

        <div className="text-[11px] text-slate-500">
          Menampilkan <span className="font-bold text-slate-800">{vendors.length}</span> vendor
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-3">ID Vendor</th>
                <th className="py-3 px-3">Nama Vendor &amp; Supplier</th>
                <th className="py-3 px-3">Kategori</th>
                <th className="py-3 px-3">Kontak Person</th>
                <th className="py-3 px-3">Kota / Alamat</th>
                <th className="py-3 px-3">Syarat &amp; Bank</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Memuat master vendor...
                  </td>
                </tr>
              ) : vendors.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Belum ada data vendor yang cocok. Klik Tambah Vendor Baru untuk memulai.
                  </td>
                </tr>
              ) : (
                vendors.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3 font-mono font-bold text-slate-700 whitespace-nowrap">
                      {v.kode_vendor}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-[#3B1F3D]/10 text-[#3B1F3D] font-extrabold text-[11px] flex items-center justify-center shrink-0">
                          {getInitials(v.nama_vendor)}
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => openDetail(v)}
                            className="font-bold text-slate-900 hover:text-[#3B1F3D] text-left cursor-pointer"
                          >
                            {v.nama_vendor}
                          </button>
                          {v.email && <div className="text-[11px] text-slate-400">{v.email}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 font-medium">{v.kategori || '-'}</td>
                    <td className="py-3 px-3 text-slate-600">
                      <div className="font-semibold text-slate-800">{v.nama_kontak || '-'}</div>
                      <div className="text-[11px] text-slate-500">{v.no_hp || '-'}</div>
                    </td>
                    <td className="py-3 px-3 text-slate-600 max-w-[180px]">
                      <div className="font-semibold text-slate-800">{v.kota || '-'}</div>
                      {v.alamat && <div className="text-[11px] text-slate-400 truncate">{v.alamat}</div>}
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      <div className="font-semibold text-slate-800">{v.syarat_pembayaran || '-'}</div>
                      {v.no_rekening && (
                        <div className="text-[11px] text-slate-400">
                          {v.nama_bank || 'Bank'} · {v.no_rekening}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${statusPillClass(v)}`}
                      >
                        {v.status || (v.is_active ? 'AKTIF' : 'NON-AKTIF')}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openDetail(v)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                          title="Lihat Detail Vendor"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(v)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                              title="Edit Vendor"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {v.is_active && (
                              <button
                                type="button"
                                onClick={() => handleDeactivate(v)}
                                className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Nonaktifkan Vendor"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <VendorFormModal
        isOpen={modalOpen}
        form={form}
        initialForm={initialForm}
        coaOptions={coaOptions}
        onChange={setForm}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSave}
      />

      <VendorDetailModal
        isOpen={detailOpen}
        loading={detailLoading}
        detail={detailData}
        canManage={canManage}
        onClose={() => setDetailOpen(false)}
        onEdit={(v) => openEdit(v)}
      />
    </div>
  );
}
