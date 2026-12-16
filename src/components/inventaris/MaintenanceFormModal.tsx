'use client';

import React from 'react';
import {
  AssetPicker,
  PickedAsset,
  WorkflowStatusBadge,
  formatTanggalId,
} from '@/components/inventaris/InventarisWorkflowShared';

export interface AktivitasRow {
  aktivitas: string;
  keterangan: string;
  oleh: string;
}

export interface MaintenanceCommonForm {
  id?: number;
  jenis_pemeliharaan: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  vendor_teknisi: string;
  estimasi_biaya: string;
  urgensi: 'Ringan' | 'Sedang' | 'Berat';
  deskripsi_masalah: string;
  status?: string;
}

export interface KendaraanDetailForm {
  merk_tipe: string;
  tahun_produksi: string;
  no_polisi: string;
  no_rangka: string;
  tanggal_terakhir_servis: string;
  no_bpkb: string;
  status_stnk: string;
  pajak_tahunan: string;
  asuransi: string;
  no_polis_asuransi: string;
  atas_nama_stnk: string;
  jatuh_tempo_asuransi: string;
  kategori_servis: string;
  odometer_km: string;
}

export interface ApprovalRecord {
  id: number;
  status: string;
  disetujui_oleh_nama?: string | null;
  tanggal_approval?: string | null;
  catatan_approval?: string | null;
}

interface MaintenanceFormModalProps {
  isOpen: boolean;
  activeFormTab: 'Rutin' | 'Tidak Rutin' | 'Kendaraan' | 'Persetujuan';
  onChangeTab: (tab: 'Rutin' | 'Tidak Rutin' | 'Kendaraan' | 'Persetujuan') => void;
  selectedAssets: PickedAsset[];
  onChangeAssets: (assets: PickedAsset[]) => void;
  commonForm: MaintenanceCommonForm;
  onChangeCommon: (next: MaintenanceCommonForm) => void;
  kendaraanForm: KendaraanDetailForm;
  onChangeKendaraan: (next: KendaraanDetailForm) => void;
  aktivitasList: AktivitasRow[];
  onChangeAktivitas: (rows: AktivitasRow[]) => void;
  selectedFile: File | null;
  onChangeFile: (file: File | null) => void;
  approvalRecord: ApprovalRecord | null;
  canApprove: boolean;
  approvalChoice: 'Pending' | 'approve' | 'reject';
  onChangeApprovalChoice: (choice: 'Pending' | 'approve' | 'reject') => void;
  approvalNote: string;
  onChangeApprovalNote: (note: string) => void;
  onClose: () => void;
  onSubmitForm: (targetStatus: 'Menunggu' | 'Draft') => void;
  onDeleteDraft?: (id: number) => void;
  onSubmitApproval: () => void;
}

