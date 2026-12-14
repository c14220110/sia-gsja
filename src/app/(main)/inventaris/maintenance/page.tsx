'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useLoader } from '@/components/ui/GlobalLoader';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { compressImageForUpload } from '@/lib/compressImage';
import {
  canApproveInventarisClient,
  formatTanggalId,
  fotoUrlToProxy,
  PickedAsset,
  WorkflowPagination,
  WorkflowStatusBadge,
} from '@/components/inventaris/InventarisWorkflowShared';
import {
  AktivitasRow,
  ApprovalRecord,
  KendaraanDetailForm,
  MaintenanceCommonForm,
  MaintenanceFormModal,
} from '@/components/inventaris/MaintenanceFormModal';

const EMPTY_COMMON_FORM: MaintenanceCommonForm = {
  jenis_pemeliharaan: '',
  tanggal_mulai: new Date().toISOString().split('T')[0],
  tanggal_selesai: '',
  vendor_teknisi: '',
  estimasi_biaya: '0',
  urgensi: 'Sedang',
  deskripsi_masalah: '',
};

const EMPTY_KENDARAAN_FORM: KendaraanDetailForm = {
  merk_tipe: '',
  tahun_produksi: '',
  no_polisi: '',
  no_rangka: '',
  tanggal_terakhir_servis: '',
  no_bpkb: '',
  status_stnk: 'Active',
  pajak_tahunan: '',
  asuransi: '',
  no_polis_asuransi: '',
  atas_nama_stnk: '',
  jatuh_tempo_asuransi: '',
  kategori_servis: 'Servis Rutin',
  odometer_km: '',
};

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

  const [submitState, setSubmitState] = useState<{
    status: 'idle' | 'loading' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  // Figma 4-tab Form Modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [activeFormTab, setActiveFormTab] = useState<'Rutin' | 'Tidak Rutin' | 'Kendaraan' | 'Persetujuan'>('Rutin');
  const [selectedAssets, setSelectedAssets] = useState<PickedAsset[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [aktivitasList, setAktivitasList] = useState<AktivitasRow[]>([{ aktivitas: '', keterangan: '', oleh: '' }]);
  const [commonForm, setCommonForm] = useState<MaintenanceCommonForm>(EMPTY_COMMON_FORM);
  const [kendaraanForm, setKendaraanForm] = useState<KendaraanDetailForm>(EMPTY_KENDARAAN_FORM);

  // Approval state inside Tab 4
  const [approvalRecord, setApprovalRecord] = useState<ApprovalRecord | null>(null);
  const [approvalChoice, setApprovalChoice] = useState<'Pending' | 'approve' | 'reject'>('Pending');
  const [approvalNote, setApprovalNote] = useState('');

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
    return () => {
      active = false;
    };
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
    return () => {
      active = false;
    };
  }, [debouncedSearch, filterSatelit, filterJenis, filterStatus, activeTab, currentPage, reloadKey]);

  const canManage = Boolean(userData?.is_super_admin || userData?.permissions?.includes('inventaris_manage'));
  const canApprove = canManage && canApproveInventarisClient(userData);

  const openCreateModal = () => {
    setActiveFormTab('Rutin');
    setSelectedAssets([]);
    setSelectedFile(null);
    setAktivitasList([{ aktivitas: '', keterangan: '', oleh: '' }]);
    setCommonForm({ ...EMPTY_COMMON_FORM, tanggal_mulai: new Date().toISOString().split('T')[0] });
    setKendaraanForm(EMPTY_KENDARAAN_FORM);
    setApprovalRecord(null);
    setApprovalChoice('Pending');
    setApprovalNote('');
    setShowFormModal(true);
  };

  const openRowModal = (row: any, targetTab?: 'Persetujuan') => {
    const jenis: 'Rutin' | 'Tidak Rutin' | 'Kendaraan' =
      row.jenis_maintenance === 'Kendaraan'
        ? 'Kendaraan'
        : row.jenis_maintenance === 'Tidak Rutin'
        ? 'Tidak Rutin'
        : 'Rutin';

    setSelectedAssets([
      {
        id: row.barang_id,
        kode_barang: row.kode_barang,
        nama: row.nama_barang,
        nama_kategori: row.nama_kategori,
        lokasi_nama_satelit: row.nama_satelit,
        lokasi_nama_sublokasi: row.nama_sublokasi,
        merk: row.merk,
        status: row.kondisi || 'Aktif',
      },
    ]);
    setSelectedFile(null);
    setCommonForm({
      id: row.id,
      jenis_pemeliharaan: row.jenis_pemeliharaan || '',
      tanggal_mulai: row.tanggal_mulai ? String(row.tanggal_mulai).slice(0, 10) : '',
      tanggal_selesai: row.tanggal_selesai ? String(row.tanggal_selesai).slice(0, 10) : '',
      vendor_teknisi: row.vendor_teknisi || '',
      estimasi_biaya: String(row.estimasi_biaya ?? 0),
      urgensi: row.urgensi === 'Ringan' || row.urgensi === 'Berat' ? row.urgensi : 'Sedang',
      deskripsi_masalah: row.deskripsi_masalah || '',
      status: row.status,
    });
    const dk = row.detail_kendaraan || {};
    setKendaraanForm({
      merk_tipe: dk.merk_tipe || '',
      tahun_produksi: dk.tahun_produksi || '',
      no_polisi: dk.no_polisi || '',
      no_rangka: dk.no_rangka || '',
      tanggal_terakhir_servis: dk.tanggal_terakhir_servis || '',
      no_bpkb: dk.no_bpkb || '',
      status_stnk: dk.status_stnk || 'Active',
      pajak_tahunan: dk.pajak_tahunan || '',
      asuransi: dk.asuransi || '',
      no_polis_asuransi: dk.no_polis_asuransi || '',
      atas_nama_stnk: dk.atas_nama_stnk || '',
      jatuh_tempo_asuransi: dk.jatuh_tempo_asuransi || '',
      kategori_servis: dk.kategori_servis || 'Servis Rutin',
      odometer_km: dk.odometer_km || '',
    });
    const acts = Array.isArray(row.rincian_aktivitas) && row.rincian_aktivitas.length > 0
      ? row.rincian_aktivitas
      : [{ aktivitas: '', keterangan: '', oleh: '' }];
    setAktivitasList(acts);
    setApprovalRecord({
      id: row.id,
      status: row.status,
      disetujui_oleh_nama: row.disetujui_oleh_nama,
      tanggal_approval: row.tanggal_approval,
      catatan_approval: row.catatan_approval,
    });
    setApprovalChoice('Pending');
    setApprovalNote(row.catatan_approval || '');
    setActiveFormTab(targetTab || jenis);
    setShowFormModal(true);
  };

  const handleSubmitForm = async (targetStatus: 'Menunggu' | 'Draft') => {
    if (selectedAssets.length === 0) {
      setSubmitState({ status: 'error', message: 'Pilih 1 aset terlebih dahulu' });
      return;
    }
    const jenis: 'Rutin' | 'Tidak Rutin' | 'Kendaraan' =
      activeFormTab === 'Persetujuan' ? 'Rutin' : activeFormTab;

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

      const cleanedAktivitas = aktivitasList.filter(
        (a) => a.aktivitas.trim() || a.keterangan.trim() || a.oleh.trim()
      );
      const isEdit = Boolean(commonForm.id);
      const res = await fetch('/api/inventaris/maintenance', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: commonForm.id,
          barang_id: selectedAssets[0].id,
          jenis_maintenance: jenis,
          jenis_pemeliharaan: jenis === 'Tidak Rutin' ? commonForm.jenis_pemeliharaan : null,
          tanggal_mulai: commonForm.tanggal_mulai || null,
          tanggal_selesai: commonForm.tanggal_selesai || null,
          vendor_teknisi: commonForm.vendor_teknisi || null,
          estimasi_biaya: commonForm.estimasi_biaya || 0,
          urgensi: jenis === 'Tidak Rutin' ? commonForm.urgensi : null,
          deskripsi_masalah: jenis === 'Tidak Rutin' ? commonForm.deskripsi_masalah : null,
          rincian_aktivitas: cleanedAktivitas,
          detail_kendaraan: jenis === 'Kendaraan' ? kendaraanForm : {},
          foto_bukti: fotoBuktiUrl || null,
          status: targetStatus,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setShowFormModal(false);
        setSubmitState({ status: 'success', message: json.message });
        setReloadKey((k) => k + 1);
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal menyimpan maintenance' });
      }
    } catch (err: any) {
      setSubmitState({ status: 'error', message: err?.message || 'Terjadi kesalahan jaringan' });
    }
  };

  const handleDeleteDraft = async (id: number) => {
    setSubmitState({ status: 'loading', message: '' });
    try {
      const res = await fetch(`/api/inventaris/maintenance?id=${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (res.ok && json.success) {
        setShowFormModal(false);
        setSubmitState({ status: 'success', message: json.message });
        setReloadKey((k) => k + 1);
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal menghapus data' });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Terjadi kesalahan jaringan' });
    }
  };

  const handleSubmitApproval = async () => {
    if (!approvalRecord) return;
    const action = approvalChoice === 'reject' ? 'reject' : 'approve';
    setSubmitState({ status: 'loading', message: '' });
    try {
      const res = await fetch(`/api/inventaris/maintenance/${approvalRecord.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, catatan_approval: approvalNote }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setShowFormModal(false);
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
      <SubmitOverlay
        status={submitState.status}
        message={submitState.message}
        onClose={() => setSubmitState({ status: 'idle', message: '' })}
      />

      {/* Header matching Figma Daftar Maintenance */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            href="/inventaris"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-2"
          >
            <span className="material-icons-round text-[16px]">arrow_back</span>
            Kembali ke Inventaris
          </Link>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Daftar Maintenance</h1>
          <p className="text-sm text-slate-500">
            Kelola dan pantau riwayat pemeliharaan aset.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            <span className="material-icons-round text-[18px]">add_circle_outline</span>
            Tambah
          </button>
        )}
      </div>

      {/* Tabs Daftar vs Persetujuan */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('daftar')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'daftar'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Daftar Maintenance
          {inProgressCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-700">
              {inProgressCount} aktif
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('persetujuan')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'persetujuan'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Persetujuan
          {pendingCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700">
              {pendingCount}
            </span>
          )}
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <span className="material-icons-round text-slate-400 text-[18px] absolute left-3 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search data..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
          />
        </div>
        <select
          value={filterSatelit}
          onChange={(e) => setFilterSatelit(e.target.value)}
          disabled={Boolean(
            userData && !userData.is_super_admin && userData.role_name?.toUpperCase().includes('SATELIT')
          )}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 disabled:opacity-60"
        >
          <option value="">Semua Satelit</option>
          {satelitOptions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nama_satelit}
            </option>
          ))}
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
            <option value="Draft">Draft</option>
            <option value="Menunggu">Menunggu</option>
            <option value="Diproses">Diproses</option>
            <option value="Selesai">Selesai</option>
            <option value="Ditolak">Ditolak</option>
          </select>
        )}
      </div>

      {/* Table matching Figma: NO | ID ASET | NAMA ASET | JENIS | TANGGAL PENGAJUAN | STATUS | AKSI */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-4 w-12">No</th>
                <th className="py-3.5 px-3">ID Aset</th>
                <th className="py-3.5 px-3">Nama Aset</th>
                <th className="py-3.5 px-3">Jenis</th>
                <th className="py-3.5 px-3">Tanggal Pengajuan</th>
                <th className="py-3.5 px-3 text-center">Status</th>
                <th className="py-3.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Belum ada data maintenance yang sesuai.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => {
                  const rowNum = (currentPage - 1) * limit + idx + 1;
                  const fotoUrl = fotoUrlToProxy(r.foto_bukti);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 font-bold text-slate-400">{rowNum}</td>
                      <td className="py-3.5 px-3 font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {r.kode_barang}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-bold text-slate-900">{r.nama_barang}</div>
                        <div className="text-[11px] text-slate-400">
                          {r.nama_satelit || '-'}
                          {r.vendor_teknisi ? ` · ${r.vendor_teknisi}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-semibold text-slate-700">{r.jenis_maintenance}</td>
                      <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                        {formatTanggalId(r.tanggal_pengajuan)}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <WorkflowStatusBadge status={r.status} />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openRowModal(r)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                            title="Lihat / Edit Detail"
                          >
                            <span className="material-icons-round text-[16px]">
                              {['Draft', 'Menunggu'].includes(r.status) ? 'edit' : 'visibility'}
                            </span>
                          </button>
                          {fotoUrl && (
                            <a
                              href={fotoUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              title="Lihat Foto Bukti"
                            >
                              <span className="material-icons-round text-[16px]">image</span>
                            </a>
                          )}
                          {r.status === 'Menunggu' && canApprove && (
                            <button
                              type="button"
                              onClick={() => openRowModal(r, 'Persetujuan')}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 font-bold hover:bg-amber-100 cursor-pointer"
                            >
                              Persetujuan
                            </button>
                          )}
                          {r.status === 'Diproses' && canManage && (
                            <button
                              type="button"
                              onClick={() => {
                                setCompleteTarget(r);
                                setCompleteForm({
                                  tanggal_selesai: new Date().toISOString().split('T')[0],
                                  estimasi_biaya: String(r.estimasi_biaya ?? 0),
                                  catatan_approval: '',
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold hover:bg-emerald-100 cursor-pointer"
                            >
                              Selesaikan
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

        <div className="px-4 py-3 border-t border-slate-100">
          <WorkflowPagination
            currentPage={currentPage}
            totalItems={totalItems}
            limit={limit}
            onPageChange={setCurrentPage}
          />
        </div>
      </div>

      {/* 4-Tab Figma Maintenance Modal */}
      <MaintenanceFormModal
        isOpen={showFormModal}
        activeFormTab={activeFormTab}
        onChangeTab={setActiveFormTab}
        selectedAssets={selectedAssets}
        onChangeAssets={setSelectedAssets}
        commonForm={commonForm}
        onChangeCommon={setCommonForm}
        kendaraanForm={kendaraanForm}
        onChangeKendaraan={setKendaraanForm}
        aktivitasList={aktivitasList}
        onChangeAktivitas={setAktivitasList}
        selectedFile={selectedFile}
        onChangeFile={setSelectedFile}
        approvalRecord={approvalRecord}
        canApprove={canApprove}
        approvalChoice={approvalChoice}
        onChangeApprovalChoice={setApprovalChoice}
        approvalNote={approvalNote}
        onChangeApprovalNote={setApprovalNote}
        onClose={() => setShowFormModal(false)}
        onSubmitForm={handleSubmitForm}
        onDeleteDraft={handleDeleteDraft}
        onSubmitApproval={handleSubmitApproval}
      />

      {/* Complete Maintenance Modal */}
      {completeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleComplete}
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Selesaikan Maintenance</h3>
              <button
                type="button"
                onClick={() => setCompleteTarget(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <span className="material-icons-round text-[18px]">close</span>
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-600 block mb-1">Tanggal Selesai</label>
                <input
                  type="date"
                  required
                  value={completeForm.tanggal_selesai}
                  onChange={(e) => setCompleteForm({ ...completeForm, tanggal_selesai: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Realisasi Biaya (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={completeForm.estimasi_biaya}
                  onChange={(e) => setCompleteForm({ ...completeForm, estimasi_biaya: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Catatan Penyelesaian</label>
                <textarea
                  rows={2}
                  value={completeForm.catatan_approval}
                  onChange={(e) => setCompleteForm({ ...completeForm, catatan_approval: e.target.value })}
                  placeholder="Opsional..."
                  className="w-full p-2.5 rounded-lg border border-slate-300"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompleteTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                Tandai Selesai
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
