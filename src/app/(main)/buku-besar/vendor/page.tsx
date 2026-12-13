'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';

interface VendorItem {
  id: number;
  kode_vendor: string;
  nama_vendor: string;
  kategori: string | null;
  no_hp: string | null;
  email: string | null;
  alamat: string | null;
  nama_bank: string | null;
  no_rekening: string | null;
  atas_nama_rekening: string | null;
  npwp: string | null;
  is_active: boolean;
}

const EMPTY_FORM = {
  id: 0,
  kode_vendor: '',
  nama_vendor: '',
  kategori: '',
  no_hp: '',
  email: '',
  alamat: '',
  nama_bank: '',
  no_rekening: '',
  atas_nama_rekening: '',
  npwp: '',
};

export default function MasterVendorPage() {
  const [vendors, setVendors] = useState<VendorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [canManage, setCanManage] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitState, setSubmitState] = useState<{ status: 'idle' | 'loading' | 'success' | 'error'; message: string }>({
    status: 'idle',
    message: '',
  });
  const [confirmState, setConfirmState] = useState<{ isOpen: boolean; title: string; message: string; onConfirm: () => void }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((auth) => {
        if (auth?.is_super_admin || auth?.permissions?.includes('buku_besar_manage')) {
          setCanManage(true);
        }
      })
      .catch(() => {});
  }, []);

  const loadVendors = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      const res = await fetch(`/api/buku-besar/vendor?${qs.toString()}`);
      const json = await res.json();
      if (json.success) setVendors(json.data || []);
    } catch (e) {
      console.error('[MasterVendor] load error:', e);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadVendors();
  }, [loadVendors]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (v: VendorItem) => {
    setForm({
      id: v.id,
      kode_vendor: v.kode_vendor || '',
      nama_vendor: v.nama_vendor || '',
      kategori: v.kategori || '',
      no_hp: v.no_hp || '',
      email: v.email || '',
      alamat: v.alamat || '',
      nama_bank: v.nama_bank || '',
      no_rekening: v.no_rekening || '',
      atas_nama_rekening: v.atas_nama_rekening || '',
      npwp: v.npwp || '',
    });
    setModalOpen(true);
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
    } catch (err: any) {
      setSubmitState({ status: 'error', message: err?.message || 'Gagal menyimpan vendor' });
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
        } catch (err: any) {
          setSubmitState({ status: 'error', message: err?.message || 'Gagal menonaktifkan vendor' });
        }
      },
    });
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-5">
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

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Building2 className="w-6 h-6 text-[#3B1F3D]" />
            <span>Master Vendor / Rekanan</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Daftar pemasok &amp; rekanan gereja untuk pencatatan Jurnal Umum dan transaksi Kas &amp; Bank.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-[#3B1F3D] hover:bg-[#2d162f] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Tambah Vendor
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode, nama vendor, kategori, HP..."
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-[#3B1F3D]"
          />
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Kode &amp; Nama Vendor</th>
                <th className="py-3 px-3">Kategori</th>
                <th className="py-3 px-3">Kontak</th>
                <th className="py-3 px-3">Rekening Bank</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Memuat master vendor...
                  </td>
                </tr>
              ) : vendors.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Belum ada data vendor. Klik Tambah Vendor untuk memulai.
                  </td>
                </tr>
              ) : (
                vendors.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{v.nama_vendor}</div>
                      <div className="text-[11px] font-mono text-slate-400">{v.kode_vendor}</div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 font-medium">{v.kategori || '-'}</td>
                    <td className="py-3 px-3 text-slate-600">
                      <div>{v.no_hp || '-'}</div>
                      {v.email && <div className="text-[11px] text-slate-400">{v.email}</div>}
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      {v.no_rekening ? (
                        <div>
                          <div className="font-semibold">
                            {v.nama_bank || 'Bank'} · {v.no_rekening}
                          </div>
                          {v.atas_nama_rekening && (
                            <div className="text-[11px] text-slate-400">a.n. {v.atas_nama_rekening}</div>
                          )}
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {canManage && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(v)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="Edit Vendor"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeactivate(v)}
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Nonaktifkan Vendor"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">
                {form.id ? 'Edit Data Vendor' : 'Tambah Vendor Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3 max-h-[80vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Kode Vendor</label>
                  <input
                    type="text"
                    value={form.kode_vendor}
                    onChange={(e) => setForm({ ...form, kode_vendor: e.target.value })}
                    placeholder="Otomatis jika kosong"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold text-slate-600 block mb-1">Nama Vendor / Rekanan *</label>
                  <input
                    type="text"
                    required
                    value={form.nama_vendor}
                    onChange={(e) => setForm({ ...form, nama_vendor: e.target.value })}
                    placeholder="Contoh: CV Mitra Berkat"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Kategori</label>
                  <input
                    type="text"
                    value={form.kategori}
                    onChange={(e) => setForm({ ...form, kategori: e.target.value })}
                    placeholder="Konsumsi / Sound / Kontraktor"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">No. HP / WhatsApp</label>
                  <input
                    type="text"
                    value={form.no_hp}
                    onChange={(e) => setForm({ ...form, no_hp: e.target.value })}
                    placeholder="08..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Nama Bank</label>
                  <input
                    type="text"
                    value={form.nama_bank}
                    onChange={(e) => setForm({ ...form, nama_bank: e.target.value })}
                    placeholder="BCA / Mandiri"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">No. Rekening</label>
                  <input
                    type="text"
                    value={form.no_rekening}
                    onChange={(e) => setForm({ ...form, no_rekening: e.target.value })}
                    placeholder="No rekening"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Atas Nama</label>
                  <input
                    type="text"
                    value={form.atas_nama_rekening}
                    onChange={(e) => setForm({ ...form, atas_nama_rekening: e.target.value })}
                    placeholder="Nama pemilik rek."
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Alamat</label>
                <textarea
                  rows={2}
                  value={form.alamat}
                  onChange={(e) => setForm({ ...form, alamat: e.target.value })}
                  placeholder="Alamat vendor"
                  className="w-full p-2.5 rounded-lg border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 font-bold hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#3B1F3D] hover:bg-[#2d162f] text-white font-bold cursor-pointer"
                >
                  Simpan Vendor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
