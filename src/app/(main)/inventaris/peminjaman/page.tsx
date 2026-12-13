'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useLoader } from '@/components/ui/GlobalLoader';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import {
  AssetPicker,
  canApproveInventarisClient,
  formatTanggalId,
  PickedAsset,
  WorkflowDecisionModal,
  WorkflowPagination,
  WorkflowStatusBadge,
} from '@/components/inventaris/InventarisWorkflowShared';

export default function PeminjamanAsetPage() {
  const { showLoader, hideLoader } = useLoader();
  const [userData, setUserData] = useState<any>(null);
  const [satelitOptions, setSatelitOptions] = useState<any[]>([]);

  const [activeTab, setActiveTab] = useState<'daftar' | 'pengembalian' | 'persetujuan'>('daftar');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterSatelit, setFilterSatelit] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [rows, setRows] = useState<any[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [activeLoanCount, setActiveLoanCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const limit = 12;

  const [submitState, setSubmitState] = useState<{ status: 'idle' | 'loading' | 'success' | 'error'; message: string }>({
    status: 'idle',
    message: '',
  });

  // Create modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedAssets, setSelectedAssets] = useState<PickedAsset[]>([]);
  const [jemaatSearch, setJemaatSearch] = useState('');
  const [jemaatOptions, setJemaatOptions] = useState<any[]>([]);
  const [formData, setFormData] = useState({
    peminjam_tipe: 'Jemaat' as 'Jemaat' | 'Satelit' | 'Lain-lain',
    peminjam_jemaat_id: '',
    peminjam_satelit_id: '',
    peminjam_nama_lain: '',
    no_telp: '',
    tanggal_pinjam: new Date().toISOString().split('T')[0],
    tanggal_rencana_kembali: '',
    catatan: '',
  });

  // Approve / Reject modal
  const [decisionTarget, setDecisionTarget] = useState<{ row: any; mode: 'approve' | 'reject' } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');

  // Return modal
  const [returnTarget, setReturnTarget] = useState<any | null>(null);
  const [returnForm, setReturnForm] = useState({ kondisi_kembali: 'Baik', catatan_kembali: '' });

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [resSat, resUser] = await Promise.all([
          fetch('/api/options?type=satelit'),
          fetch('/api/auth/me'),
        ]);
        const satJson = await resSat.json();
        const userJson = resUser.ok ? await resUser.json() : null;
        if (!active) return;
        if (satJson.success) setSatelitOptions(satJson.data || []);
        if (userJson) {
          setUserData(userJson);
          if (!userJson.is_super_admin && userJson.role_name?.toUpperCase().includes('SATELIT')) {
            setFilterSatelit(userJson.satelit_id?.toString() || '');
          }
        }
      } catch (err) {
        console.error('[PeminjamanPage] init error:', err);
      }
    };
    init();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!showCreateModal || formData.peminjam_tipe !== 'Jemaat') return;
    let active = true;
    const t = setTimeout(async () => {
      try {
        const qp = new URLSearchParams({ limit: '25', offset: '0' });
        if (jemaatSearch.trim()) qp.set('search', jemaatSearch.trim());
        const res = await fetch(`/api/members?${qp.toString()}`);
        const json = await res.json();
        if (active && json.success) setJemaatOptions(json.data || []);
      } catch (err) {
        console.error('[PeminjamanPage] members search error:', err);
      }
    }, 300);
    return () => { active = false; clearTimeout(t); };
  }, [showCreateModal, formData.peminjam_tipe, jemaatSearch]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, filterSatelit, filterStatus, activeTab]);

  useEffect(() => {
    let active = true;
    const fetchList = async () => {
      showLoader();
      try {
        const qp = new URLSearchParams({
          limit: String(limit),
          offset: String((currentPage - 1) * limit),
        });
        if (debouncedSearch) qp.set('search', debouncedSearch);
        if (filterSatelit) qp.set('satelit_id', filterSatelit);
        if (activeTab === 'persetujuan') qp.set('status', 'Menunggu');
        else if (activeTab === 'pengembalian') qp.set('mode', 'pengembalian');
        else if (filterStatus) qp.set('status', filterStatus);

        const res = await fetch(`/api/inventaris/peminjaman?${qp.toString()}`);
        const json = await res.json();
        if (active && json.success) {
          setRows(json.data || []);
          setTotalItems(json.meta?.total || 0);
          setPendingCount(json.meta?.pendingCount || 0);
          setActiveLoanCount(json.meta?.activeLoanCount || 0);
        }
      } catch (err) {
        console.error('[PeminjamanPage] fetch error:', err);
      } finally {
        if (active) hideLoader();
      }
    };
    fetchList();
    return () => { active = false; };
  }, [debouncedSearch, filterSatelit, filterStatus, activeTab, currentPage, reloadKey]);

  const canManage = Boolean(userData?.is_super_admin || userData?.permissions?.includes('inventaris_peminjaman') || userData?.permissions?.includes('inventaris_manage'));
  const canApprove = canManage && canApproveInventarisClient(userData);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAssets.length === 0) {
      setSubmitState({ status: 'error', message: 'Pilih minimal 1 aset tersedia untuk dipinjam' });
      return;
    }
    setSubmitState({ status: 'loading', message: '' });
    try {
      const combinedNote = [
        formData.no_telp.trim() ? `HP: ${formData.no_telp.trim()}` : '',
        formData.catatan.trim(),
      ].filter(Boolean).join(' | ');

      const res = await fetch('/api/inventaris/peminjaman', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          barang_ids: selectedAssets.map((a) => a.id),
          peminjam_tipe: formData.peminjam_tipe,
          peminjam_jemaat_id: formData.peminjam_tipe === 'Jemaat' ? formData.peminjam_jemaat_id : null,
          peminjam_satelit_id: formData.peminjam_tipe === 'Satelit' ? formData.peminjam_satelit_id : null,
          peminjam_nama_lain: formData.peminjam_tipe === 'Lain-lain' ? formData.peminjam_nama_lain : null,
          tanggal_pinjam: formData.tanggal_pinjam,
          tanggal_rencana_kembali: formData.tanggal_rencana_kembali || null,
          catatan: combinedNote || null,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setShowCreateModal(false);
        setSelectedAssets([]);
        setFormData({
          peminjam_tipe: 'Jemaat',
          peminjam_jemaat_id: '',
          peminjam_satelit_id: '',
          peminjam_nama_lain: '',
          no_telp: '',
          tanggal_pinjam: new Date().toISOString().split('T')[0],
          tanggal_rencana_kembali: '',
          catatan: '',
        });
        setSubmitState({ status: 'success', message: json.message || 'Peminjaman berhasil diajukan' });
        setReloadKey((k) => k + 1);
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal mengajukan peminjaman' });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Terjadi kesalahan jaringan' });
    }
  };

  const handleDecision = async () => {
    if (!decisionTarget) return;
    const target = decisionTarget;
    setDecisionTarget(null);
    setSubmitState({ status: 'loading', message: '' });
    try {
      const res = await fetch(`/api/inventaris/peminjaman/${target.row.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: target.mode, catatan_approval: decisionNote }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setDecisionNote('');
        setSubmitState({ status: 'success', message: json.message });
        setReloadKey((k) => k + 1);
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal memproses persetujuan' });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Terjadi kesalahan jaringan' });
    }
  };

  const handleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    const target = returnTarget;
    setReturnTarget(null);
    setSubmitState({ status: 'loading', message: '' });
    try {
      const res = await fetch(`/api/inventaris/peminjaman/${target.id}/kembali`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(returnForm),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setReturnForm({ kondisi_kembali: 'Baik', catatan_kembali: '' });
        setSubmitState({ status: 'success', message: json.message });
        setReloadKey((k) => k + 1);
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal mencatat pengembalian' });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Terjadi kesalahan jaringan' });
    }
  };

  return (
    <div className="w-full flex flex-col gap-6 pb-12">
      <SubmitOverlay status={submitState.status} message={submitState.message} onClose={() => setSubmitState({ status: 'idle', message: '' })} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link href="/inventaris" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-2">
            <span className="material-icons-round text-[16px]">arrow_back</span>
            Kembali ke Inventaris
          </Link>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Peminjaman & Pengembalian Aset</h1>
          <p className="text-sm text-slate-500">Catat peminjaman barang inventaris, persetujuan, dan konfirmasi pengembalian aset.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-purple-700 text-white rounded-xl text-sm font-bold hover:bg-purple-800 transition-colors shrink-0"
          >
            <span className="material-icons-round text-[18px]">assignment_return</span>
            Ajukan Peminjaman
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('daftar')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors ${
            activeTab === 'daftar' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Daftar Peminjaman
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('pengembalian')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors inline-flex items-center gap-2 ${
            activeTab === 'pengembalian' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Pengembalian
          {activeLoanCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-700">{activeLoanCount}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('persetujuan')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors inline-flex items-center gap-2 ${
            activeTab === 'persetujuan' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Persetujuan
          {pendingCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700">{pendingCount}</span>
          )}
        </button>
      </div>

      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <span className="material-icons-round text-slate-400 text-[18px] absolute left-3 top-1/2 -translate-y-1/2">search</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari kode aset, nama aset, atau nama peminjam..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
          />
        </div>
        <select
          value={filterSatelit}
          onChange={(e) => setFilterSatelit(e.target.value)}
          disabled={Boolean(userData && !userData.is_super_admin && userData.role_name?.toUpperCase().includes('SATELIT'))}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 disabled:opacity-60"
        >
          <option value="">Semua Satelit</option>
          {satelitOptions.map((s) => <option key={s.id} value={s.id}>{s.nama_satelit}</option>)}
        </select>
        {activeTab === 'daftar' && (
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
          >
            <option value="">Semua Status</option>
            <option value="Menunggu">Menunggu</option>
            <option value="Dipinjam">Dipinjam</option>
            <option value="Dikembalikan">Dikembalikan</option>
            <option value="Ditolak">Ditolak</option>
          </select>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        {rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">Belum ada data peminjaman aset.</div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                    <th className="py-3 px-4">Peminjam</th>
                    <th className="py-3 px-4">Aset</th>
                    <th className="py-3 px-4">Tgl Pinjam</th>
                    <th className="py-3 px-4">Rencana / Aktual Kembali</th>
                    <th className="py-3 px-4">Catatan</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{r.peminjam_nama}</div>
                        <div className="text-xs text-slate-500">{r.peminjam_tipe}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{r.nama_barang}</div>
                        <div className="text-xs text-slate-500">{r.kode_barang} • {r.nama_satelit_barang || '-'}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{formatTanggalId(r.tanggal_pinjam)}</td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        <div>Target: {formatTanggalId(r.tanggal_rencana_kembali)}</div>
                        {r.tanggal_kembali_aktual && (
                          <div className="text-xs text-emerald-700 font-semibold">Aktual: {formatTanggalId(r.tanggal_kembali_aktual)}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="text-slate-700 truncate">{r.catatan || '-'}</div>
                        <div className="text-xs text-slate-400">Dicatat: {r.dicatat_oleh_nama}</div>
                      </td>
                      <td className="py-3 px-4"><WorkflowStatusBadge status={r.status} /></td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {r.status === 'Menunggu' && canApprove ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => { setDecisionNote(''); setDecisionTarget({ row: r, mode: 'approve' }); }}
                              className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700"
                            >
                              Setujui
                            </button>
                            <button
                              type="button"
                              onClick={() => { setDecisionNote(''); setDecisionTarget({ row: r, mode: 'reject' }); }}
                              className="px-2.5 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold hover:bg-rose-100"
                            >
                              Tolak
                            </button>
                          </div>
                        ) : r.status === 'Dipinjam' && canManage ? (
                          <button
                            type="button"
                            onClick={() => {
                              setReturnForm({ kondisi_kembali: r.kondisi || 'Baik', catatan_kembali: '' });
                              setReturnTarget(r);
                            }}
                            className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700"
                          >
                            Kembalikan
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">{r.disetujui_oleh_nama ? `ACC: ${r.disetujui_oleh_nama}` : '-'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-slate-100">
              {rows.map((r) => (
                <div key={r.id} className="p-4 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900">{r.nama_barang}</div>
                      <div className="text-xs text-slate-500">{r.kode_barang} • Peminjam: {r.peminjam_nama}</div>
                    </div>
                    <WorkflowStatusBadge status={r.status} />
                  </div>
                  <div className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5 space-y-1">
                    <div><span className="font-semibold">Pinjam:</span> {formatTanggalId(r.tanggal_pinjam)} → <span className="font-semibold">Target:</span> {formatTanggalId(r.tanggal_rencana_kembali)}</div>
                    {r.tanggal_kembali_aktual && <div className="text-emerald-700 font-semibold">Dikembalikan: {formatTanggalId(r.tanggal_kembali_aktual)}</div>}
                    {r.catatan && <div><span className="font-semibold">Catatan:</span> {r.catatan}</div>}
                  </div>
                  {r.status === 'Menunggu' && canApprove && (
                    <div className="flex gap-2 pt-1">
                      <button type="button" onClick={() => { setDecisionNote(''); setDecisionTarget({ row: r, mode: 'approve' }); }} className="flex-1 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold">Setujui</button>
                      <button type="button" onClick={() => { setDecisionNote(''); setDecisionTarget({ row: r, mode: 'reject' }); }} className="flex-1 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold">Tolak</button>
                    </div>
                  )}
                  {r.status === 'Dipinjam' && canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setReturnForm({ kondisi_kembali: r.kondisi || 'Baik', catatan_kembali: '' });
                        setReturnTarget(r);
                      }}
                      className="w-full py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold"
                    >
                      Catat Pengembalian
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        <WorkflowPagination currentPage={currentPage} totalItems={totalItems} limit={limit} onPageChange={setCurrentPage} />
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Formulir Peminjaman Aset</h2>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <span className="material-icons-round">close</span>
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Tipe Peminjam <span className="text-rose-500">*</span></label>
                  <select
                    value={formData.peminjam_tipe}
                    onChange={(e) => setFormData((p) => ({ ...p, peminjam_tipe: e.target.value as any }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  >
                    <option value="Jemaat">Jemaat</option>
                    <option value="Satelit">Satelit</option>
                    <option value="Lain-lain">Lain-lain / Pihak Luar</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">No. Telepon Peminjam</label>
                  <input
                    type="text"
                    value={formData.no_telp}
                    onChange={(e) => setFormData((p) => ({ ...p, no_telp: e.target.value }))}
                    placeholder="08xxxxxxxxxx"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>

                {formData.peminjam_tipe === 'Jemaat' && (
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label className="text-xs font-bold text-slate-700">Pilih Jemaat Peminjam <span className="text-rose-500">*</span></label>
                    <input
                      type="text"
                      value={jemaatSearch}
                      onChange={(e) => setJemaatSearch(e.target.value)}
                      placeholder="Ketik nama jemaat untuk menyaring daftar..."
                      className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700"
                    />
                    <select
                      required
                      value={formData.peminjam_jemaat_id}
                      onChange={(e) => setFormData((p) => ({ ...p, peminjam_jemaat_id: e.target.value }))}
                      className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                    >
                      <option value="">Pilih Nama Jemaat</option>
                      {jemaatOptions.map((j) => (
                        <option key={j.id} value={j.id}>{j.nama_lengkap} {j.nama_satelit ? `(${j.nama_satelit})` : ''}</option>
                      ))}
                    </select>
                  </div>
                )}

                {formData.peminjam_tipe === 'Satelit' && (
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label className="text-xs font-bold text-slate-700">Pilih Satelit Peminjam <span className="text-rose-500">*</span></label>
                    <select
                      required
                      value={formData.peminjam_satelit_id}
                      onChange={(e) => setFormData((p) => ({ ...p, peminjam_satelit_id: e.target.value }))}
                      className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                    >
                      <option value="">Pilih Satelit</option>
                      {satelitOptions.map((s) => <option key={s.id} value={s.id}>{s.nama_satelit}</option>)}
                    </select>
                  </div>
                )}

                {formData.peminjam_tipe === 'Lain-lain' && (
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label className="text-xs font-bold text-slate-700">Nama Peminjam / Instansi <span className="text-rose-500">*</span></label>
                    <input
                      type="text"
                      required
                      value={formData.peminjam_nama_lain}
                      onChange={(e) => setFormData((p) => ({ ...p, peminjam_nama_lain: e.target.value }))}
                      placeholder="Masukkan nama lengkap / panitia"
                      className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                    />
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Tanggal Pinjam <span className="text-rose-500">*</span></label>
                  <input
                    type="date"
                    required
                    value={formData.tanggal_pinjam}
                    onChange={(e) => setFormData((p) => ({ ...p, tanggal_pinjam: e.target.value }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Rencana Tanggal Kembali</label>
                  <input
                    type="date"
                    value={formData.tanggal_rencana_kembali}
                    onChange={(e) => setFormData((p) => ({ ...p, tanggal_rencana_kembali: e.target.value }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label className="text-xs font-bold text-slate-700">Keperluan & Penanggung Jawab</label>
                  <input
                    type="text"
                    value={formData.catatan}
                    onChange={(e) => setFormData((p) => ({ ...p, catatan: e.target.value }))}
                    placeholder="Contoh: Retreat Pemuda, PIC: Budi"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
              </div>

              <AssetPicker
                label="Pilih Aset Tersedia"
                onlyTersedia
                selectedItems={selectedAssets}
                onAdd={(item) => setSelectedAssets((prev) => [...prev, item])}
                onRemove={(id) => setSelectedAssets((prev) => prev.filter((i) => i.id !== id))}
              />
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-200/70">
                Batal
              </button>
              <button type="submit" className="px-5 py-2 bg-purple-700 text-white rounded-lg text-sm font-bold hover:bg-purple-800">
                Ajukan Peminjaman ({selectedAssets.length})
              </button>
            </div>
          </form>
        </div>
      )}

      {returnTarget && (
        <div className="fixed inset-0 z-[260] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form onSubmit={handleReturn} className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Catat Pengembalian Aset</h3>
              <button type="button" onClick={() => setReturnTarget(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <span className="material-icons-round text-[18px]">close</span>
              </button>
            </div>
            <div className="p-5 flex flex-col gap-4">
              <div className="text-sm text-slate-700 font-semibold">{returnTarget.nama_barang} ({returnTarget.kode_barang})</div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">Kondisi Saat Kembali</label>
                <select
                  value={returnForm.kondisi_kembali}
                  onChange={(e) => setReturnForm((p) => ({ ...p, kondisi_kembali: e.target.value }))}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                >
                  <option value="Baik">Baik</option>
                  <option value="Rusak Ringan">Rusak Ringan</option>
                  <option value="Rusak Berat">Rusak Berat</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">Catatan Pengembalian</label>
                <textarea
                  rows={2}
                  value={returnForm.catatan_kembali}
                  onChange={(e) => setReturnForm((p) => ({ ...p, catatan_kembali: e.target.value }))}
                  placeholder="Kelengkapan kabel/tas, kondisi fisik, dll."
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button type="button" onClick={() => setReturnTarget(null)} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600">Batal</button>
              <button type="submit" className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-bold hover:bg-indigo-700">Konfirmasi Kembali</button>
            </div>
          </form>
        </div>
      )}

      <WorkflowDecisionModal
        isOpen={Boolean(decisionTarget)}
        title={decisionTarget?.mode === 'approve' ? 'Setujui Peminjaman Aset' : 'Tolak Peminjaman Aset'}
        subjectLabel={
          decisionTarget
            ? `${decisionTarget.row.nama_barang} (${decisionTarget.row.kode_barang}) — Peminjam: ${decisionTarget.row.peminjam_nama}`
            : ''
        }
        mode={decisionTarget?.mode || 'approve'}
        note={decisionNote}
        onNoteChange={setDecisionNote}
        onConfirm={handleDecision}
        onClose={() => setDecisionTarget(null)}
      />
    </div>
  );
}
