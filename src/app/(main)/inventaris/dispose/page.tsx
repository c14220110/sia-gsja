'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useLoader } from '@/components/ui/GlobalLoader';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { compressImageForUpload } from '@/lib/compressImage';
import {
  AssetPicker,
  canApproveInventarisClient,
  formatTanggalId,
  fotoUrlToProxy,
  PickedAsset,
  WorkflowDecisionModal,
  WorkflowPagination,
  WorkflowStatusBadge,
} from '@/components/inventaris/InventarisWorkflowShared';

const METODE_DISPOSAL = [
  'Dibuang / Dimusnahkan',
  'Dijual / Lelang',
  'Dihibahkan / Disumbangkan',
  'Hilang / Dihapusbukukan',
];

export default function DisposeAsetPage() {
  const { showLoader, hideLoader } = useLoader();
  const [userData, setUserData] = useState<any>(null);
  const [satelitOptions, setSatelitOptions] = useState<any[]>([]);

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
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [formData, setFormData] = useState({
    tanggal_dispose: new Date().toISOString().split('T')[0],
    metode_dispose: 'Dibuang / Dimusnahkan',
    alasan: '',
    nilai_sisa: '0',
    penerima: '',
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
        console.error('[DisposePage] init error:', err);
      }
    };
    init();
    return () => { active = false; };
  }, []);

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

        const res = await fetch(`/api/inventaris/dispose?${qp.toString()}`);
        const json = await res.json();
        if (active && json.success) {
          setRows(json.data || []);
          setTotalItems(json.meta?.total || 0);
          setPendingCount(json.meta?.pendingCount || 0);
        }
      } catch (err) {
        console.error('[DisposePage] fetch error:', err);
      } finally {
        if (active) hideLoader();
      }
    };
    fetchList();
    return () => { active = false; };
  }, [debouncedSearch, filterSatelit, filterStatus, activeTab, currentPage, reloadKey]);

  const canManage = Boolean(userData?.is_super_admin || userData?.permissions?.includes('inventaris_dispose') || userData?.permissions?.includes('inventaris_manage'));
  const canApprove = canManage && canApproveInventarisClient(userData);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAssets.length === 0) {
      setSubmitState({ status: 'error', message: 'Pilih minimal 1 aset untuk di-disposal' });
      return;
    }
    setSubmitState({ status: 'loading', message: '' });
    try {
      let fotoBuktiUrl = '';
      if (selectedFile) {
        const compressed = await compressImageForUpload(selectedFile);
        const fd = new FormData();
        fd.append('file', compressed);
        const uploadRes = await fetch('/api/inventaris/upload', { method: 'POST', body: fd });
        const uploadJson = await uploadRes.json();
        if (!uploadRes.ok || !uploadJson.success) {
          throw new Error(uploadJson.message || 'Gagal mengupload foto bukti');
        }
        fotoBuktiUrl = uploadJson.url;
      }

      const res = await fetch('/api/inventaris/dispose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          barang_ids: selectedAssets.map((a) => a.id),
          tanggal_dispose: formData.tanggal_dispose,
          metode_dispose: formData.metode_dispose,
          alasan: formData.alasan,
          nilai_sisa: formData.nilai_sisa || 0,
          penerima: formData.penerima,
          foto_bukti: fotoBuktiUrl || null,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setShowCreateModal(false);
        setSelectedAssets([]);
        setSelectedFile(null);
        setFormData({ tanggal_dispose: new Date().toISOString().split('T')[0], metode_dispose: 'Dibuang / Dimusnahkan', alasan: '', nilai_sisa: '0', penerima: '' });
        setSubmitState({ status: 'success', message: json.message || 'Disposal berhasil diajukan' });
        setReloadKey((k) => k + 1);
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal mengajukan disposal' });
      }
    } catch (err: any) {
      setSubmitState({ status: 'error', message: err?.message || 'Terjadi kesalahan jaringan' });
    }
  };

  const handleDecision = async () => {
    if (!decisionTarget) return;
    const target = decisionTarget;
    setDecisionTarget(null);
    setSubmitState({ status: 'loading', message: '' });
    try {
      const res = await fetch(`/api/inventaris/dispose/${target.row.id}/approve`, {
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
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Disposal Aset</h1>
          <p className="text-sm text-slate-500">Pencatatan dan persetujuan penghapusbukuan aset rusak berat, dijual, atau dihibahkan.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-rose-600 text-white rounded-xl text-sm font-bold hover:bg-rose-700 transition-colors shrink-0"
          >
            <span className="material-icons-round text-[18px]">delete_sweep</span>
            Ajukan Disposal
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
          Daftar Disposal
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
            placeholder="Cari kode aset, nama barang, alasan, atau penerima..."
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
          <div className="p-10 text-center text-sm text-slate-400">Belum ada data disposal aset.</div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                    <th className="py-3 px-4">ID & Nama Aset</th>
                    <th className="py-3 px-4">Tanggal & Metode</th>
                    <th className="py-3 px-4">Alasan</th>
                    <th className="py-3 px-4">Nilai Sisa & PJ</th>
                    <th className="py-3 px-4">Bukti</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {rows.map((r) => {
                    const proxyImg = fotoUrlToProxy(r.foto_bukti);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{r.nama_barang}</div>
                          <div className="text-xs text-slate-500">{r.kode_barang} • {r.nama_satelit || '-'}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-800">{r.metode_dispose}</div>
                          <div className="text-xs text-slate-500">{formatTanggalId(r.tanggal_dispose)}</div>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="text-slate-700 truncate">{r.alasan}</div>
                          <div className="text-xs text-slate-400">Oleh: {r.dicatat_oleh_nama}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-800">Rp {Number(r.nilai_sisa || 0).toLocaleString('id-ID')}</div>
                          <div className="text-xs text-slate-500">{r.penerima || '-'}</div>
                        </td>
                        <td className="py-3 px-4">
                          {proxyImg ? (
                            <a href={proxyImg} target="_blank" rel="noreferrer" className="text-xs font-bold text-indigo-600 hover:underline">Lihat Foto</a>
                          ) : <span className="text-xs text-slate-400">-</span>}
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
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-slate-100">
              {rows.map((r) => {
                const proxyImg = fotoUrlToProxy(r.foto_bukti);
                return (
                  <div key={r.id} className="p-4 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-slate-900">{r.nama_barang}</div>
                        <div className="text-xs text-slate-500">{r.kode_barang} • {formatTanggalId(r.tanggal_dispose)}</div>
                      </div>
                      <WorkflowStatusBadge status={r.status} />
                    </div>
                    <div className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5 space-y-1">
                      <div><span className="font-semibold">Metode:</span> {r.metode_dispose}</div>
                      <div><span className="font-semibold">Alasan:</span> {r.alasan}</div>
                      <div><span className="font-semibold">Nilai Sisa:</span> Rp {Number(r.nilai_sisa || 0).toLocaleString('id-ID')}</div>
                      {proxyImg && <a href={proxyImg} target="_blank" rel="noreferrer" className="text-indigo-600 font-bold inline-block">Lihat Foto Bukti</a>}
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
                );
              })}
            </div>
          </>
        )}
        <WorkflowPagination currentPage={currentPage} totalItems={totalItems} limit={limit} onPageChange={setCurrentPage} />
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Formulir Disposal Aset</h2>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <span className="material-icons-round">close</span>
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Tanggal Disposal <span className="text-rose-500">*</span></label>
                  <input
                    type="date"
                    required
                    value={formData.tanggal_dispose}
                    onChange={(e) => setFormData((p) => ({ ...p, tanggal_dispose: e.target.value }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Metode Disposal <span className="text-rose-500">*</span></label>
                  <select
                    required
                    value={formData.metode_dispose}
                    onChange={(e) => setFormData((p) => ({ ...p, metode_dispose: e.target.value }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  >
                    {METODE_DISPOSAL.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Penanggung Jawab / Penerima</label>
                  <input
                    type="text"
                    value={formData.penerima}
                    onChange={(e) => setFormData((p) => ({ ...p, penerima: e.target.value }))}
                    placeholder="Nama PJ atau penerima hibah/pembeli"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Nilai Sisa / Penjualan (Rp)</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.nilai_sisa}
                    onChange={(e) => setFormData((p) => ({ ...p, nilai_sisa: e.target.value }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label className="text-xs font-bold text-slate-700">Alasan Disposal <span className="text-rose-500">*</span></label>
                  <textarea
                    required
                    rows={2}
                    value={formData.alasan}
                    onChange={(e) => setFormData((p) => ({ ...p, alasan: e.target.value }))}
                    placeholder="Contoh: Kompresor terbakar, biaya perbaikan tidak ekonomis"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label className="text-xs font-bold text-slate-700">Foto Bukti Kondisi / Disposal (opsional)</label>
                  <input
                    type="file"
                    accept="image/*,.heic,.heif"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700"
                  />
                </div>
              </div>

              <AssetPicker
                label="Pilih Aset yang Akan Di-disposal"
                selectedItems={selectedAssets}
                onAdd={(item) => setSelectedAssets((prev) => [...prev, item])}
                onRemove={(id) => setSelectedAssets((prev) => prev.filter((i) => i.id !== id))}
              />
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-200/70">
                Batal
              </button>
              <button type="submit" className="px-5 py-2 bg-rose-600 text-white rounded-lg text-sm font-bold hover:bg-rose-700">
                Kirim Pengajuan ({selectedAssets.length})
              </button>
            </div>
          </form>
        </div>
      )}

      <WorkflowDecisionModal
        isOpen={Boolean(decisionTarget)}
        title={decisionTarget?.mode === 'approve' ? 'Setujui Disposal Aset' : 'Tolak Disposal Aset'}
        subjectLabel={
          decisionTarget
            ? `${decisionTarget.row.nama_barang} (${decisionTarget.row.kode_barang}) — ${decisionTarget.row.metode_dispose}`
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
