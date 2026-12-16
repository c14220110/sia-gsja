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

export default function MutasiAsetPage() {
  const { showLoader, hideLoader } = useLoader();
  const [userData, setUserData] = useState<any>(null);
  const [satelitOptions, setSatelitOptions] = useState<any[]>([]);
  const [sublokasiOptions, setSublokasiOptions] = useState<any[]>([]);

  const [activeTab, setActiveTab] = useState<'daftar' | 'persetujuan'>('daftar');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterSatelit, setFilterSatelit] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [rows, setRows] = useState<any[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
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
  const [formData, setFormData] = useState({
    ke_satelit_id: '',
    ke_sublokasi_id: '',
    tanggal_mutasi: new Date().toISOString().split('T')[0],
    alasan: '',
  });

  // Decision modal
  const [decisionTarget, setDecisionTarget] = useState<{ row: any; mode: 'approve' | 'reject' } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');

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
        console.error('[MutasiPage] init error:', err);
      }
    };
    init();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!formData.ke_satelit_id) {
      setSublokasiOptions([]);
      return;
    }
    let active = true;
    const fetchSub = async () => {
      try {
        const res = await fetch(`/api/inventaris/master?type=sublokasi&satelit_id=${formData.ke_satelit_id}`);
        const json = await res.json();
        if (active && json.success) setSublokasiOptions(json.data || []);
      } catch (err) {
        console.error('[MutasiPage] sublokasi error:', err);
      }
    };
    fetchSub();
    return () => { active = false; };
  }, [formData.ke_satelit_id]);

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
        else if (filterStatus) qp.set('status', filterStatus);

        const res = await fetch(`/api/inventaris/mutasi?${qp.toString()}`);
        const json = await res.json();
        if (active && json.success) {
          setRows(json.data || []);
          setTotalItems(json.meta?.total || 0);
          setPendingCount(json.meta?.pendingCount || 0);
        }
      } catch (err) {
        console.error('[MutasiPage] fetch error:', err);
      } finally {
        if (active) hideLoader();
      }
    };
    fetchList();
    return () => { active = false; };
  }, [debouncedSearch, filterSatelit, filterStatus, activeTab, currentPage, reloadKey]);

  const canManage = Boolean(userData?.is_super_admin || userData?.permissions?.includes('inventaris_mutasi') || userData?.permissions?.includes('inventaris_manage'));
  const canApprove = canManage && canApproveInventarisClient(userData);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAssets.length === 0) {
      setSubmitState({ status: 'error', message: 'Pilih minimal 1 aset untuk dimutasi' });
      return;
    }
    setSubmitState({ status: 'loading', message: '' });
    try {
      const res = await fetch('/api/inventaris/mutasi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          barang_ids: selectedAssets.map((a) => a.id),
          ke_satelit_id: formData.ke_satelit_id,
          ke_sublokasi_id: formData.ke_sublokasi_id || null,
          tanggal_mutasi: formData.tanggal_mutasi,
          alasan: formData.alasan,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setShowCreateModal(false);
        setSelectedAssets([]);
        setFormData({ ke_satelit_id: '', ke_sublokasi_id: '', tanggal_mutasi: new Date().toISOString().split('T')[0], alasan: '' });
        setSubmitState({ status: 'success', message: json.message || 'Mutasi berhasil diajukan' });
        setReloadKey((k) => k + 1);
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal mengajukan mutasi' });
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
      const res = await fetch(`/api/inventaris/mutasi/${target.row.id}/approve`, {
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

  return (
    <div className="w-full flex flex-col gap-6 pb-12">
      <SubmitOverlay status={submitState.status} message={submitState.message} onClose={() => setSubmitState({ status: 'idle', message: '' })} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link href="/inventaris" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-2">
            <span className="material-icons-round text-[16px]">arrow_back</span>
            Kembali ke Inventaris
          </Link>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Mutasi Aset</h1>
          <p className="text-sm text-slate-500">Kelola pengajuan dan persetujuan perpindahan aset antar satelit dan ruangan.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 transition-colors shrink-0"
          >
            <span className="material-icons-round text-[18px]">swap_horiz</span>
            Ajukan Mutasi
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('daftar')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors ${
            activeTab === 'daftar' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Daftar Mutasi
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
            placeholder="Cari kode aset, nama barang, atau alasan..."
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
            <option value="Selesai">Selesai</option>
            <option value="Ditolak">Ditolak</option>
          </select>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        {rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">Belum ada data mutasi aset.</div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                    <th className="py-3 px-4">ID & Nama Aset</th>
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4">Asal</th>
                    <th className="py-3 px-4">Tujuan</th>
                    <th className="py-3 px-4">Alasan & Pengaju</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{r.nama_barang}</div>
                        <div className="text-xs text-slate-500">{r.kode_barang}{r.no_seri ? ` • SN: ${r.no_seri}` : ''}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{formatTanggalId(r.tanggal_mutasi)}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800">{r.nama_satelit_asal || '-'}</div>
                        <div className="text-xs text-slate-500">{r.nama_ruangan_asal || '-'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-indigo-700">{r.nama_satelit_tujuan || '-'}</div>
                        <div className="text-xs text-slate-500">{r.nama_ruangan_tujuan || '-'}</div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="text-slate-700 truncate">{r.alasan || '-'}</div>
                        <div className="text-xs text-slate-400">Oleh: {r.dicatat_oleh_nama}</div>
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
                      <div className="text-xs text-slate-500">{r.kode_barang} • {formatTanggalId(r.tanggal_mutasi)}</div>
                    </div>
                    <WorkflowStatusBadge status={r.status} />
                  </div>
                  <div className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5">
                    <div><span className="font-semibold">Asal:</span> {r.nama_satelit_asal || '-'} {r.nama_ruangan_asal ? `(${r.nama_ruangan_asal})` : ''}</div>
                    <div><span className="font-semibold">Tujuan:</span> {r.nama_satelit_tujuan || '-'} {r.nama_ruangan_tujuan ? `(${r.nama_ruangan_tujuan})` : ''}</div>
                    {r.alasan && <div className="mt-1"><span className="font-semibold">Alasan:</span> {r.alasan}</div>}
                  </div>
                  {r.status === 'Menunggu' && canApprove && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => { setDecisionNote(''); setDecisionTarget({ row: r, mode: 'approve' }); }}
                        className="flex-1 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold"
                      >
                        Setujui
                      </button>
                      <button
                        type="button"
                        onClick={() => { setDecisionNote(''); setDecisionTarget({ row: r, mode: 'reject' }); }}
                        className="flex-1 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold"
                      >
                        Tolak
                      </button>
                    </div>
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
              <h2 className="text-lg font-bold text-slate-900">Formulir Mutasi Aset</h2>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <span className="material-icons-round">close</span>
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Satelit Tujuan <span className="text-rose-500">*</span></label>
                  <select
                    required
                    value={formData.ke_satelit_id}
                    onChange={(e) => setFormData((p) => ({ ...p, ke_satelit_id: e.target.value, ke_sublokasi_id: '' }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  >
                    <option value="">Pilih Satelit Tujuan</option>
                    {satelitOptions.map((s) => <option key={s.id} value={s.id}>{s.nama_satelit}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Ruangan / Sublokasi Tujuan</label>
                  <select
                    value={formData.ke_sublokasi_id}
                    disabled={!formData.ke_satelit_id}
                    onChange={(e) => setFormData((p) => ({ ...p, ke_sublokasi_id: e.target.value }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 disabled:opacity-50"
                  >
                    <option value="">Pilih Ruangan (opsional)</option>
                    {sublokasiOptions.map((sub) => <option key={sub.id} value={sub.id}>{sub.nama}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Tanggal Mutasi <span className="text-rose-500">*</span></label>
                  <input
                    type="date"
                    required
                    value={formData.tanggal_mutasi}
                    onChange={(e) => setFormData((p) => ({ ...p, tanggal_mutasi: e.target.value }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Alasan / Nama Penerima</label>
                  <input
                    type="text"
                    value={formData.alasan}
                    onChange={(e) => setFormData((p) => ({ ...p, alasan: e.target.value }))}
                    placeholder="Contoh: Kebutuhan ibadah satelit & nama PIC"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
              </div>

              <AssetPicker
                label="Pilih Aset yang Akan Dimutasi"
                selectedItems={selectedAssets}
                onAdd={(item) => setSelectedAssets((prev) => [...prev, item])}
                onRemove={(id) => setSelectedAssets((prev) => prev.filter((i) => i.id !== id))}
              />
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-200/70">
                Batal
              </button>
              <button type="submit" className="px-5 py-2 bg-slate-900 text-white rounded-lg text-sm font-bold hover:bg-slate-800">
                Kirim Pengajuan ({selectedAssets.length})
              </button>
            </div>
          </form>
        </div>
      )}

      <WorkflowDecisionModal
        isOpen={Boolean(decisionTarget)}
        title={decisionTarget?.mode === 'approve' ? 'Setujui Mutasi Aset' : 'Tolak Mutasi Aset'}
        subjectLabel={
          decisionTarget
            ? `${decisionTarget.row.nama_barang} (${decisionTarget.row.kode_barang}) → ${decisionTarget.row.nama_satelit_tujuan}`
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
