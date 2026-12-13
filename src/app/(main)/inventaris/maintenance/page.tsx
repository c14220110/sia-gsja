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

interface AktivitasRow {
  aktivitas: string;
  keterangan: string;
  oleh: string;
}

export default function MaintenanceAsetPage() {
  const { showLoader, hideLoader } = useLoader();
  const [userData, setUserData] = useState<any>(null);
  const [satelitOptions, setSatelitOptions] = useState<any[]>([]);

  const [activeTab, setActiveTab] = useState<'daftar' | 'persetujuan'>('daftar');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterSatelit, setFilterSatelit] = useState('');
  const [filterJenis, setFilterJenis] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [rows, setRows] = useState<any[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [inProgressCount, setInProgressCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const limit = 12;

  const [submitState, setSubmitState] = useState<{ status: 'idle' | 'loading' | 'success' | 'error'; message: string }>({
    status: 'idle',
    message: '',
  });

  // Create modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [jenisForm, setJenisForm] = useState<'Rutin' | 'Tidak Rutin' | 'Kendaraan'>('Rutin');
  const [selectedAssets, setSelectedAssets] = useState<PickedAsset[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [aktivitasList, setAktivitasList] = useState<AktivitasRow[]>([{ aktivitas: '', keterangan: '', oleh: '' }]);
  const [commonForm, setCommonForm] = useState({
    tanggal_mulai: new Date().toISOString().split('T')[0],
    tanggal_selesai: '',
    vendor_teknisi: '',
    estimasi_biaya: '0',
    urgensi: 'Sedang',
    deskripsi_masalah: '',
  });
  const [kendaraanForm, setKendaraanForm] = useState({
    no_polisi: '',
    merk_tipe: '',
    tahun_produksi: '',
    no_rangka: '',
    no_bpkb: '',
    status_stnk: 'Aktif',
    pajak_tahunan: '',
    odometer_km: '',
    kategori_servis: 'Servis Rutin',
    asuransi: '',
  });

  // Decision modal
  const [decisionTarget, setDecisionTarget] = useState<{ row: any; mode: 'approve' | 'reject' } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');

  // Complete modal
  const [completeTarget, setCompleteTarget] = useState<any | null>(null);
  const [completeForm, setCompleteForm] = useState({
    tanggal_selesai: new Date().toISOString().split('T')[0],
    estimasi_biaya: '0',
    catatan_approval: '',
  });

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
        console.error('[MaintenancePage] init error:', err);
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
  }, [debouncedSearch, filterSatelit, filterJenis, filterStatus, activeTab]);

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
        if (filterJenis) qp.set('jenis', filterJenis);
        if (activeTab === 'persetujuan') qp.set('status', 'Menunggu');
        else if (filterStatus) qp.set('status', filterStatus);

        const res = await fetch(`/api/inventaris/maintenance?${qp.toString()}`);
        const json = await res.json();
        if (active && json.success) {
          setRows(json.data || []);
          setTotalItems(json.meta?.total || 0);
          setPendingCount(json.meta?.pendingCount || 0);
          setInProgressCount(json.meta?.inProgressCount || 0);
        }
      } catch (err) {
        console.error('[MaintenancePage] fetch error:', err);
      } finally {
        if (active) hideLoader();
      }
    };
    fetchList();
    return () => { active = false; };
  }, [debouncedSearch, filterSatelit, filterJenis, filterStatus, activeTab, currentPage, reloadKey]);

  const canManage = Boolean(userData?.is_super_admin || userData?.permissions?.includes('inventaris_manage'));
  const canApprove = canManage && canApproveInventarisClient(userData);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAssets.length === 0) {
      setSubmitState({ status: 'error', message: 'Pilih 1 aset yang akan di-maintenance' });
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

      const cleanedAktivitas = aktivitasList.filter((a) => a.aktivitas.trim() || a.keterangan.trim());
      const res = await fetch('/api/inventaris/maintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          barang_id: selectedAssets[0].id,
          jenis_maintenance: jenisForm,
          tanggal_mulai: commonForm.tanggal_mulai || null,
          tanggal_selesai: commonForm.tanggal_selesai || null,
          vendor_teknisi: commonForm.vendor_teknisi || null,
          estimasi_biaya: commonForm.estimasi_biaya || 0,
          urgensi: jenisForm === 'Tidak Rutin' ? commonForm.urgensi : null,
          deskripsi_masalah: jenisForm === 'Tidak Rutin' ? commonForm.deskripsi_masalah : null,
          rincian_aktivitas: cleanedAktivitas,
          detail_kendaraan: jenisForm === 'Kendaraan' ? kendaraanForm : {},
          foto_bukti: fotoBuktiUrl || null,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setShowCreateModal(false);
        setSelectedAssets([]);
        setSelectedFile(null);
        setAktivitasList([{ aktivitas: '', keterangan: '', oleh: '' }]);
        setCommonForm({ tanggal_mulai: new Date().toISOString().split('T')[0], tanggal_selesai: '', vendor_teknisi: '', estimasi_biaya: '0', urgensi: 'Sedang', deskripsi_masalah: '' });
        setSubmitState({ status: 'success', message: json.message || 'Maintenance berhasil diajukan' });
        setReloadKey((k) => k + 1);
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal mengajukan maintenance' });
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
      const res = await fetch(`/api/inventaris/maintenance/${target.row.id}/approve`, {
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

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    const target = completeTarget;
    setCompleteTarget(null);
    setSubmitState({ status: 'loading', message: '' });
    try {
      const res = await fetch(`/api/inventaris/maintenance/${target.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'complete', ...completeForm }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setSubmitState({ status: 'success', message: json.message });
        setReloadKey((k) => k + 1);
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal menyelesaikan maintenance' });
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
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Maintenance Aset</h1>
          <p className="text-sm text-slate-500">Kelola jadwal servis rutin, perbaikan mendadak, dan pemeliharaan kendaraan gereja.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-teal-700 text-white rounded-xl text-sm font-bold hover:bg-teal-800 transition-colors shrink-0"
          >
            <span className="material-icons-round text-[18px]">build</span>
            Ajukan Maintenance
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('daftar')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors inline-flex items-center gap-2 ${
            activeTab === 'daftar' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Daftar Maintenance
          {inProgressCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-700">{inProgressCount} aktif</span>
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
            placeholder="Cari kode aset, nama barang, vendor, atau deskripsi..."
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
        <select
          value={filterJenis}
          onChange={(e) => setFilterJenis(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
        >
          <option value="">Semua Jenis</option>
          <option value="Rutin">Rutin</option>
          <option value="Tidak Rutin">Tidak Rutin</option>
          <option value="Kendaraan">Kendaraan</option>
        </select>
        {activeTab === 'daftar' && (
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
          >
            <option value="">Semua Status</option>
            <option value="Menunggu">Menunggu</option>
            <option value="Diproses">Diproses</option>
            <option value="Selesai">Selesai</option>
            <option value="Ditolak">Ditolak</option>
          </select>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        {rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">Belum ada data maintenance aset.</div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                    <th className="py-3 px-4">ID & Nama Aset</th>
                    <th className="py-3 px-4">Jenis</th>
                    <th className="py-3 px-4">Jadwal</th>
                    <th className="py-3 px-4">Vendor & Biaya</th>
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
                          <div className="font-semibold text-slate-800">{r.jenis_maintenance}</div>
                          {r.urgensi && <div className="text-xs text-amber-700 font-semibold">Urgensi: {r.urgensi}</div>}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          <div>Ajukan: {formatTanggalId(r.tanggal_pengajuan)}</div>
                          {r.tanggal_mulai && <div>Mulai: {formatTanggalId(r.tanggal_mulai)}</div>}
                          {r.tanggal_selesai && <div>Selesai: {formatTanggalId(r.tanggal_selesai)}</div>}
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-800 font-medium">{r.vendor_teknisi || '-'}</div>
                          <div className="text-xs text-slate-500">Rp {Number(r.estimasi_biaya || 0).toLocaleString('id-ID')}</div>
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
                              <button type="button" onClick={() => { setDecisionNote(''); setDecisionTarget({ row: r, mode: 'approve' }); }} className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700">Setujui</button>
                              <button type="button" onClick={() => { setDecisionNote(''); setDecisionTarget({ row: r, mode: 'reject' }); }} className="px-2.5 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold hover:bg-rose-100">Tolak</button>
                            </div>
                          ) : r.status === 'Diproses' && canManage ? (
                            <button
                              type="button"
                              onClick={() => {
                                setCompleteForm({
                                  tanggal_selesai: new Date().toISOString().split('T')[0],
                                  estimasi_biaya: String(r.estimasi_biaya || 0),
                                  catatan_approval: r.catatan_approval || '',
                                });
                                setCompleteTarget(r);
                              }}
                              className="px-3 py-1 bg-teal-700 text-white rounded-lg text-xs font-bold hover:bg-teal-800"
                            >
                              Selesaikan
                            </button>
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
              {rows.map((r) => (
                <div key={r.id} className="p-4 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900">{r.nama_barang}</div>
                      <div className="text-xs text-slate-500">{r.kode_barang} • {r.jenis_maintenance}</div>
                    </div>
                    <WorkflowStatusBadge status={r.status} />
                  </div>
                  <div className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5 space-y-1">
                    <div><span className="font-semibold">Vendor:</span> {r.vendor_teknisi || '-'}</div>
                    <div><span className="font-semibold">Biaya:</span> Rp {Number(r.estimasi_biaya || 0).toLocaleString('id-ID')}</div>
                    {r.deskripsi_masalah && <div><span className="font-semibold">Masalah:</span> {r.deskripsi_masalah}</div>}
                  </div>
                  {r.status === 'Menunggu' && canApprove && (
                    <div className="flex gap-2 pt-1">
                      <button type="button" onClick={() => { setDecisionNote(''); setDecisionTarget({ row: r, mode: 'approve' }); }} className="flex-1 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold">Setujui</button>
                      <button type="button" onClick={() => { setDecisionNote(''); setDecisionTarget({ row: r, mode: 'reject' }); }} className="flex-1 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold">Tolak</button>
                    </div>
                  )}
                  {r.status === 'Diproses' && canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setCompleteForm({
                          tanggal_selesai: new Date().toISOString().split('T')[0],
                          estimasi_biaya: String(r.estimasi_biaya || 0),
                          catatan_approval: r.catatan_approval || '',
                        });
                        setCompleteTarget(r);
                      }}
                      className="w-full py-1.5 bg-teal-700 text-white rounded-lg text-xs font-bold"
                    >
                      Tandai Selesai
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
          <form onSubmit={handleCreate} className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Formulir Maintenance Aset</h2>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <span className="material-icons-round">close</span>
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex flex-col gap-5">
              {/* Type Tabs */}
              <div className="flex flex-wrap gap-2">
                {(['Rutin', 'Tidak Rutin', 'Kendaraan'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setJenisForm(tab)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
                      jenisForm === tab ? 'bg-teal-700 text-white border-teal-700' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tab === 'Rutin' ? 'Maintenance Rutin' : tab === 'Tidak Rutin' ? 'Maintenance Tidak Rutin' : 'Servis Kendaraan'}
                  </button>
                ))}
              </div>

              <AssetPicker
                label="Pilih Aset yang Dirawat"
                multiple={false}
                selectedItems={selectedAssets}
                onAdd={(item) => setSelectedAssets([item])}
                onRemove={() => setSelectedAssets([])}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Penyedia Jasa (Vendor / Teknisi)</label>
                  <input
                    type="text"
                    value={commonForm.vendor_teknisi}
                    onChange={(e) => setCommonForm((p) => ({ ...p, vendor_teknisi: e.target.value }))}
                    placeholder="Nama bengkel, perusahaan, atau teknisi"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Estimasi Biaya (Rp)</label>
                  <input
                    type="number"
                    min="0"
                    value={commonForm.estimasi_biaya}
                    onChange={(e) => setCommonForm((p) => ({ ...p, estimasi_biaya: e.target.value }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Tanggal Mulai</label>
                  <input
                    type="date"
                    value={commonForm.tanggal_mulai}
                    onChange={(e) => setCommonForm((p) => ({ ...p, tanggal_mulai: e.target.value }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">Target Penyelesaian</label>
                  <input
                    type="date"
                    value={commonForm.tanggal_selesai}
                    onChange={(e) => setCommonForm((p) => ({ ...p, tanggal_selesai: e.target.value }))}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                  />
                </div>
              </div>

              {jenisForm === 'Tidak Rutin' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-amber-50/60 border border-amber-200">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-700">Tingkat Urgensi</label>
                    <select
                      value={commonForm.urgensi}
                      onChange={(e) => setCommonForm((p) => ({ ...p, urgensi: e.target.value }))}
                      className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700"
                    >
                      <option value="Ringan">Ringan</option>
                      <option value="Sedang">Sedang</option>
                      <option value="Berat">Berat</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label className="text-xs font-bold text-slate-700">Deskripsi Masalah / Kerusakan</label>
                    <textarea
                      rows={2}
                      value={commonForm.deskripsi_masalah}
                      onChange={(e) => setCommonForm((p) => ({ ...p, deskripsi_masalah: e.target.value }))}
                      placeholder="Jelaskan kondisi kerusakan secara detail..."
                      className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700"
                    />
                  </div>
                </div>
              )}

              {jenisForm === 'Kendaraan' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-sky-50/60 border border-sky-200">
                  <input type="text" placeholder="No. Polisi (cth: L 1234 AB)" value={kendaraanForm.no_polisi} onChange={(e) => setKendaraanForm((p) => ({ ...p, no_polisi: e.target.value }))} className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700" />
                  <input type="text" placeholder="Merk / Tipe" value={kendaraanForm.merk_tipe} onChange={(e) => setKendaraanForm((p) => ({ ...p, merk_tipe: e.target.value }))} className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700" />
                  <input type="text" placeholder="Odometer Terakhir (KM)" value={kendaraanForm.odometer_km} onChange={(e) => setKendaraanForm((p) => ({ ...p, odometer_km: e.target.value }))} className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700" />
                  <input type="text" placeholder="Kategori Servis (Servis Rutin/Ganti Oli)" value={kendaraanForm.kategori_servis} onChange={(e) => setKendaraanForm((p) => ({ ...p, kategori_servis: e.target.value }))} className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700" />
                  <input type="text" placeholder="No. Rangka (VIN)" value={kendaraanForm.no_rangka} onChange={(e) => setKendaraanForm((p) => ({ ...p, no_rangka: e.target.value }))} className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700" />
                  <input type="text" placeholder="No. BPKB / Info Pajak STNK" value={kendaraanForm.no_bpkb} onChange={(e) => setKendaraanForm((p) => ({ ...p, no_bpkb: e.target.value }))} className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700" />
                </div>
              )}

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">Rincian Aktivitas Perbaikan</label>
                  <button
                    type="button"
                    onClick={() => setAktivitasList((p) => [...p, { aktivitas: '', keterangan: '', oleh: '' }])}
                    className="text-xs font-bold text-teal-700 hover:underline"
                  >
                    + Tambah Baris
                  </button>
                </div>
                {aktivitasList.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Aktivitas (cth: Cuci AC)"
                      value={row.aktivitas}
                      onChange={(e) => setAktivitasList((p) => p.map((x, i) => (i === idx ? { ...x, aktivitas: e.target.value } : x)))}
                      className="sm:col-span-4 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700"
                    />
                    <input
                      type="text"
                      placeholder="Keterangan"
                      value={row.keterangan}
                      onChange={(e) => setAktivitasList((p) => p.map((x, i) => (i === idx ? { ...x, keterangan: e.target.value } : x)))}
                      className="sm:col-span-4 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700"
                    />
                    <input
                      type="text"
                      placeholder="Petugas / Oleh"
                      value={row.oleh}
                      onChange={(e) => setAktivitasList((p) => p.map((x, i) => (i === idx ? { ...x, oleh: e.target.value } : x)))}
                      className="sm:col-span-3 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700"
                    />
                    <button
                      type="button"
                      disabled={aktivitasList.length === 1}
                      onClick={() => setAktivitasList((p) => p.filter((_, i) => i !== idx))}
                      className="sm:col-span-1 text-rose-500 disabled:opacity-30 text-xs font-bold"
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">Foto Bukti / Nota (opsional)</label>
                <input
                  type="file"
                  accept="image/*,.heic,.heif"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700"
                />
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-200/70">
                Batal
              </button>
              <button type="submit" className="px-5 py-2 bg-teal-700 text-white rounded-lg text-sm font-bold hover:bg-teal-800">
                Kirim Pengajuan
              </button>
            </div>
          </form>
        </div>
      )}

      {completeTarget && (
        <div className="fixed inset-0 z-[260] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form onSubmit={handleComplete} className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Selesaikan Maintenance</h3>
              <button type="button" onClick={() => setCompleteTarget(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <span className="material-icons-round text-[18px]">close</span>
              </button>
            </div>
            <div className="p-5 flex flex-col gap-4">
              <div className="text-sm font-semibold text-slate-800">{completeTarget.nama_barang} ({completeTarget.kode_barang})</div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">Tanggal Selesai Aktual</label>
                <input
                  type="date"
                  value={completeForm.tanggal_selesai}
                  onChange={(e) => setCompleteForm((p) => ({ ...p, tanggal_selesai: e.target.value }))}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">Total Biaya Aktual (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={completeForm.estimasi_biaya}
                  onChange={(e) => setCompleteForm((p) => ({ ...p, estimasi_biaya: e.target.value }))}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">Catatan Hasil Perbaikan</label>
                <textarea
                  rows={2}
                  value={completeForm.catatan_approval}
                  onChange={(e) => setCompleteForm((p) => ({ ...p, catatan_approval: e.target.value }))}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button type="button" onClick={() => setCompleteTarget(null)} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600">Batal</button>
              <button type="submit" className="px-4 py-2 bg-teal-700 text-white rounded-lg text-sm font-bold hover:bg-teal-800">Tandai Selesai</button>
            </div>
          </form>
        </div>
      )}

      <WorkflowDecisionModal
        isOpen={Boolean(decisionTarget)}
        title={decisionTarget?.mode === 'approve' ? 'Setujui Maintenance Aset' : 'Tolak Maintenance Aset'}
        subjectLabel={
          decisionTarget
            ? `${decisionTarget.row.nama_barang} (${decisionTarget.row.kode_barang}) — ${decisionTarget.row.jenis_maintenance}`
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
