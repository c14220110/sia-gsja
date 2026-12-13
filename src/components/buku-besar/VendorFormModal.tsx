'use client';

import React from 'react';
import {
  Building2,
  Calculator,
  CheckCircle2,
  FileText,
  Landmark,
  Lock,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  BANK_OPTIONS,
  CoaOption,
  DEFAULT_PPH_OPTIONS,
  EMPTY_VENDOR_FORM,
  KATEGORI_OPTIONS,
  MATA_UANG_OPTIONS,
  STATUS_VENDOR_OPTIONS,
  SYARAT_PEMBAYARAN_OPTIONS,
  TIPE_PPN_OPTIONS,
  TIPE_VENDOR_OPTIONS,
  VendorFormState,
  VendorPicItem,
} from './vendorTypes';

interface VendorFormModalProps {
  isOpen: boolean;
  form: VendorFormState;
  initialForm: VendorFormState;
  coaOptions: CoaOption[];
  onChange: (next: VendorFormState) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function VendorFormModal({
  isOpen,
  form,
  initialForm,
  coaOptions,
  onChange,
  onClose,
  onSubmit,
}: VendorFormModalProps) {
  if (!isOpen) return null;

  const isEdit = Boolean(form.id);

  const updateField = <K extends keyof VendorFormState>(key: K, value: VendorFormState[K]) => {
    onChange({ ...form, [key]: value });
  };

  const addPicRow = () => {
    onChange({
      ...form,
      pic_list: [...form.pic_list, { nama: '', jabatan: '', email: '', no_hp: '' }],
    });
  };

  const updatePicRow = (idx: number, key: keyof VendorPicItem, value: string) => {
    const next = form.pic_list.map((item, i) => (i === idx ? { ...item, [key]: value } : item));
    onChange({ ...form, pic_list: next });
  };

  const removePicRow = (idx: number) => {
    onChange({ ...form, pic_list: form.pic_list.filter((_, i) => i !== idx) });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-5xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[#3B1F3D] shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                {isEdit ? 'Edit Informasi Vendor' : 'Tambah Vendor Baru'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {isEdit
                  ? 'Perbarui data vendor. Bidang bertanda * wajib dilengkapi.'
                  : 'Isi seluruh informasi yang diperlukan. Bidang bertanda * wajib dilengkapi.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700">
              {isEdit ? <Lock className="w-3 h-3 text-slate-500" /> : null}
              <span>{form.kode_vendor || 'VND-AUTO'}</span>
              <span className="text-slate-400">· {isEdit ? 'Terkunci' : 'ID Otomatis'}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              aria-label="Tutup modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <form onSubmit={onSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* LEFT COLUMN */}
            <div className="space-y-4">
              {/* 1. Data Umum Vendor */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <Building2 className="w-4 h-4 text-[#3B1F3D]" />
                  <div>
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      1. Data Umum Vendor
                    </h4>
                    <p className="text-[11px] text-slate-400">Identitas dan informasi kontak vendor</p>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">ID Vendor</label>
                  <div className="relative">
                    <input
                      type="text"
                      value={form.kode_vendor}
                      readOnly={isEdit}
                      onChange={(e) => updateField('kode_vendor', e.target.value)}
                      placeholder="Otomatis jika dikosongkan (misal VND-001)"
                      className={`w-full h-9 px-3 pr-20 rounded-lg border border-slate-200 ${
                        isEdit ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'bg-white'
                      }`}
                    />
                    <span className="absolute right-3 top-2.5 text-[10px] font-bold text-slate-400">
                      {isEdit ? 'Terkunci' : 'Auto'}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Nama Vendor / Supplier <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.nama_vendor}
                    onChange={(e) => updateField('nama_vendor', e.target.value)}
                    placeholder="Contoh: PT Global Mitra Abadi"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 focus:ring-2 focus:ring-[#3B1F3D] outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Kategori Vendor <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={form.kategori}
                      onChange={(e) => updateField('kategori', e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                    >
                      {KATEGORI_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Status Vendor</label>
                    <select
                      value={form.status}
                      onChange={(e) => updateField('status', e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                    >
                      {STATUS_VENDOR_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Nama Kontak Person <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.nama_kontak}
                    onChange={(e) => updateField('nama_kontak', e.target.value)}
                    placeholder="Contoh: Bpk. Budi Santoso"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Nomor Telepon / WA <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.no_hp}
                      onChange={(e) => updateField('no_hp', e.target.value)}
                      placeholder="0812-XXXX-XXXX"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Email</label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => updateField('email', e.target.value)}
                      placeholder="email@vendor.co.id"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Alamat Lengkap <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={form.alamat}
                    onChange={(e) => updateField('alamat', e.target.value)}
                    placeholder="Jl. Nama Jalan No. XX, RT/RW, Kelurahan, Kecamatan"
                    className="w-full p-2.5 rounded-lg border border-slate-300"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kota / Kabupaten</label>
                  <input
                    type="text"
                    value={form.kota}
                    onChange={(e) => updateField('kota', e.target.value)}
                    placeholder="Contoh: Jakarta Selatan / Surabaya"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </section>

              {/* 4. Perpajakan */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <Receipt className="w-4 h-4 text-[#3B1F3D]" />
                  <div>
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      4. Perpajakan
                    </h4>
                    <p className="text-[11px] text-slate-400">Pengaturan PPN, PPh, dan alamat faktur pajak</p>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Nama Sesuai NPWP</label>
                  <input
                    type="text"
                    value={form.nama_npwp}
                    onChange={(e) => updateField('nama_npwp', e.target.value)}
                    placeholder="Nama sesuai kartu NPWP"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Alamat Faktur Pajak</label>
                  <textarea
                    rows={2}
                    value={form.alamat_faktur_pajak}
                    onChange={(e) => updateField('alamat_faktur_pajak', e.target.value)}
                    placeholder="Alamat lengkap sesuai NPWP untuk pencetakan Faktur Pajak"
                    className="w-full p-2.5 rounded-lg border border-slate-300"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Digunakan untuk pencetakan Faktur Pajak dan laporan SPT.
                  </p>
                </div>
              </section>

              {/* 7. Catatan Tambahan */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <FileText className="w-4 h-4 text-[#3B1F3D]" />
                  <div>
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      7. Catatan Tambahan
                    </h4>
                    <p className="text-[11px] text-slate-400">Opsional — informasi internal tentang vendor ini</p>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={form.catatan}
                  onChange={(e) => updateField('catatan', e.target.value)}
                  placeholder="Contoh: Vendor utama untuk kebutuhan peralatan ibadah, sudah bekerja sama sejak 2022..."
                  className="w-full p-2.5 rounded-lg border border-slate-300"
                />
              </section>
            </div>

            {/* RIGHT COLUMN */}
            <div className="space-y-4">
              {/* 2. Data Legalitas */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <FileText className="w-4 h-4 text-[#3B1F3D]" />
                  <div>
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      2. Data Legalitas
                    </h4>
                    <p className="text-[11px] text-slate-400">Informasi NPWP dan syarat pembayaran</p>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">NPWP Vendor</label>
                  <input
                    type="text"
                    value={form.npwp}
                    onChange={(e) => updateField('npwp', e.target.value)}
                    placeholder="XX.XXX.XXX.X-XXX.XXX"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Format: XX.XXX.XXX.X-XXX.XXX (15 digit).</p>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Syarat Pembayaran <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={form.syarat_pembayaran}
                    onChange={(e) => updateField('syarat_pembayaran', e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    {SYARAT_PEMBAYARAN_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </section>

              {/* 3. Informasi Rekening Bank */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <Landmark className="w-4 h-4 text-[#3B1F3D]" />
                  <div>
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      3. Informasi Rekening Bank
                    </h4>
                    <p className="text-[11px] text-slate-400">Digunakan untuk proses pembayaran</p>
                  </div>
                </div>

                <div className="px-3 py-2 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 text-[11px]">
                  Pastikan data rekening sesuai dengan dokumen resmi vendor.
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Nama Bank <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={form.nama_bank}
                    onChange={(e) => updateField('nama_bank', e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    {BANK_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Nomor Rekening <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.no_rekening}
                    onChange={(e) => updateField('no_rekening', e.target.value)}
                    placeholder="Contoh: 1234567890"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Nama Pemilik Rekening <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.atas_nama_rekening}
                    onChange={(e) => updateField('atas_nama_rekening', e.target.value)}
                    placeholder="Harus sama persis dengan buku tabungan"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </section>

              {/* 5. Pengaturan Akuntansi */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <Calculator className="w-4 h-4 text-[#3B1F3D]" />
                  <div>
                    <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                      5. Pengaturan Akuntansi
                    </h4>
                    <p className="text-[11px] text-slate-400">Pajak, credit limit, dan akun default</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Tipe PPN</label>
                    <select
                      value={form.tipe_ppn}
                      onChange={(e) => updateField('tipe_ppn', e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                    >
                      {TIPE_PPN_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Default PPh</label>
                    <select
                      value={form.default_pph}
                      onChange={(e) => updateField('default_pph', e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                    >
                      {DEFAULT_PPH_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Batas Hutang (Credit Limit)</label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-slate-400 font-bold">Rp</span>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={form.batas_hutang}
                        onChange={(e) => updateField('batas_hutang', e.target.value)}
                        className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Mata Uang</label>
                    <select
                      value={form.mata_uang}
                      onChange={(e) => updateField('mata_uang', e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                    >
                      {MATA_UANG_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Tipe Vendor</label>
                    <select
                      value={form.tipe_vendor}
                      onChange={(e) => updateField('tipe_vendor', e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                    >
                      {TIPE_VENDOR_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Akun Hutang Default</label>
                    <select
                      value={form.akun_hutang_id}
                      onChange={(e) => updateField('akun_hutang_id', e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">-- Pilih Akun COA --</option>
                      {coaOptions.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.kode_akun} - {c.nama_akun}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              {/* 6. Daftar Kontak PIC */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#3B1F3D]" />
                    <div>
                      <h4 className="font-extrabold text-slate-900 uppercase tracking-wide text-[11px]">
                        6. Daftar Kontak PIC
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        {form.pic_list.length} kontak terdaftar
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={addPicRow}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah Kontak
                  </button>
                </div>

                {form.pic_list.length === 0 ? (
                  <p className="text-[11px] text-slate-400 italic py-2">
                    Belum ada kontak PIC tambahan. Klik &quot;Tambah Kontak&quot; jika perlu mencatat lebih dari satu PIC.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {form.pic_list.map((pic, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <input
                          type="text"
                          value={pic.nama}
                          onChange={(e) => updatePicRow(idx, 'nama', e.target.value)}
                          placeholder="Nama Kontak"
                          className="sm:col-span-3 h-8 px-2.5 rounded-md border border-slate-300 bg-white"
                        />
                        <input
                          type="text"
                          value={pic.jabatan || ''}
                          onChange={(e) => updatePicRow(idx, 'jabatan', e.target.value)}
                          placeholder="Jabatan (misal Direktur)"
                          className="sm:col-span-3 h-8 px-2.5 rounded-md border border-slate-300 bg-white"
                        />
                        <input
                          type="email"
                          value={pic.email || ''}
                          onChange={(e) => updatePicRow(idx, 'email', e.target.value)}
                          placeholder="Email"
                          className="sm:col-span-3 h-8 px-2.5 rounded-md border border-slate-300 bg-white"
                        />
                        <div className="sm:col-span-3 flex items-center gap-1.5">
                          <input
                            type="text"
                            value={pic.no_hp || ''}
                            onChange={(e) => updatePicRow(idx, 'no_hp', e.target.value)}
                            placeholder="No. HP / WA"
                            className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => removePicRow(idx)}
                            className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                            title="Hapus Kontak"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* Sticky Dark Footer matching Figma */}
          <div className="sticky bottom-0 -mx-4 sm:-mx-5 -mb-4 sm:-mb-5 px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 font-bold cursor-pointer"
              >
                Batal
              </button>
              <span className="hidden md:inline text-[11px] text-slate-400">
                Bidang bertanda <span className="text-rose-400">*</span> wajib dilengkapi sebelum menyimpan.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChange(isEdit ? initialForm : EMPTY_VENDOR_FORM)}
                className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isEdit ? 'Kembalikan' : 'Reset Form'}</span>
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isEdit ? 'Simpan Perubahan' : 'Simpan Vendor'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
