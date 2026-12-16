'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpDown, Search, Building2, MapPin } from 'lucide-react';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';
import { useActiveSatelit } from '@/lib/activeSatelit';

type Jurnal = {
  id: number;
  nomor_referensi: string;
  tanggal_transaksi: string;
  deskripsi: string;
  total_debit: string;
  total_kredit: string;
  status: 'Draft' | 'Posted';
  satelit_id?: number | null;
  nama_satelit?: string | null;
  vendor_id?: number | null;
  nama_vendor?: string | null;
  created_at: string;
};

export default function JurnalUmumPage() {
  const router = useRouter();
  const { activeSatelitId } = useActiveSatelit();
  const [jurnalList, setJurnalList] = useState<Jurnal[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewDetailJurnal, setViewDetailJurnal] = useState<any>(null);

  // Filters & Sorting (default: No. Referensi DESC)
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'ref' | 'date' | 'nominal'>('ref');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  // Pilihan buat tampilan detail
  const [satelitOptions, setSatelitOptions] = useState<any[]>([]);
  const [komisiOptions, setKomisiOptions] = useState<any[]>([]);
  const [kegiatanOptions, setKegiatanOptions] = useState<any[]>([]);

  const [submitState, setSubmitState] = useState<{ status: 'idle' | 'loading' | 'success' | 'error'; message: string }>({
    status: 'idle',
    message: '',
  });
  const [canManage, setCanManage] = useState(false);

  // Custom Modals
  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    isAlertOnly: boolean;
    onConfirm: () => void;
  }>({ isOpen: false, title: '', message: '', isAlertOnly: false, onConfirm: () => {} });

  const fetchJurnalList = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      if (activeSatelitId) qs.set('satelit_id', activeSatelitId);
      qs.set('sort_by', sortBy);
      qs.set('sort_dir', sortDir);

      const res = await fetch(`/api/buku-besar/jurnal?${qs.toString()}`);
      const json = await res.json();
      if (json.success) setJurnalList(json.data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, activeSatelitId, sortBy, sortDir]);

  useEffect(() => {
    fetchJurnalList();
  }, [fetchJurnalList]);

  useEffect(() => {
    fetchOptions();
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((auth) => {
        if (auth?.is_super_admin || auth?.permissions?.includes('buku_besar_manage')) setCanManage(true);
      });
  }, []);

  const fetchOptions = async () => {
    try {
      Promise.all([
        fetch('/api/options?type=satelit').then((r) => r.json()).catch(() => ({})),
        fetch('/api/options?type=komisi').then((r) => r.json()).catch(() => ({})),
        fetch('/api/kegiatan?tanggal=All&limit=1000').then((r) => r.json()).catch(() => ({})),
      ]).then(([sat, kom, keg]) => {
        if (sat.success) setSatelitOptions(sat.data || []);
        if (kom.success) setKomisiOptions(kom.data || []);
        if (keg.success) {
          const allowedStatuses = ['Akan Datang', 'Ongoing', 'Menunggu LPJ', 'Draft'];
          const filteredKegiatan = (keg.data || []).filter(
            (k: any) =>
              !['Selesai', 'Dibatalkan'].includes(k.status_kegiatan) &&
              allowedStatuses.some((s) => k.status_kegiatan?.includes(s) || s.includes(k.status_kegiatan))
          );
          setKegiatanOptions(filteredKegiatan);
        }
      });
    } catch (e) {
      console.error(e);
    }
  };

  const toggleSort = (col: 'ref' | 'date' | 'nominal') => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const handleCreateNew = () => {
    router.push('/buku-besar/jurnal/new');
  };

  const loadJurnalDetail = async (id: number) => {
    try {
      const res = await fetch(`/api/buku-besar/jurnal?id=${id}`);
      const json = await res.json();
      if (json.success) return json.data;
      return null;
    } catch (e) {
      console.error(e);
      return null;
    }
  };

  const handleView = async (id: number) => {
    const data = await loadJurnalDetail(id);
    if (data) setViewDetailJurnal(data);
  };

  const handleEdit = (id: number) => {
    router.push(`/buku-besar/jurnal/edit/${id}`);
  };

  const handleDelete = (id: number) => {
    setAlertModal({
      isOpen: true,
      title: 'Hapus Jurnal Draft',
      message: 'Apakah Anda yakin ingin menghapus jurnal DRAFT ini? Tindakan ini tidak bisa dibatalkan.',
      isAlertOnly: false,
      onConfirm: async () => {
        setAlertModal(prev => ({ ...prev, isOpen: false }));
        try {
          const res = await fetch(`/api/buku-besar/jurnal?id=${id}`, { method: 'DELETE' });
          const json = await res.json();
          if (json.success) {
            fetchJurnalList();
          } else {
            setSubmitState({ status: 'error', message: json.message });
          }
        } catch (e) {
          console.error(e);
        }
      }
    });
  };

  const handleReverse = (id: number) => {
    setAlertModal({
      isOpen: true,
      title: 'Buat Jurnal Pembalik',
      message: 'Jurnal Pembalik (Reversal) akan dibuat. Anda akan diarahkan ke form jurnal baru dengan posisi Debit/Kredit ditukar. Lanjutkan?',
      isAlertOnly: false,
      onConfirm: async () => {
        setAlertModal(prev => ({ ...prev, isOpen: false }));
        router.push(`/buku-besar/jurnal/new?reverse=${id}`);
      }
    });
  };

  const formatRupiah = (angka: string | number) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(Number(angka));
  };

  return (
    <div className="w-full flex flex-col gap-6 relative">
      <AlertModal 
        isOpen={alertModal.isOpen}
        title={alertModal.title}
        message={alertModal.message}
        confirmText={alertModal.isAlertOnly ? 'Tutup' : 'Ya, Lanjutkan'}
        cancelText={alertModal.isAlertOnly ? '' : 'Batal'}
        onConfirm={alertModal.onConfirm}
        onCancel={() => setAlertModal(prev => ({ ...prev, isOpen: false }))}
      />
      
      {/* Header Section */}
      <div className="w-full flex justify-between items-start">
        <div className="flex flex-col gap-1">
          <h1 className="text-slate-900 text-3xl font-black font-sans leading-9 mb-1">Jurnal Umum (General Ledger)</h1>
          <div className="text-slate-500 text-base font-medium font-sans leading-6">Catat dan pantau transaksi keuangan lintas satelit dan kegiatan</div>
        </div>
        <div className="flex items-center gap-3">
          {canManage && (
            <button onClick={handleCreateNew} className="px-5 py-2.5 bg-slate-700 rounded-lg flex justify-start items-center gap-2 hover:bg-slate-800 transition-colors shadow-sm focus:ring-2 focus:ring-slate-500 focus:outline-none">
              <span className="material-icons-round text-white text-[20px]">add</span>
              <span className="text-white text-sm font-bold font-sans leading-5">Jurnal Baru</span>
            </button>
          )}
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari No. Referensi, deskripsi, atau vendor..."
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter Status Jurnal"
            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white outline-none"
          >
            <option value="">Semua Status</option>
            <option value="Draft">Draft</option>
            <option value="Posted">Posted</option>
          </select>
          <div className="text-[11px] font-semibold text-slate-400 px-2">
            Urut: {sortBy === 'ref' ? 'No. Referensi' : sortBy === 'date' ? 'Tanggal' : 'Nominal'} ({sortDir.toUpperCase()})
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="p-4 font-bold text-slate-500 text-xs font-sans uppercase tracking-wider">
                  <button type="button" onClick={() => toggleSort('date')} className="inline-flex items-center gap-1 hover:text-slate-800 cursor-pointer">
                    <span>Tanggal</span> <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="p-4 font-bold text-slate-500 text-xs font-sans uppercase tracking-wider">
                  <button type="button" onClick={() => toggleSort('ref')} className="inline-flex items-center gap-1 hover:text-slate-800 cursor-pointer">
                    <span>No. Referensi</span> <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="p-4 font-bold text-slate-500 text-xs font-sans uppercase tracking-wider">Satelit &amp; Vendor</th>
                <th className="p-4 font-bold text-slate-500 text-xs font-sans uppercase tracking-wider">Deskripsi Transaksi</th>
                <th className="p-4 font-bold text-slate-500 text-xs font-sans uppercase tracking-wider text-right">
                  <button type="button" onClick={() => toggleSort('nominal')} className="inline-flex items-center gap-1 hover:text-slate-800 cursor-pointer ml-auto">
                    <span>Nominal (D/K)</span> <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="p-4 font-bold text-slate-500 text-xs font-sans uppercase tracking-wider text-center">Status</th>
                <th className="p-4 font-bold text-slate-500 text-xs font-sans uppercase tracking-wider text-center w-40">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400 text-xs">Memuat data jurnal...</td>
                </tr>
              ) : jurnalList.length > 0 ? (
                jurnalList.map(j => (
                  <tr key={j.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                    <td className="p-4 text-sm font-medium text-slate-700 whitespace-nowrap">{new Date(j.tanggal_transaksi).toLocaleDateString('id-ID')}</td>
                    <td className="p-4 text-sm font-sans text-indigo-600 font-semibold whitespace-nowrap">{j.nomor_referensi}</td>
                    <td className="p-4 text-xs">
                      <div className="flex flex-col gap-1 items-start">
                        {j.nama_satelit && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[10px]">
                            <MapPin className="w-2.5 h-2.5 text-emerald-600" /> {j.nama_satelit}
                          </span>
                        )}
                        {j.nama_vendor && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold text-[10px]">
                            <Building2 className="w-2.5 h-2.5" /> {j.nama_vendor}
                          </span>
                        )}
                        {!j.nama_satelit && !j.nama_vendor && <span className="text-slate-400">-</span>}
                      </div>
                    </td>
                    <td className="p-4 text-sm text-slate-600 max-w-md truncate" title={j.deskripsi}>{j.deskripsi}</td>
                    <td className="p-4 text-sm font-sans font-medium text-slate-800 text-right whitespace-nowrap">{formatRupiah(j.total_debit)}</td>
                    <td className="p-4 text-center">
                      <span className={`px-3 py-1 rounded-full text-xs font-bold font-sans uppercase ${j.status === 'Posted' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'}`}>
                        {j.status}
                      </span>
                    </td>
                    <td className="p-4 text-center">
                      <div className="flex justify-center gap-1">
                        <button onClick={() => handleView(j.id)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors" title="Lihat Detail Jurnal">
                          <span className="material-icons-round text-[20px]">visibility</span>
                        </button>
                        
                        {canManage && (
                          j.status === 'Draft' ? (
                            <>
                              <button onClick={() => handleEdit(j.id)} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors" title="Edit Jurnal (Draft)">
                                <span className="material-icons-round text-[20px]">edit</span>
                              </button>
                              <button onClick={() => handleDelete(j.id)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Hapus Jurnal (Draft)">
                                <span className="material-icons-round text-[20px]">delete_outline</span>
                              </button>
                            </>
                          ) : (
                            <button onClick={() => handleReverse(j.id)} className="p-1.5 text-slate-400 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors" title="Jurnal Pembalik (Reverse Posted)">
                              <span className="material-icons-round text-[20px]">sync_alt</span>
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-500">Belum ada transaksi jurnal yang cocok.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Detail Jurnal */}
      {viewDetailJurnal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <div>
                <h2 className="text-xl font-bold text-slate-800 flex items-center gap-3">
                  Detail Jurnal {viewDetailJurnal.nomor_referensi}
                  <span className={`px-3 py-1 rounded-full text-xs font-bold font-sans uppercase ${viewDetailJurnal.status === 'Posted' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'}`}>
                    {viewDetailJurnal.status}
                  </span>
                </h2>
                <p className="text-slate-500 text-sm mt-1">{new Date(viewDetailJurnal.tanggal_transaksi).toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
              </div>
              <button onClick={() => setViewDetailJurnal(null)} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-400">
                <span className="material-icons-round text-[20px]">close</span>
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto bg-slate-50 flex-1">
              <div className="mb-6">
                <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2">Deskripsi Umum</h3>
                <div className="p-4 bg-white border border-slate-200 rounded-xl text-slate-800">
                  {viewDetailJurnal.deskripsi}
                </div>
              </div>

              <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3">Rincian Transaksi ({viewDetailJurnal.details?.length || 0} baris)</h3>
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                <div className="w-full overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200">
                        <th className="p-3 font-semibold text-slate-700 text-xs w-8 text-center">#</th>
                        <th className="p-3 font-semibold text-slate-700 text-xs">Akun (COA)</th>
                        <th className="p-3 font-semibold text-slate-700 text-xs">Satelit/Dimensi</th>
                        <th className="p-3 font-semibold text-slate-700 text-xs">Keterangan</th>
                        <th className="p-3 font-semibold text-blue-700 text-xs text-right">Debit (Rp)</th>
                        <th className="p-3 font-semibold text-orange-700 text-xs text-right">Kredit (Rp)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewDetailJurnal.details?.map((d: any, idx: number) => {
                        const satelit = satelitOptions.find(s => s.id === d.satelit_id)?.nama_satelit;
                        const komisi = komisiOptions.find(k => k.id === d.komisi_id)?.nama_komisi;
                        const kegiatan = kegiatanOptions.find(kg => kg.id === d.kegiatan_id)?.nama_kegiatan;
                        const tags = [satelit, komisi, kegiatan].filter(Boolean);

                        return (
                          <tr key={idx} className="border-b border-slate-100 hover:bg-slate-50">
                            <td className="p-3 text-center text-slate-400 text-xs font-medium">{idx + 1}</td>
                            <td className="p-3">
                              <p className="text-sm font-medium text-slate-800">{d.nama_akun}</p>
                              <p className="text-xs font-sans text-slate-500">{d.kode_akun}</p>
                            </td>
                            <td className="p-3">
                              {tags.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {tags.map((t, i) => <span key={i} className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-[10px] border border-slate-200">{t}</span>)}
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">-</span>
                              )}
                            </td>
                            <td className="p-3 text-sm text-slate-600">{d.keterangan_baris || '-'}</td>
                            <td className="p-3 text-sm font-sans text-right text-blue-700">{d.posisi === 'Debit' ? formatRupiah(d.nominal) : '-'}</td>
                            <td className="p-3 text-sm font-sans text-right text-orange-700">{d.posisi === 'Kredit' ? formatRupiah(d.nominal) : '-'}</td>
                          </tr>
                        );
                      })}
                      {/* Total Row */}
                      <tr className="bg-slate-50 border-t-2 border-slate-200">
                        <td colSpan={4} className="p-4 text-right font-bold text-slate-700 text-sm uppercase">Total Balance</td>
                        <td className="p-4 text-sm font-bold font-sans text-right text-blue-800">{formatRupiah(viewDetailJurnal.total_debit)}</td>
                        <td className="p-4 text-sm font-bold font-sans text-right text-orange-800">{formatRupiah(viewDetailJurnal.total_kredit)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