export function MaintenanceFormModal({
  isOpen,
  activeFormTab,
  onChangeTab,
  selectedAssets,
  onChangeAssets,
  commonForm,
  onChangeCommon,
  kendaraanForm,
  onChangeKendaraan,
  aktivitasList,
  onChangeAktivitas,
  selectedFile,
  onChangeFile,
  approvalRecord,
  canApprove,
  approvalChoice,
  onChangeApprovalChoice,
  approvalNote,
  onChangeApprovalNote,
  onClose,
  onSubmitForm,
  onDeleteDraft,
  onSubmitApproval,
}: MaintenanceFormModalProps) {
  if (!isOpen) return null;

  const asset = selectedAssets[0] || null;
  const isEditing = Boolean(commonForm.id);
  const canDelete = isEditing && ['Draft', 'Menunggu'].includes(commonForm.status || '');
  const lokasiText = asset
    ? [asset.lokasi_nama_satelit, asset.lokasi_nama_sublokasi].filter(Boolean).join(' · ')
    : '';

  const addAktivitas = () => {
    onChangeAktivitas([...aktivitasList, { aktivitas: '', keterangan: '', oleh: '' }]);
  };

  const updateAktivitas = (idx: number, key: keyof AktivitasRow, val: string) => {
    onChangeAktivitas(aktivitasList.map((row, i) => (i === idx ? { ...row, [key]: val } : row)));
  };

  const removeAktivitas = (idx: number) => {
    onChangeAktivitas(
      aktivitasList.length > 1
        ? aktivitasList.filter((_, i) => i !== idx)
        : [{ aktivitas: '', keterangan: '', oleh: '' }]
    );
  };

  const renderAssetPickerCard = (sectionNo: string, title: string) => (
    <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4 border-l-4 border-l-blue-600">
      <div className="flex items-center gap-2.5">
        <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 font-extrabold text-xs flex items-center justify-center">
          {sectionNo}
        </span>
        <h3 className="font-extrabold text-slate-900 text-sm">{title}</h3>
      </div>

      <AssetPicker
        selectedItems={selectedAssets}
        onAdd={(item) => onChangeAssets([item])}
        onRemove={() => onChangeAssets([])}
        multiple={false}
        label="Pilih Aset Terdaftar"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div>
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
            ID Aset Terdaftar
          </label>
          <input
            type="text"
            readOnly
            value={asset?.kode_barang || ''}
            placeholder="Otomatis dari aset terpilih"
            className="w-full h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 text-xs font-mono text-slate-700"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
            Nama Perangkat / Aset
          </label>
          <input
            type="text"
            readOnly
            value={asset?.nama || ''}
            placeholder="Contoh: AC Daikin Aula Utama"
            className="w-full h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
            Kategori Inventaris
          </label>
          <input
            type="text"
            readOnly
            value={asset?.nama_kategori || ''}
            placeholder="Kategori aset"
            className="w-full h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
            Titik Lokasi
          </label>
          <input
            type="text"
            readOnly
            value={lokasiText}
            placeholder="Gedung / Satelit / Ruangan"
            className="w-full h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700"
          />
        </div>
      </div>
    </div>
  );

  const renderAktivitasCard = (sectionNo: string, title: string) => (
    <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3 border-l-4 border-l-blue-600">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 font-extrabold text-xs flex items-center justify-center">
            {sectionNo}
          </span>
          <h3 className="font-extrabold text-slate-900 text-sm">{title}</h3>
        </div>
        <button
          type="button"
          onClick={addAktivitas}
          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
        >
          + Tambah Baris
        </button>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
              <th className="py-2 px-3 w-10">No</th>
              <th className="py-2 px-3">Aktivitas</th>
              <th className="py-2 px-3">Keterangan</th>
              <th className="py-2 px-3">Oleh</th>
              <th className="py-2 px-3 text-center w-14">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {aktivitasList.map((row, idx) => (
              <tr key={idx}>
                <td className="py-2 px-3 text-slate-400 font-bold">{idx + 1}</td>
                <td className="py-1.5 px-2">
                  <input
                    type="text"
                    value={row.aktivitas}
                    onChange={(e) => updateAktivitas(idx, 'aktivitas', e.target.value)}
                    placeholder="Masukkan aktivitas..."
                    className="w-full h-8 px-2.5 rounded-md bg-slate-50 border border-slate-200 text-xs"
                  />
                </td>
                <td className="py-1.5 px-2">
                  <input
                    type="text"
                    value={row.keterangan}
                    onChange={(e) => updateAktivitas(idx, 'keterangan', e.target.value)}
                    placeholder="Tambahkan detail..."
                    className="w-full h-8 px-2.5 rounded-md bg-slate-50 border border-slate-200 text-xs"
                  />
                </td>
                <td className="py-1.5 px-2">
                  <input
                    type="text"
                    value={row.oleh}
                    onChange={(e) => updateAktivitas(idx, 'oleh', e.target.value)}
                    placeholder="Nama petugas..."
                    className="w-full h-8 px-2.5 rounded-md bg-slate-50 border border-slate-200 text-xs"
                  />
                </td>
                <td className="py-1.5 px-2 text-center">
                  <button
                    type="button"
                    onClick={() => removeAktivitas(idx)}
                    className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer"
                    title="Hapus baris"
                  >
                    <span className="material-icons-round text-[16px]">delete</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderRightSummaryCard = () => (
    <div className="space-y-3 lg:sticky lg:top-4">
      <div className="bg-slate-900 text-white rounded-2xl p-5 space-y-4 shadow-lg">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-sky-400 shrink-0">
            <span className="material-icons-round text-[20px]">
              {activeFormTab === 'Kendaraan' ? 'directions_car' : 'build'}
            </span>
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-sm truncate">
              {asset?.nama || 'Belum pilih aset'}
            </div>
            <div className="text-[11px] font-mono text-slate-400">
              {asset?.kode_barang ? `ID: ${asset.kode_barang}` : 'Pilih aset di sebelah kiri'}
              {asset?.merk ? ` · ${asset.merk}` : ''}
            </div>
          </div>
        </div>

        <div className="space-y-2.5 pt-3 border-t border-slate-800 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Lokasi / Satelit</span>
            <span className="font-semibold text-right">{asset?.lokasi_nama_satelit || '-'}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Estimasi Biaya</span>
            <span className="font-extrabold text-sky-400">
              Rp {(Number(commonForm.estimasi_biaya || 0) || 0).toLocaleString('id-ID')}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Status Saat Ini</span>
            <WorkflowStatusBadge status={commonForm.status || 'Menunggu'} />
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onSubmitForm('Menunggu')}
        className="w-full h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
      >
        <span className="material-icons-round text-[16px]">save</span>
        <span>Simpan &amp; Ajukan</span>
      </button>

      <button
        type="button"
        onClick={() => onSubmitForm('Draft')}
        className="w-full h-10 rounded-xl border border-blue-300 bg-white hover:bg-blue-50 text-blue-700 text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
      >
        <span className="material-icons-round text-[16px]">edit_note</span>
        <span>Simpan Draft</span>
      </button>

      {canDelete && commonForm.id && onDeleteDraft ? (
        <button
          type="button"
          onClick={() => onDeleteDraft(commonForm.id!)}
          className="w-full h-10 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <span className="material-icons-round text-[16px]">delete</span>
          <span>Hapus</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onClose}
          className="w-full h-10 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>Batal</span>
        </button>
      )}
    </div>
  );

  const renderUploadBox = () => (
    <div>
      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1.5">
        Bukti Foto / Nota
      </label>
      <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer text-center">
        <span className="material-icons-round text-slate-400 text-[24px] mb-1">add_circle_outline</span>
        <span className="text-xs font-semibold text-slate-600">
          {selectedFile ? selectedFile.name : 'Klik untuk unggah foto bukti / nota'}
        </span>
        <span className="text-[10px] text-slate-400 mt-0.5">JPG, PNG, WEBP (Maks. 10MB)</span>
        <input
          type="file"
          accept="image/*"
          onChange={(e) => onChangeFile(e.target.files?.[0] || null)}
          className="hidden"
        />
      </label>
    </div>
  );

  const tabs: Array<'Rutin' | 'Tidak Rutin' | 'Kendaraan' | 'Persetujuan'> = approvalRecord
    ? ['Rutin', 'Tidak Rutin', 'Kendaraan', 'Persetujuan']
    : ['Rutin', 'Tidak Rutin', 'Kendaraan'];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-6xl bg-slate-100 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[93vh]">
        {/* Header + Tabs matching Figma */}
        <div className="bg-white border-b border-slate-200 px-5 pt-4 shrink-0">
          <div className="flex items-start justify-between gap-3 pb-3">
            <div>
              <div className="text-[11px] text-slate-400 font-semibold mb-1">
                Perlengkapan / Aset Tetap &rsaquo; Daftar Maintenance &rsaquo;{' '}
                <span className="text-slate-700">Maintenance {activeFormTab}</span>
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                Formulir Maintenance
              </h2>
              <p className="text-xs text-slate-500">
                Lengkapi data pemeliharaan aset sesuai kategori dengan benar.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              aria-label="Tutup formulir"
            >
              <span className="material-icons-round text-[20px]">close</span>
            </button>
          </div>

          <div className="flex items-center gap-4 overflow-x-auto">
            {tabs.map((tab) => {
              const active = activeFormTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onChangeTab(tab)}
                  className={`pb-2.5 px-1 text-xs font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-400 hover:text-slate-700'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {activeFormTab === 'Rutin' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
              <div className="lg:col-span-2 space-y-4">
                {renderAssetPickerCard('01', 'Informasi Aset Utama')}

                <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3 border-l-4 border-l-blue-600">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 font-extrabold text-xs flex items-center justify-center">
                      02
                    </span>
                    <h3 className="font-extrabold text-slate-900 text-sm">Manajemen Pelaksanaan</h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        Penyedia Jasa (Vendor / Teknisi)
                      </label>
                      <input
                        type="text"
                        value={commonForm.vendor_teknisi}
                        onChange={(e) => onChangeCommon({ ...commonForm, vendor_teknisi: e.target.value })}
                        placeholder="Nama perusahaan atau personil teknisi"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        Anggaran (IDR)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">Rp</span>
                        <input
                          type="number"
                          min={0}
                          value={commonForm.estimasi_biaya}
                          onChange={(e) => onChangeCommon({ ...commonForm, estimasi_biaya: e.target.value })}
                          className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 text-xs font-mono"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        Tanggal Mulai
                      </label>
                      <input
                        type="date"
                        value={commonForm.tanggal_mulai}
                        onChange={(e) => onChangeCommon({ ...commonForm, tanggal_mulai: e.target.value })}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        Target Penyelesaian
                      </label>
                      <input
                        type="date"
                        value={commonForm.tanggal_selesai}
                        onChange={(e) => onChangeCommon({ ...commonForm, tanggal_selesai: e.target.value })}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                  </div>

                  {renderUploadBox()}
                </div>

                {renderAktivitasCard('03', 'Rincian Perbaikan')}
              </div>

              <div>{renderRightSummaryCard()}</div>
            </div>
          )}

          {activeFormTab === 'Tidak Rutin' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
              <div className="lg:col-span-2 space-y-4">
                {renderAssetPickerCard('01', 'Informasi Aset')}

                <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3 border-l-4 border-l-blue-600">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 font-extrabold text-xs flex items-center justify-center">
                      02
                    </span>
                    <h3 className="font-extrabold text-slate-900 text-sm">Detail Kerusakan</h3>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                      Deskripsi Masalah / Kerusakan
                    </label>
                    <textarea
                      rows={3}
                      value={commonForm.deskripsi_masalah}
                      onChange={(e) => onChangeCommon({ ...commonForm, deskripsi_masalah: e.target.value })}
                      placeholder="Jelaskan secara detail kondisi kerusakan..."
                      className="w-full p-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1.5">
                      Tingkat Urgensi
                    </label>
                    <div className="grid grid-cols-3 gap-2.5">
                      {(['Ringan', 'Sedang', 'Berat'] as const).map((level) => {
                        const selected = commonForm.urgensi === level;
                        const activeCls =
                          level === 'Berat'
                            ? 'border-rose-400 bg-rose-50 text-rose-700'
                            : level === 'Sedang'
                            ? 'border-slate-900 bg-slate-100 text-slate-900'
                            : 'border-emerald-400 bg-emerald-50 text-emerald-700';
                        return (
                          <button
                            key={level}
                            type="button"
                            onClick={() => onChangeCommon({ ...commonForm, urgensi: level })}
                            className={`h-10 rounded-xl border text-xs font-extrabold uppercase tracking-wide inline-flex items-center justify-center gap-2 cursor-pointer ${
                              selected ? activeCls : 'border-slate-200 bg-white text-slate-500'
                            }`}
                          >
                            <span
                              className={`w-3 h-3 rounded-full border-2 ${
                                selected ? 'border-current bg-current' : 'border-slate-300'
                              }`}
                            />
                            <span>{level}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3 border-l-4 border-l-blue-600">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 font-extrabold text-xs flex items-center justify-center">
                      03
                    </span>
                    <h3 className="font-extrabold text-slate-900 text-sm">Rencana Perbaikan</h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        Jenis Pemeliharaan
                      </label>
                      <input
                        type="text"
                        value={commonForm.jenis_pemeliharaan}
                        onChange={(e) => onChangeCommon({ ...commonForm, jenis_pemeliharaan: e.target.value })}
                        placeholder="Contoh: Perbaikan Panel"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        Nama Teknisi / Vendor
                      </label>
                      <input
                        type="text"
                        value={commonForm.vendor_teknisi}
                        onChange={(e) => onChangeCommon({ ...commonForm, vendor_teknisi: e.target.value })}
                        placeholder="Masukkan nama pihak ketiga"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        Estimasi Biaya (IDR)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">Rp</span>
                        <input
                          type="number"
                          min={0}
                          value={commonForm.estimasi_biaya}
                          onChange={(e) => onChangeCommon({ ...commonForm, estimasi_biaya: e.target.value })}
                          className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 text-xs font-mono"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        Tgl Mulai
                      </label>
                      <input
                        type="date"
                        value={commonForm.tanggal_mulai}
                        onChange={(e) => onChangeCommon({ ...commonForm, tanggal_mulai: e.target.value })}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        Tgl Selesai
                      </label>
                      <input
                        type="date"
                        value={commonForm.tanggal_selesai}
                        onChange={(e) => onChangeCommon({ ...commonForm, tanggal_selesai: e.target.value })}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                  </div>

                  {renderUploadBox()}
                </div>

                {renderAktivitasCard('04', 'Catatan Tambahan')}
              </div>

              <div>{renderRightSummaryCard()}</div>
            </div>
          )}

          {activeFormTab === 'Kendaraan' && (
            <div className="space-y-4">
              {/* 01 Informasi Kendaraan */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4 border-l-4 border-l-blue-600">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 font-extrabold text-xs flex items-center justify-center">
                    01
                  </span>
                  <h3 className="font-extrabold text-slate-900 text-sm">Informasi Kendaraan</h3>
                </div>

                <AssetPicker
                  selectedItems={selectedAssets}
                  onAdd={(item) => onChangeAssets([item])}
                  onRemove={() => onChangeAssets([])}
                  multiple={false}
                  label="Pilih Unit Kendaraan"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">ID Unit</label>
                    <input
                      type="text"
                      readOnly
                      value={asset?.kode_barang || ''}
                      placeholder="Otomatis dari aset"
                      className="w-full h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 text-xs font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Nama Kendaraan</label>
                    <input
                      type="text"
                      readOnly
                      value={asset?.nama || ''}
                      placeholder="Contoh: Toyota HiAce Elf"
                      className="w-full h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Merk / Tipe</label>
                    <input
                      type="text"
                      value={kendaraanForm.merk_tipe}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, merk_tipe: e.target.value })}
                      placeholder="Contoh: Toyota / Commuter"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Tahun Produksi</label>
                    <input
                      type="text"
                      value={kendaraanForm.tahun_produksi}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, tahun_produksi: e.target.value })}
                      placeholder="2024"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">No. Polisi</label>
                    <input
                      type="text"
                      value={kendaraanForm.no_polisi}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, no_polisi: e.target.value })}
                      placeholder="L 1234 ABC"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">No. Rangka (VIN)</label>
                    <input
                      type="text"
                      value={kendaraanForm.no_rangka}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, no_rangka: e.target.value })}
                      placeholder="17 Karakter VIN"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Tanggal Terakhir Servis</label>
                    <input
                      type="date"
                      value={kendaraanForm.tanggal_terakhir_servis}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, tanggal_terakhir_servis: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                </div>
              </div>

              {/* 02 Administrasi & Asuransi */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3 border-l-4 border-l-blue-600">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 font-extrabold text-xs flex items-center justify-center">
                    02
                  </span>
                  <h3 className="font-extrabold text-slate-900 text-sm">Administrasi &amp; Asuransi</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">No. BPKB</label>
                    <input
                      type="text"
                      value={kendaraanForm.no_bpkb}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, no_bpkb: e.target.value })}
                      placeholder="Nomor BPKB"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Status STNK</label>
                    <select
                      value={kendaraanForm.status_stnk}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, status_stnk: e.target.value })}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    >
                      <option value="Active">Active</option>
                      <option value="Proses Perpanjang">Proses Perpanjang</option>
                      <option value="Mati">Mati / Kadaluarsa</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Pajak Tahunan (Due Date)</label>
                    <input
                      type="date"
                      value={kendaraanForm.pajak_tahunan}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, pajak_tahunan: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Perusahaan Asuransi</label>
                    <input
                      type="text"
                      value={kendaraanForm.asuransi}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, asuransi: e.target.value })}
                      placeholder="Nama Perusahaan"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">No. Polis Asuransi</label>
                    <input
                      type="text"
                      value={kendaraanForm.no_polis_asuransi}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, no_polis_asuransi: e.target.value })}
                      placeholder="Nomor polis"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Atas Nama STNK</label>
                    <input
                      type="text"
                      value={kendaraanForm.atas_nama_stnk}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, atas_nama_stnk: e.target.value })}
                      placeholder="Nama di STNK"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Jatuh Tempo Asuransi</label>
                    <input
                      type="date"
                      value={kendaraanForm.jatuh_tempo_asuransi}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, jatuh_tempo_asuransi: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                </div>
              </div>

              {/* 03 Jadwal Servis & Historis */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3 border-l-4 border-l-blue-600">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 font-extrabold text-xs flex items-center justify-center">
                    03
                  </span>
                  <h3 className="font-extrabold text-slate-900 text-sm">Jadwal Servis &amp; Historis</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Tanggal Servis</label>
                    <input
                      type="date"
                      value={commonForm.tanggal_mulai}
                      onChange={(e) => onChangeCommon({ ...commonForm, tanggal_mulai: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Tanggal Estimasi Selesai</label>
                    <input
                      type="date"
                      value={commonForm.tanggal_selesai}
                      onChange={(e) => onChangeCommon({ ...commonForm, tanggal_selesai: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Kategori Servis</label>
                    <select
                      value={kendaraanForm.kategori_servis}
                      onChange={(e) => onChangeKendaraan({ ...kendaraanForm, kategori_servis: e.target.value })}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    >
                      <option value="Servis Rutin">Servis Rutin</option>
                      <option value="Ganti Oli & Filter">Ganti Oli &amp; Filter</option>
                      <option value="Perbaikan Mesin / Kaki-kaki">Perbaikan Mesin / Kaki-kaki</option>
                      <option value="Ganti Ban">Ganti Ban</option>
                      <option value="Body & Cat">Body &amp; Cat</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Odometer Terakhir (KM)</label>
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        value={kendaraanForm.odometer_km}
                        onChange={(e) => onChangeKendaraan({ ...kendaraanForm, odometer_km: e.target.value })}
                        placeholder="45000"
                        className="w-full h-9 pl-3 pr-10 rounded-lg border border-slate-300 text-xs bg-slate-50 font-mono"
                      />
                      <span className="absolute right-3 top-2.5 text-[10px] font-bold text-slate-400">KM</span>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Nama Bengkel</label>
                    <input
                      type="text"
                      value={commonForm.vendor_teknisi}
                      onChange={(e) => onChangeCommon({ ...commonForm, vendor_teknisi: e.target.value })}
                      placeholder="Nama Bengkel / Authorized Dealer"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Estimasi Biaya (IDR)</label>
                    <div className="relative">
                      <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">Rp</span>
                      <input
                        type="number"
                        min={0}
                        value={commonForm.estimasi_biaya}
                        onChange={(e) => onChangeCommon({ ...commonForm, estimasi_biaya: e.target.value })}
                        className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 text-xs bg-slate-50 font-mono"
                      />
                    </div>
                  </div>
                </div>

                {renderUploadBox()}
              </div>

              {renderAktivitasCard('04', 'Catatan Tambahan')}

              {/* Bottom Action Bar matching Figma Kendaraan */}
              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
                >
                  Batalkan Perubahan
                </button>
                <button
                  type="button"
                  onClick={() => onSubmitForm('Draft')}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Simpan Draft
                </button>
                <button
                  type="button"
                  onClick={() => onSubmitForm('Menunggu')}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-icons-round text-[16px]">save</span>
                  <span>Simpan Data Kendaraan</span>
                </button>
              </div>
            </div>
          )}

          {activeFormTab === 'Persetujuan' && approvalRecord && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <span className="material-icons-round text-slate-700 text-[18px]">verified_user</span>
                <span>Persetujuan &amp; Keputusan</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-slate-700">Status Persetujuan</div>
                  <div className="space-y-2">
                    {[
                      { val: 'Pending' as const, label: 'Pending', cls: 'text-slate-800' },
                      { val: 'approve' as const, label: 'Setujui', cls: 'text-emerald-600' },
                      { val: 'reject' as const, label: 'Tolak', cls: 'text-rose-600' },
                    ].map((opt) => (
                      <label
                        key={opt.val}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer ${
                          approvalChoice === opt.val
                            ? 'border-slate-900 bg-slate-50'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="approvalChoice"
                          checked={approvalChoice === opt.val}
                          onChange={() => onChangeApprovalChoice(opt.val)}
                          disabled={!canApprove || approvalRecord.status !== 'Menunggu'}
                        />
                        <span className={`text-xs font-bold ${opt.cls}`}>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700">Catatan Approver</div>
                  <textarea
                    rows={5}
                    value={approvalNote}
                    onChange={(e) => onChangeApprovalNote(e.target.value)}
                    disabled={!canApprove || approvalRecord.status !== 'Menunggu'}
                    placeholder="Tulis alasan atau instruksi tambahan di sini..."
                    className="w-full p-3 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
                <div>
                  <div className="text-[11px] font-bold text-slate-500 mb-1.5">Disetujui Oleh</div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800">
                    {approvalRecord.disetujui_oleh_nama || 'Menunggu keputusan approver'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-bold text-slate-500 mb-1.5">Tanggal Persetujuan</div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
                    {approvalRecord.tanggal_approval ? formatTanggalId(approvalRecord.tanggal_approval) : '-'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  &larr; Kembali
                </button>
                {canApprove && approvalRecord.status === 'Menunggu' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onChangeApprovalChoice('reject');
                        onSubmitApproval();
                      }}
                      className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer"
                    >
                      Tolak
                    </button>
                    <button
                      type="button"
                      onClick={onSubmitApproval}
                      className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                    >
                      Setujui Perubahan
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
