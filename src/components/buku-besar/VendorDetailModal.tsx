'use client';

import React, { useState } from 'react';
import {
  Building2,
  Calendar,
  CreditCard,
  Edit3,
  FileText,
  History,
  Landmark,
  Mail,
  MapPin,
  Phone,
  Receipt,
  User,
  Users,
  X,
} from 'lucide-react';
import { VendorDetailData, formatRupiah, getInitials } from './vendorTypes';

interface VendorDetailModalProps {
  isOpen: boolean;
  loading: boolean;
  detail: VendorDetailData | null;
  canManage: boolean;
  onClose: () => void;
  onEdit: (vendor: VendorDetailData) => void;
}

export function VendorDetailModal({
  isOpen,
  loading,
  detail,
  canManage,
  onClose,
  onEdit,
}: VendorDetailModalProps) {
  const [activeTab, setActiveTab] = useState<'info' | 'history'>('info');

  if (!isOpen) return null;

  const statusBadge = (status: string) => {
    const s = (status || 'AKTIF').toUpperCase();
    if (s === 'NON-AKTIF') {
      return 'bg-rose-100 text-rose-700 border-rose-200';
    }
    if (s === 'MENUNGGU') {
      return 'bg-amber-100 text-amber-700 border-amber-200';
    }
    return 'bg-emerald-100 text-emerald-700 border-emerald-200';
  };

  const totalTxAmount = detail?.histori_transaksi
    ? detail.histori_transaksi.reduce((acc, r) => acc + Number(r.total_debit || 0), 0)
    : Number(detail?.total_transaksi || 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Breadcrumb Bar */}
        <div className="px-5 py-3 bg-white border-b border-slate-200 flex items-center justify-between">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <span>Buku Besar</span>
            <span>/</span>
            <span>Master Vendor</span>
            <span>/</span>
            <span className="text-slate-900">Detail Vendor</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
            aria-label="Tutup detail vendor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading || !detail ? (
          <div className="p-12 text-center text-xs text-slate-500">Memuat detail vendor...</div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
            {/* Hero Profile Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-xl bg-[#3B1F3D] text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                    {getInitials(detail.nama_vendor)}
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-slate-900">{detail.nama_vendor}</h3>
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${statusBadge(
                          detail.status
                        )}`}
                      >
                        {detail.status || (detail.is_active ? 'AKTIF' : 'NON-AKTIF')}
                      </span>
                      {detail.kategori && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {detail.kategori}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      <span className="font-mono font-bold text-slate-700">{detail.kode_vendor}</span>
                      {detail.created_at && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          Bergabung {new Date(detail.created_at).toLocaleDateString('id-ID')}
                        </span>
                      )}
                      {detail.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="w-3 h-3" />
                          {detail.email}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* 2 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Total Transaksi Jurnal
                  </div>
                  <div className="text-lg font-extrabold text-slate-900 mt-0.5">
                    {formatRupiah(totalTxAmount)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {detail.histori_transaksi?.length || 0} transaksi tercatat
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                  <div className="text-[10px] font-bold text-amber-700 uppercase tracking-wider">
                    Batas Hutang (Credit Limit)
                  </div>
                  <div className="text-lg font-extrabold text-amber-900 mt-0.5">
                    {formatRupiah(detail.batas_hutang)}
                  </div>
                  <div className="text-[11px] text-amber-700">
                    Syarat: {detail.syarat_pembayaran || '-'} · {detail.mata_uang || 'IDR'}
                  </div>
                </div>
              </div>

              {/* Tabs */}
              <div className="flex items-center gap-2 border-b border-slate-200 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('info')}
                  className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    activeTab === 'info'
                      ? 'border-[#3B1F3D] text-[#3B1F3D]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Informasi Umum</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    activeTab === 'history'
                      ? 'border-[#3B1F3D] text-[#3B1F3D]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Histori Transaksi ({detail.histori_transaksi?.length || 0})</span>
                </button>
              </div>
            </div>

            {activeTab === 'info' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Kontak & Alamat */}
                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                  <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-100">
                    <Building2 className="w-4 h-4 text-[#3B1F3D]" />
                    <span>Kontak &amp; Alamat</span>
                  </h4>
                  <InfoRow icon={<FileText className="w-3.5 h-3.5" />} label="ID Vendor" value={detail.kode_vendor} />
                  <InfoRow icon={<Building2 className="w-3.5 h-3.5" />} label="Nama Resmi" value={detail.nama_vendor} />
                  <InfoRow icon={<User className="w-3.5 h-3.5" />} label="Nama Kontak" value={detail.nama_kontak || '-'} />
                  <InfoRow icon={<Phone className="w-3.5 h-3.5" />} label="No. Telepon" value={detail.no_hp || '-'} />
                  <InfoRow icon={<Mail className="w-3.5 h-3.5" />} label="Email" value={detail.email || '-'} />
                  <InfoRow
                    icon={<MapPin className="w-3.5 h-3.5" />}
                    label="Alamat"
                    value={[detail.alamat, detail.kota].filter(Boolean).join(', ') || '-'}
                  />
                </div>

                {/* Perpajakan */}
                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                  <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-100">
                    <Receipt className="w-4 h-4 text-[#3B1F3D]" />
                    <span>Perpajakan</span>
                  </h4>
                  <InfoRow label="NPWP" value={detail.npwp || '-'} mono />
                  <InfoRow label="Nama Sesuai NPWP" value={detail.nama_npwp || '-'} />
                  <InfoRow label="Tipe PPN" value={detail.tipe_ppn || '-'} />
                  <InfoRow label="Default PPh" value={detail.default_pph || '-'} />
                  <InfoRow label="Alamat Faktur Pajak" value={detail.alamat_faktur_pajak || '-'} />
                </div>

                {/* Pengaturan Akuntansi */}
                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                  <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-100">
                    <CreditCard className="w-4 h-4 text-[#3B1F3D]" />
                    <span>Pengaturan Akuntansi</span>
                  </h4>
                  <InfoRow label="Kategori Vendor" value={detail.kategori || '-'} />
                  <InfoRow label="Tipe Vendor" value={detail.tipe_vendor || '-'} />
                  <InfoRow label="Syarat Pembayaran" value={detail.syarat_pembayaran || '-'} />
                  <InfoRow label="Mata Uang" value={detail.mata_uang || 'IDR'} />
                  <InfoRow
                    label="Akun Hutang Default"
                    value={
                      detail.akun_hutang_kode
                        ? `${detail.akun_hutang_kode} — ${detail.akun_hutang_nama}`
                        : '-'
                    }
                  />
                  <InfoRow label="Batas Hutang (Credit Limit)" value={formatRupiah(detail.batas_hutang)} />
                </div>

                {/* Rekening Bank */}
                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                  <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-100">
                    <Landmark className="w-4 h-4 text-[#3B1F3D]" />
                    <span>Rekening Bank</span>
                  </h4>
                  <InfoRow label="Bank" value={detail.nama_bank || '-'} />
                  <InfoRow label="Nomor Rekening" value={detail.no_rekening || '-'} mono />
                  <InfoRow label="Atas Nama" value={detail.atas_nama_rekening || '-'} />
                  {detail.catatan && (
                    <div className="pt-2 border-t border-slate-100">
                      <div className="text-[11px] font-bold text-slate-400">Catatan Tambahan</div>
                      <p className="text-slate-700 mt-0.5 whitespace-pre-line">{detail.catatan}</p>
                    </div>
                  )}
                </div>

                {/* Daftar Kontak PIC */}
                {Array.isArray(detail.pic_list) && detail.pic_list.length > 0 && (
                  <div className="md:col-span-2 bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-100">
                      <Users className="w-4 h-4 text-[#3B1F3D]" />
                      <span>Daftar Kontak PIC ({detail.pic_list.length})</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {detail.pic_list.map((pic, i) => (
                        <div key={i} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="font-bold text-slate-900">{pic.nama || '-'}</div>
                          <div className="text-[11px] text-slate-500">{pic.jabatan || 'PIC'}</div>
                          <div className="text-[11px] text-slate-600 mt-1 space-y-0.5">
                            {pic.no_hp && <div>HP/WA: {pic.no_hp}</div>}
                            {pic.email && <div>Email: {pic.email}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                        <th className="py-2.5 px-3">Tanggal</th>
                        <th className="py-2.5 px-3">No. Referensi</th>
                        <th className="py-2.5 px-3">Satelit</th>
                        <th className="py-2.5 px-3">Deskripsi</th>
                        <th className="py-2.5 px-3 text-right">Nominal</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {!detail.histori_transaksi || detail.histori_transaksi.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            Belum ada transaksi jurnal yang terhubung ke vendor ini.
                          </td>
                        </tr>
                      ) : (
                        detail.histori_transaksi.map((row) => (
                          <tr key={row.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                              {new Date(row.tanggal_transaksi).toLocaleDateString('id-ID')}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-[#3B1F3D]">
                              {row.no_referensi}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">{row.nama_satelit || '-'}</td>
                            <td className="py-2.5 px-3 text-slate-800">{row.deskripsi_umum}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                              {formatRupiah(row.total_debit)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                                {row.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-400">
            {detail?.updated_at
              ? `Terakhir diperbarui: ${new Date(detail.updated_at).toLocaleDateString('id-ID')}`
              : 'Master Vendor GSJA'}
          </div>
          <div className="flex items-center gap-2">
            {canManage && detail && (
              <button
                type="button"
                onClick={() => onEdit(detail)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Data Vendor</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 font-bold cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function InfoRow({
  icon,
  label,
  value,
  mono,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-1 py-1 border-b border-slate-50 last:border-0">
      <span className="text-[11px] text-slate-500 inline-flex items-center gap-1.5 shrink-0">
        {icon}
        <span>{label}</span>
      </span>
      <span className={`text-right font-semibold text-slate-800 ${mono ? 'font-mono' : ''}`}>
        {value}
      </span>
    </div>
  );
}
