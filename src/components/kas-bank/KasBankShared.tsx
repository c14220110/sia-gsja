'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SubmitOverlay } from '@/components/ui/SubmitOverlay';
import { AlertModal } from '@/components/ui/AlertModal';

export interface CoaOption {
  id: number;
  kode_akun: string;
  nama_akun: string;
  induk_akun_id: number | null;
  grup_laporan: string;
  tipe_akun: string;
  saldo_normal: string;
  is_active: boolean;
}

export interface SatelitOption {
  id: number;
  nama_satelit: string;
  kode_satelit?: string;
}

export interface DepartemenOption {
  id: number;
  nama_departemen: string;
}

export interface KomisiOption {
  id: number;
  nama_komisi: string;
  satelit_id: number;
}

export interface KegiatanOption {
  id: number;
  nama_kegiatan?: string;
  judul?: string;
  satelit_id?: number;
  komisi_id?: number;
  status_kegiatan?: string;
}

export interface KasBankRincianBarisUI {
  coa_id: number | '';
  kode_akun?: string;
  nama_akun?: string;
  satelit_id: number | '';
  departemen_id: number | '';
  komisi_id: number | '';
  kegiatan_id: number | '';
  nominal: number | '';
  keterangan_baris: string;
}

export interface KasBankTransaksiItem {
  id: number;
  nomor_dokumen: string;
  jenis: 'PEMBAYARAN' | 'PENERIMAAN' | 'TRANSFER';
  tanggal_transaksi: string;
  akun_kas_coa_id: number;
  akun_tujuan_coa_id: number | null;
  satelit_id: number | null;
  pihak_terkait: string | null;
  keterangan: string | null;
  rincian_baris: Array<{
    coa_id: number;
    kode_akun?: string;
    nama_akun?: string;
    satelit_id?: number | null;
    departemen_id?: number | null;
    komisi_id?: number | null;
    kegiatan_id?: number | null;
    nominal: number;
    keterangan_baris?: string | null;
  }>;
  total_nominal: number;
  status: 'Draft' | 'Posted' | 'Void';
  jurnal_id: number | null;
  is_reconciled: boolean;
  reconciled_at: string | null;
  reconciled_by: number | null;
  created_by: number | null;
  created_at: string;
  akun_kas_kode?: string;
  akun_kas_nama?: string;
  akun_tujuan_kode?: string | null;
  akun_tujuan_nama?: string | null;
  nama_satelit?: string | null;
  jurnal_nomor_referensi?: string | null;
  created_by_name?: string | null;
  reconciled_by_name?: string | null;
}

export interface KasBankMasterData {
  allCoas: CoaOption[];
  kasBankCoas: CoaOption[];
  satelitList: SatelitOption[];
  departemenList: DepartemenOption[];
  komisiList: KomisiOption[];
  kegiatanList: KegiatanOption[];
  canManage: boolean;
}

export function formatRupiah(value: number | string | null | undefined): string {
  const num = Number(value || 0);
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number.isNaN(num) ? 0 : num);
}

export function formatTanggalId(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const clean = String(dateStr).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return new Date(dateStr).toLocaleDateString('id-ID');
}

export function isKasBankCoa(coa: CoaOption): boolean {
  if (!coa.is_active || coa.tipe_akun !== 'Detail') return false;
  if (coa.grup_laporan !== 'Neraca' || coa.saldo_normal !== 'Debit') return false;
  const k = (coa.kode_akun || '').trim();
  if (k === '11198' || k === '11199') return false;
  if (/ayat silang/i.test(coa.nama_akun || '')) return false;
  return k.startsWith('111') || k.startsWith('112');
}

export async function fetchKasBankMasterData(): Promise<KasBankMasterData> {
  const [coaRes, satRes, depRes, komRes, kegRes, meRes] = await Promise.all([
    fetch('/api/buku-besar/coa').then((r) => r.json()).catch(() => ({ success: false, data: [] })),
    fetch('/api/options?type=satelit').then((r) => r.json()).catch(() => ({ success: false, data: [] })),
    fetch('/api/options?type=departemen').then((r) => r.json()).catch(() => ({ success: false, data: [] })),
    fetch('/api/options?type=komisi').then((r) => r.json()).catch(() => ({ success: false, data: [] })),
    fetch('/api/kegiatan?tanggal=All&limit=1000').then((r) => r.json()).catch(() => ({ success: false, data: [] })),
    fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);

  const rawCoas: CoaOption[] = coaRes?.success && Array.isArray(coaRes.data) ? coaRes.data : [];
  const activeDetailCoas = rawCoas.filter((c) => c.tipe_akun === 'Detail' && c.is_active);
  const kasBankCoas = activeDetailCoas.filter(isKasBankCoa);

  const rawKegiatan: KegiatanOption[] = kegRes?.success && Array.isArray(kegRes.data) ? kegRes.data : [];
  const allowedStatuses = ['Akan Datang', 'Ongoing', 'Menunggu LPJ', 'Draft'];
  const kegiatanList = rawKegiatan.filter(
    (k) =>
      !['Selesai', 'Dibatalkan'].includes(k.status_kegiatan || '') &&
      allowedStatuses.some(
        (s) => k.status_kegiatan?.includes(s) || s.includes(k.status_kegiatan || '')
      )
  );

  const permissions: string[] = Array.isArray(meRes?.permissions) ? meRes.permissions : [];
  const canManage = Boolean(meRes?.is_super_admin) || permissions.includes('buku_besar_manage');

  return {
    allCoas: activeDetailCoas,
    kasBankCoas,
    satelitList: satRes?.success && Array.isArray(satRes.data) ? satRes.data : [],
    departemenList: depRes?.success && Array.isArray(depRes.data) ? depRes.data : [],
    komisiList: komRes?.success && Array.isArray(komRes.data) ? komRes.data : [],
    kegiatanList,
    canManage,
  };
}

const KAS_BANK_TABS = [
  { href: '/kas-bank/pembayaran', label: 'Pembayaran', icon: 'outbound' },
  { href: '/kas-bank/penerimaan', label: 'Penerimaan', icon: 'move_to_inbox' },
  { href: '/kas-bank/transfer', label: 'Transfer Bank', icon: 'swap_horiz' },
  { href: '/kas-bank/rekonsiliasi', label: 'Rekonsiliasi Bank', icon: 'fact_check' },
];

export function KasBankNavTabs() {
  const pathname = usePathname();
  return (
    <div className="w-full overflow-x-auto pb-1">
      <div className="inline-flex min-w-full sm:min-w-0 gap-2 p-1.5 bg-white border border-slate-200 rounded-xl shadow-sm">
        {KAS_BANK_TABS.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap transition-colors ${
                active
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="material-icons-round text-[18px]">{tab.icon}</span>
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function KasBankStatusBadge({
  status,
  isReconciled,
}: {
  status: 'Draft' | 'Posted' | 'Void';
  isReconciled?: boolean;
}) {
  const statusStyles: Record<'Draft' | 'Posted' | 'Void', string> = {
    Draft: 'bg-amber-100 text-amber-800 border-amber-200',
    Posted: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    Void: 'bg-rose-100 text-rose-700 border-rose-200',
  };

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide border ${statusStyles[status]}`}
      >
        {status}
      </span>
      {isReconciled && status === 'Posted' && (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-700 border border-sky-200 inline-flex items-center gap-1">
          <span className="material-icons-round text-[12px]">verified</span>
          Rekonsiliasi
        </span>
      )}
    </div>
  );
}

export interface KasBankFilterState {
  search: string;
  status: string;
  akun_kas_coa_id: string;
  satelit_id: string;
  start_date: string;
  end_date: string;
}

export function KasBankFilterBar({
  filters,
  onChange,
  onReset,
  kasBankCoas,
  satelitList,
}: {
  filters: KasBankFilterState;
  onChange: (next: KasBankFilterState) => void;
  onReset: () => void;
  kasBankCoas: CoaOption[];
  satelitList: SatelitOption[];
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
        <div className="lg:col-span-2 flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Cari Dokumen / Pihak / Keterangan
          </label>
          <div className="relative">
            <span className="material-icons-round text-slate-400 text-[18px] absolute left-3 top-1/2 -translate-y-1/2">
              search
            </span>
            <input
              type="text"
              value={filters.search}
              onChange={(e) => onChange({ ...filters, search: e.target.value })}
              placeholder="No. dokumen, penerima/penyetor..."
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Akun Kas/Bank
          </label>
          <select
            value={filters.akun_kas_coa_id}
            onChange={(e) => onChange({ ...filters, akun_kas_coa_id: e.target.value })}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
          >
            <option value="">Semua Akun</option>
            {kasBankCoas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.kode_akun} - {c.nama_akun}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Satelit
          </label>
          <select
            value={filters.satelit_id}
            onChange={(e) => onChange({ ...filters, satelit_id: e.target.value })}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
          >
            <option value="">Semua Satelit</option>
            {satelitList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nama_satelit}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Status
          </label>
          <select
            value={filters.status}
            onChange={(e) => onChange({ ...filters, status: e.target.value })}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
          >
            <option value="">Semua Status</option>
            <option value="Draft">Draft</option>
            <option value="Posted">Posted</option>
            <option value="Void">Void</option>
          </select>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onReset}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
          >
            <span className="material-icons-round text-[16px]">restart_alt</span>
            Reset
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3 pt-3 border-t border-slate-100">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Dari Tanggal
          </label>
          <input
            type="date"
            value={filters.start_date}
            onChange={(e) => onChange({ ...filters, start_date: e.target.value })}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Sampai Tanggal
          </label>
          <input
            type="date"
            value={filters.end_date}
            onChange={(e) => onChange({ ...filters, end_date: e.target.value })}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
          />
        </div>
      </div>
    </div>
  );
}

export function KasBankDetailModal({
  item,
  onClose,
  canManage,
  onPost,
  onVoid,
  onEdit,
  onDelete,
}: {
  item: KasBankTransaksiItem | null;
  onClose: () => void;
  canManage: boolean;
  onPost?: (item: KasBankTransaksiItem) => void;
  onVoid?: (item: KasBankTransaksiItem) => void;
  onEdit?: (item: KasBankTransaksiItem) => void;
  onDelete?: (item: KasBankTransaksiItem) => void;
}) {
  if (!item) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="flex justify-between items-start p-5 border-b border-slate-100 gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">{item.nomor_dokumen}</h2>
              <KasBankStatusBadge status={item.status} isReconciled={item.is_reconciled} />
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {item.jenis} • Tanggal {formatTanggalId(item.tanggal_transaksi)}
              {item.nama_satelit ? ` • ${item.nama_satelit}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-400 shrink-0"
          >
            <span className="material-icons-round text-[20px]">close</span>
          </button>
        </div>

        <div className="p-5 overflow-y-auto bg-slate-50 flex-1 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white p-4 rounded-xl border border-slate-200">
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase">
                {item.jenis === 'TRANSFER' ? 'Akun Asal (Kredit)' : 'Akun Kas / Bank'}
              </div>
              <div className="text-sm font-bold text-slate-800 mt-0.5">
                {item.akun_kas_kode} - {item.akun_kas_nama}
              </div>
            </div>
            {item.jenis === 'TRANSFER' ? (
              <div>
                <div className="text-[11px] font-bold text-slate-400 uppercase">Akun Tujuan (Debit)</div>
                <div className="text-sm font-bold text-slate-800 mt-0.5">
                  {item.akun_tujuan_kode} - {item.akun_tujuan_nama}
                </div>
              </div>
            ) : (
              <div>
                <div className="text-[11px] font-bold text-slate-400 uppercase">
                  {item.jenis === 'PEMBAYARAN' ? 'Penerima / Vendor' : 'Penyetor / Sumber'}
                </div>
                <div className="text-sm font-semibold text-slate-800 mt-0.5">
                  {item.pihak_terkait || '-'}
                </div>
              </div>
            )}
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase">No. Jurnal Buku Besar</div>
              <div className="text-sm font-semibold text-indigo-700 mt-0.5">
                {item.jurnal_nomor_referensi || '-'}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase">Total Nominal</div>
              <div className="text-base font-black text-slate-900 mt-0.5">
                {formatRupiah(item.total_nominal)}
              </div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-[11px] font-bold text-slate-400 uppercase">Keterangan</div>
              <div className="text-sm text-slate-700 mt-0.5">{item.keterangan || '-'}</div>
            </div>
          </div>

          {item.jenis !== 'TRANSFER' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 bg-slate-100/80 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase tracking-wider">
                Rincian Baris ({item.rincian_baris?.length || 0} baris)
              </div>
              <div className="w-full overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase">
                      <th className="p-3 w-10 text-center">#</th>
                      <th className="p-3">Akun COA</th>
                      <th className="p-3">Keterangan Baris</th>
                      <th className="p-3 text-right">Nominal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(item.rincian_baris || []).map((row, idx) => (
                      <tr key={idx} className="border-b border-slate-100 text-sm">
                        <td className="p-3 text-center text-slate-400 text-xs">{idx + 1}</td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-800">{row.nama_akun || `COA #${row.coa_id}`}</div>
                          <div className="text-xs text-slate-500">{row.kode_akun || ''}</div>
                        </td>
                        <td className="p-3 text-slate-600">{row.keterangan_baris || '-'}</td>
                        <td className="p-3 text-right font-bold text-slate-800">
                          {formatRupiah(row.nominal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-200 bg-white flex flex-wrap justify-between items-center gap-2">
          <div className="text-xs text-slate-500">
            Dibuat oleh: <span className="font-semibold text-slate-700">{item.created_by_name || '-'}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {canManage && item.status === 'Draft' && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(item)}
                className="px-3.5 py-2 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 text-xs font-bold"
              >
                Edit Draft
              </button>
            )}
            {canManage && item.status === 'Draft' && onPost && (
              <button
                type="button"
                onClick={() => onPost(item)}
                className="px-3.5 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-bold"
              >
                Posting Jurnal
              </button>
            )}
            {canManage && item.status === 'Draft' && onDelete && (
              <button
                type="button"
                onClick={() => onDelete(item)}
                className="px-3.5 py-2 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-bold"
              >
                Hapus Draft
              </button>
            )}
            {canManage && item.status === 'Posted' && !item.is_reconciled && onVoid && (
              <button
                type="button"
                onClick={() => onVoid(item)}
                className="px-3.5 py-2 rounded-lg bg-rose-600 text-white hover:bg-rose-700 text-xs font-bold"
              >
                Void Transaksi
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function KasBankVoidModal({
  item,
  onClose,
  onConfirm,
}: {
  item: KasBankTransaksiItem | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  if (!item) return null;
  return <KasBankVoidModalContent key={item.id} item={item} onClose={onClose} onConfirm={onConfirm} />;
}

function KasBankVoidModalContent({
  item,
  onClose,
  onConfirm,
}: {
  item: KasBankTransaksiItem;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
            <span className="material-icons-round text-[22px]">warning_amber</span>
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">Void Transaksi {item.nomor_dokumen}</h3>
            <p className="text-xs text-slate-500 mt-1">
              Tindakan ini akan membatalkan transaksi sebesar{' '}
              <span className="font-bold text-slate-800">{formatRupiah(item.total_nominal)}</span> dan
              otomatis membuat Jurnal Pembalik di Buku Besar.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-slate-600">Alasan Pembatalan (Opsional)</label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="Misal: Salah pilih rekening / nominal keliru..."
            className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-rose-400"
          />
        </div>

        <div className="flex gap-2 justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => onConfirm(reason)}
            className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
          >
            Ya, Void &amp; Balik Jurnal
          </button>
        </div>
      </div>
    </div>
  );
}

interface TransactionWorkspaceConfig {
  jenis: 'PEMBAYARAN' | 'PENERIMAAN';
  title: string;
  subtitle: string;
  badgeText: string;
  badgeClasses: string;
  kasLabel: string;
  pihakLabel: string;
  pihakPlaceholder: string;
  rincianTitle: string;
  newButtonLabel: string;
  accentBg: string;
  emptyText: string;
}

const WORKSPACE_CONFIG: Record<'PEMBAYARAN' | 'PENERIMAAN', TransactionWorkspaceConfig> = {
  PEMBAYARAN: {
    jenis: 'PEMBAYARAN',
    title: 'Pembayaran Kas & Bank',
    subtitle: 'Catat pengeluaran dana dari akun Kas/Bank ke satu atau lebih akun beban, aset, atau hutang.',
    badgeText: 'KAS KELUAR',
    badgeClasses: 'bg-rose-100 text-rose-700 border-rose-200',
    kasLabel: 'Akun Kas / Bank Sumber (Kredit)',
    pihakLabel: 'Dibayarkan Kepada / Vendor',
    pihakPlaceholder: 'Misal: PLN, Toko ATK Sejahtera, Vendor Sound...',
    rincianTitle: 'Rincian Pengeluaran (Debit)',
    newButtonLabel: 'Buat Pembayaran',
    accentBg: 'bg-rose-600 hover:bg-rose-700',
    emptyText: 'Belum ada transaksi pembayaran kas & bank.',
  },
  PENERIMAAN: {
    jenis: 'PENERIMAAN',
    title: 'Penerimaan Kas & Bank',
    subtitle: 'Catat pemasukan dana ke akun Kas/Bank dari persembahan, perpuluhan, donasi, atau piutang.',
    badgeText: 'KAS MASUK',
    badgeClasses: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    kasLabel: 'Akun Kas / Bank Tujuan (Debit)',
    pihakLabel: 'Diterima Dari / Penyetor',
    pihakPlaceholder: 'Misal: Jemaat Ibadah Raya 1, Donatur, Bank Bunga...',
    rincianTitle: 'Rincian Penerimaan (Kredit)',
    newButtonLabel: 'Buat Penerimaan',
    accentBg: 'bg-emerald-600 hover:bg-emerald-700',
    emptyText: 'Belum ada transaksi penerimaan kas & bank.',
  },
};

const EMPTY_FILTER: KasBankFilterState = {
  search: '',
  status: '',
  akun_kas_coa_id: '',
  satelit_id: '',
  start_date: '',
  end_date: '',
};

const createEmptyLine = (): KasBankRincianBarisUI => ({
  coa_id: '',
  satelit_id: '',
  departemen_id: '',
  komisi_id: '',
  kegiatan_id: '',
  nominal: '',
  keterangan_baris: '',
});

export function KasBankTransactionWorkspace({
  jenis,
}: {
  jenis: 'PEMBAYARAN' | 'PENERIMAAN';
}) {
  const cfg = WORKSPACE_CONFIG[jenis];

  const [master, setMaster] = useState<KasBankMasterData>({
    allCoas: [],
    kasBankCoas: [],
    satelitList: [],
    departemenList: [],
    komisiList: [],
    kegiatanList: [],
    canManage: false,
  });

  const [items, setItems] = useState<KasBankTransaksiItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const limit = 20;
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<KasBankFilterState>(EMPTY_FILTER);

  // Modal & Form states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [tanggalTransaksi, setTanggalTransaksi] = useState(() => new Date().toISOString().slice(0, 10));
  const [akunKasCoaId, setAkunKasCoaId] = useState<string>('');
  const [satelitId, setSatelitId] = useState<string>('');
  const [pihakTerkait, setPihakTerkait] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [lines, setLines] = useState<KasBankRincianBarisUI[]>([createEmptyLine()]);

  const [detailItem, setDetailItem] = useState<KasBankTransaksiItem | null>(null);
  const [voidItem, setVoidItem] = useState<KasBankTransaksiItem | null>(null);
  const [submitState, setSubmitState] = useState<{
    status: 'idle' | 'loading' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    variant: 'primary' | 'danger';
    confirmText: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    variant: 'primary',
    confirmText: 'Konfirmasi',
    onConfirm: () => {},
  });

  useEffect(() => {
    let active = true;
    fetchKasBankMasterData().then((data) => {
      if (active) setMaster(data);
    });
    return () => {
      active = false;
    };
  }, []);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        jenis,
        limit: String(limit),
        offset: String(offset),
      });
      if (filters.search.trim()) qs.set('search', filters.search.trim());
      if (filters.status) qs.set('status', filters.status);
      if (filters.akun_kas_coa_id) qs.set('akun_kas_coa_id', filters.akun_kas_coa_id);
      if (filters.satelit_id) qs.set('satelit_id', filters.satelit_id);
      if (filters.start_date) qs.set('start_date', filters.start_date);
      if (filters.end_date) qs.set('end_date', filters.end_date);

      const res = await fetch(`/api/kas-bank/transaksi?${qs.toString()}`);
      const json = await res.json();
      if (json.success) {
        setItems(json.data || []);
        setTotal(json.meta?.total ?? 0);
      }
    } catch (e) {
      console.error('[KasBankWorkspace] fetch error:', e);
    } finally {
      setLoading(false);
    }
  }, [jenis, filters, offset]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (active) await loadTransactions();
    };
    run();
    return () => {
      active = false;
    };
  }, [loadTransactions]);

  const counterpartyCoas = useMemo(() => {
    const selectedKas = Number(akunKasCoaId);
    const list = master.allCoas.filter((c) => c.id !== selectedKas);
    return list.sort((a, b) => a.kode_akun.localeCompare(b.kode_akun));
  }, [master.allCoas, akunKasCoaId]);

  const formTotal = useMemo(() => {
    return lines.reduce((sum, l) => sum + (Number(l.nominal) || 0), 0);
  }, [lines]);

  const pageSummary = useMemo(() => {
    let postedTotal = 0;
    let draftCount = 0;
    let postedCount = 0;
    for (const item of items) {
      if (item.status === 'Posted') {
        postedCount++;
        postedTotal += Number(item.total_nominal || 0);
      } else if (item.status === 'Draft') {
        draftCount++;
      }
    }
    return { postedTotal, draftCount, postedCount };
  }, [items]);

  const openCreateForm = () => {
    setEditingId(null);
    setTanggalTransaksi(new Date().toISOString().slice(0, 10));
    setAkunKasCoaId(master.kasBankCoas[0] ? String(master.kasBankCoas[0].id) : '');
    setSatelitId('');
    setPihakTerkait('');
    setKeterangan('');
    setLines([createEmptyLine()]);
    setIsFormOpen(true);
  };

  const openEditForm = (item: KasBankTransaksiItem) => {
    setDetailItem(null);
    setEditingId(item.id);
    setTanggalTransaksi(String(item.tanggal_transaksi).slice(0, 10));
    setAkunKasCoaId(String(item.akun_kas_coa_id));
    setSatelitId(item.satelit_id ? String(item.satelit_id) : '');
    setPihakTerkait(item.pihak_terkait || '');
    setKeterangan(item.keterangan || '');
    setLines(
      (item.rincian_baris || []).length > 0
        ? item.rincian_baris.map((r) => ({
            coa_id: r.coa_id,
            satelit_id: r.satelit_id || '',
            departemen_id: r.departemen_id || '',
            komisi_id: r.komisi_id || '',
            kegiatan_id: r.kegiatan_id || '',
            nominal: r.nominal,
            keterangan_baris: r.keterangan_baris || '',
          }))
        : [createEmptyLine()]
    );
    setIsFormOpen(true);
  };

  const updateLine = (idx: number, field: keyof KasBankRincianBarisUI, value: string | number) => {
    setLines((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: value };
      return next;
    });
  };

  const handleSave = async (targetStatus: 'Draft' | 'Posted') => {
    if (!akunKasCoaId) {
      setSubmitState({ status: 'error', message: 'Akun Kas/Bank wajib dipilih.' });
      return;
    }
    if (lines.length === 0) {
      setSubmitState({ status: 'error', message: 'Minimal harus ada 1 baris rincian.' });
      return;
    }
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].coa_id) {
        setSubmitState({ status: 'error', message: `Baris ke-${i + 1}: Akun COA wajib dipilih.` });
        return;
      }
      if (!lines[i].nominal || Number(lines[i].nominal) <= 0) {
        setSubmitState({ status: 'error', message: `Baris ke-${i + 1}: Nominal harus lebih dari 0.` });
        return;
      }
    }

    setSubmitState({
      status: 'loading',
      message: targetStatus === 'Posted' ? 'Menyimpan & memposting ke Jurnal...' : 'Menyimpan Draft...',
    });

    try {
      const payload = {
        ...(editingId ? { id: editingId } : {}),
        jenis,
        tanggal_transaksi: tanggalTransaksi,
        akun_kas_coa_id: Number(akunKasCoaId),
        satelit_id: satelitId ? Number(satelitId) : null,
        pihak_terkait: pihakTerkait.trim() || null,
        keterangan: keterangan.trim() || null,
        status: targetStatus,
        rincian_baris: lines.map((l) => ({
          coa_id: Number(l.coa_id),
          satelit_id: satelitId ? Number(satelitId) : null,
          departemen_id: l.departemen_id ? Number(l.departemen_id) : null,
          komisi_id: l.komisi_id ? Number(l.komisi_id) : null,
          kegiatan_id: l.kegiatan_id ? Number(l.kegiatan_id) : null,
          nominal: Number(l.nominal),
          keterangan_baris: l.keterangan_baris.trim() || null,
        })),
      };

      const res = await fetch('/api/kas-bank/transaksi', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setIsFormOpen(false);
        setSubmitState({ status: 'success', message: json.message || 'Berhasil disimpan' });
        await loadTransactions();
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal menyimpan transaksi' });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Terjadi kesalahan jaringan' });
    }
  };

  const handlePostDraft = (item: KasBankTransaksiItem) => {
    setAlertModal({
      isOpen: true,
      title: `Posting ${item.nomor_dokumen}`,
      message: `Posting transaksi sebesar ${formatRupiah(item.total_nominal)} ke Buku Besar Jurnal? Setelah diposting, transaksi tidak bisa diedit dan hanya bisa dibatalkan melalui Void.`,
      variant: 'primary',
      confirmText: 'Ya, Posting',
      onConfirm: async () => {
        setAlertModal((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Memposting transaksi ke Jurnal...' });
        try {
          const res = await fetch(`/api/kas-bank/transaksi/${item.id}/post`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'post' }),
          });
          const json = await res.json();
          if (json.success) {
            setDetailItem(null);
            setSubmitState({ status: 'success', message: json.message });
            await loadTransactions();
          } else {
            setSubmitState({ status: 'error', message: json.message || 'Gagal memposting transaksi' });
          }
        } catch {
          setSubmitState({ status: 'error', message: 'Kesalahan jaringan' });
        }
      },
    });
  };

  const handleDeleteDraft = (item: KasBankTransaksiItem) => {
    setAlertModal({
      isOpen: true,
      title: `Hapus Draft ${item.nomor_dokumen}`,
      message: 'Draft ini akan dihapus permanen. Lanjutkan?',
      variant: 'danger',
      confirmText: 'Hapus Draft',
      onConfirm: async () => {
        setAlertModal((p) => ({ ...p, isOpen: false }));
        setSubmitState({ status: 'loading', message: 'Menghapus draft...' });
        try {
          const res = await fetch(`/api/kas-bank/transaksi?id=${item.id}`, { method: 'DELETE' });
          const json = await res.json();
          if (json.success) {
            setDetailItem(null);
            setSubmitState({ status: 'success', message: json.message });
            await loadTransactions();
          } else {
            setSubmitState({ status: 'error', message: json.message || 'Gagal menghapus draft' });
          }
        } catch {
          setSubmitState({ status: 'error', message: 'Kesalahan jaringan' });
        }
      },
    });
  };

  const handleConfirmVoid = async (reason: string) => {
    if (!voidItem) return;
    const target = voidItem;
    setVoidItem(null);
    setSubmitState({ status: 'loading', message: 'Memproses Void & Jurnal Pembalik...' });
    try {
      const res = await fetch(`/api/kas-bank/transaksi/${target.id}/post`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'void', reason }),
      });
      const json = await res.json();
      if (json.success) {
        setDetailItem(null);
        setSubmitState({ status: 'success', message: json.message });
        await loadTransactions();
      } else {
        setSubmitState({ status: 'error', message: json.message || 'Gagal melakukan Void' });
      }
    } catch {
      setSubmitState({ status: 'error', message: 'Kesalahan jaringan' });
    }
  };

  return (
    <div className="w-full max-w-[1280px] mx-auto flex flex-col gap-5 pb-20">
      <SubmitOverlay
        status={submitState.status}
        message={submitState.message}
        onClose={() => setSubmitState({ status: 'idle', message: '' })}
      />
      <AlertModal
        isOpen={alertModal.isOpen}
        title={alertModal.title}
        message={alertModal.message}
        variant={alertModal.variant}
        confirmText={alertModal.confirmText}
        cancelText="Batal"
        onConfirm={alertModal.onConfirm}
        onCancel={() => setAlertModal((p) => ({ ...p, isOpen: false }))}
      />
      <KasBankDetailModal
        item={detailItem}
        onClose={() => setDetailItem(null)}
        canManage={master.canManage}
        onEdit={openEditForm}
        onPost={handlePostDraft}
        onDelete={handleDeleteDraft}
        onVoid={(item) => setVoidItem(item)}
      />
      <KasBankVoidModal
        item={voidItem}
        onClose={() => setVoidItem(null)}
        onConfirm={handleConfirmVoid}
      />

      <KasBankNavTabs />

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex flex-col gap-1.5">
          <span
            className={`px-2.5 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider border w-fit ${cfg.badgeClasses}`}
          >
            {cfg.badgeText}
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">{cfg.title}</h1>
          <p className="text-sm text-slate-500 max-w-2xl">{cfg.subtitle}</p>
        </div>

        {master.canManage && (
          <button
            type="button"
            onClick={openCreateForm}
            className={`px-4 py-2.5 rounded-xl text-white text-sm font-bold shadow-sm transition-colors flex items-center gap-2 shrink-0 ${cfg.accentBg}`}
          >
            <span className="material-icons-round text-[20px]">add</span>
            <span>{cfg.newButtonLabel}</span>
          </button>
        )}
      </div>

      {/* Summary KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Dokumen</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Nominal Posted (Halaman Ini)
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {formatRupiah(pageSummary.postedTotal)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Posted / Draft (Halaman Ini)
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            <span className="text-emerald-600">{pageSummary.postedCount}</span>
            <span className="text-slate-300 mx-2">/</span>
            <span className="text-amber-600">{pageSummary.draftCount}</span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <KasBankFilterBar
        filters={filters}
        onChange={(next) => {
          setOffset(0);
          setFilters(next);
        }}
        onReset={() => {
          setOffset(0);
          setFilters(EMPTY_FILTER);
        }}
        kasBankCoas={master.kasBankCoas}
        satelitList={master.satelitList}
      />

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-4">Tanggal &amp; No. Dokumen</th>
                <th className="p-4">Akun Kas / Bank</th>
                <th className="p-4">{jenis === 'PEMBAYARAN' ? 'Penerima' : 'Penyetor'} &amp; Keterangan</th>
                <th className="p-4">Satelit</th>
                <th className="p-4 text-right">Total Nominal</th>
                <th className="p-4 text-center">Status</th>
                <th className="p-4 text-center w-40">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400 text-sm">
                    Memuat data transaksi...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-500 text-sm">
                    {cfg.emptyText}
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50/80 transition-colors">
                    <td className="p-4">
                      <div className="text-sm font-bold text-indigo-700">{item.nomor_dokumen}</div>
                      <div className="text-xs text-slate-500">{formatTanggalId(item.tanggal_transaksi)}</div>
                      {item.jurnal_nomor_referensi && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Jurnal: {item.jurnal_nomor_referensi}
                        </div>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="text-sm font-semibold text-slate-800">{item.akun_kas_nama}</div>
                      <div className="text-xs text-slate-500">{item.akun_kas_kode}</div>
                    </td>
                    <td className="p-4 max-w-xs">
                      <div className="text-sm font-semibold text-slate-800 truncate">
                        {item.pihak_terkait || '-'}
                      </div>
                      <div className="text-xs text-slate-500 truncate" title={item.keterangan || ''}>
                        {item.keterangan || '-'}
                      </div>
                    </td>
                    <td className="p-4 text-sm text-slate-600">{item.nama_satelit || 'Pusat'}</td>
                    <td className="p-4 text-right text-sm font-black text-slate-900">
                      {formatRupiah(item.total_nominal)}
                    </td>
                    <td className="p-4 text-center">
                      <KasBankStatusBadge status={item.status} isReconciled={item.is_reconciled} />
                    </td>
                    <td className="p-4">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailItem(item)}
                          title="Lihat Detail"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                        >
                          <span className="material-icons-round text-[19px]">visibility</span>
                        </button>
                        {master.canManage && item.status === 'Draft' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditForm(item)}
                              title="Edit Draft"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50"
                            >
                              <span className="material-icons-round text-[19px]">edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePostDraft(item)}
                              title="Posting ke Jurnal"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50"
                            >
                              <span className="material-icons-round text-[19px]">check_circle</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDraft(item)}
                              title="Hapus Draft"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                            >
                              <span className="material-icons-round text-[19px]">delete_outline</span>
                            </button>
                          </>
                        )}
                        {master.canManage && item.status === 'Posted' && !item.is_reconciled && (
                          <button
                            type="button"
                            onClick={() => setVoidItem(item)}
                            title="Void Transaksi"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <span className="material-icons-round text-[19px]">block</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden flex flex-col gap-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            Memuat data transaksi...
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
            {cfg.emptyText}
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col gap-3"
            >
              <div className="flex justify-between items-start gap-2">
                <div>
                  <div className="text-sm font-bold text-indigo-700">{item.nomor_dokumen}</div>
                  <div className="text-xs text-slate-500">{formatTanggalId(item.tanggal_transaksi)}</div>
                </div>
                <KasBankStatusBadge status={item.status} isReconciled={item.is_reconciled} />
              </div>

              <div className="text-sm">
                <div className="font-semibold text-slate-800">
                  {item.akun_kas_kode} - {item.akun_kas_nama}
                </div>
                {item.pihak_terkait && (
                  <div className="text-xs text-slate-600 mt-0.5">{item.pihak_terkait}</div>
                )}
                {item.keterangan && (
                  <div className="text-xs text-slate-500 mt-0.5 line-clamp-2">{item.keterangan}</div>
                )}
              </div>

              <div className="flex justify-between items-center pt-2 border-t border-slate-100">
                <div className="text-base font-black text-slate-900">
                  {formatRupiah(item.total_nominal)}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDetailItem(item)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold"
                  >
                    Detail
                  </button>
                  {master.canManage && item.status === 'Draft' && (
                    <button
                      type="button"
                      onClick={() => handlePostDraft(item)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold"
                    >
                      Post
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      {total > limit && (
        <div className="flex justify-between items-center bg-white rounded-xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-600">
          <span>
            Menampilkan {offset + 1} - {Math.min(offset + limit, total)} dari {total}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((p) => Math.max(0, p - limit))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={offset + limit >= total}
              onClick={() => setOffset((p) => p + limit)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-hidden flex flex-col">
            <div className="flex justify-between items-center p-5 border-b border-slate-100">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                  {editingId ? `Edit Draft ${cfg.title}` : `${cfg.newButtonLabel}`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Simpan sebagai Draft terlebih dahulu atau langsung Posting ke Jurnal Umum.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-400"
              >
                <span className="material-icons-round text-[20px]">close</span>
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-5 bg-slate-50/50">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white p-4 rounded-xl border border-slate-200">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600">
                    Tanggal Transaksi <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={tanggalTransaksi}
                    onChange={(e) => setTanggalTransaksi(e.target.value)}
                    className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600">Satelit</label>
                  <select
                    value={satelitId}
                    onChange={(e) => setSatelitId(e.target.value)}
                    className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  >
                    <option value="">Pusat / Umum</option>
                    {master.satelitList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama_satelit}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1 sm:col-span-2">
                  <label className="text-xs font-bold text-slate-600">
                    {cfg.kasLabel} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={akunKasCoaId}
                    onChange={(e) => setAkunKasCoaId(e.target.value)}
                    className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  >
                    <option value="">-- Pilih Akun Kas / Bank --</option>
                    {master.kasBankCoas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.kode_akun} - {c.nama_akun}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600">{cfg.pihakLabel}</label>
                  <input
                    type="text"
                    value={pihakTerkait}
                    onChange={(e) => setPihakTerkait(e.target.value)}
                    placeholder={cfg.pihakPlaceholder}
                    className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600">Keterangan Umum</label>
                  <input
                    type="text"
                    value={keterangan}
                    onChange={(e) => setKeterangan(e.target.value)}
                    placeholder="Catatan ringkas transaksi..."
                    className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                </div>
              </div>

              {/* Lines */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="flex justify-between items-center">
                  <h3 className="text-sm font-bold text-slate-800">{cfg.rincianTitle}</h3>
                  <button
                    type="button"
                    onClick={() => setLines((p) => [...p, createEmptyLine()])}
                    className="px-3 py-1.5 rounded-lg border border-dashed border-indigo-300 text-indigo-700 hover:bg-indigo-50 text-xs font-bold flex items-center gap-1"
                  >
                    <span className="material-icons-round text-[16px]">add</span>
                    Tambah Baris
                  </button>
                </div>

                <div className="space-y-3">
                  {lines.map((row, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                    >
                      <div className="sm:col-span-5 flex flex-col gap-1 min-w-0">
                        <label className="text-[11px] font-bold text-slate-500">
                          Akun COA #{idx + 1} <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={row.coa_id}
                          onChange={(e) => updateLine(idx, 'coa_id', e.target.value)}
                          className="w-full min-w-0 h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        >
                          <option value="">-- Pilih Akun COA --</option>
                          {counterpartyCoas.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.kode_akun} - {c.nama_akun}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-3 flex flex-col gap-1">
                        <label className="text-[11px] font-bold text-slate-500">Keterangan Baris</label>
                        <input
                          type="text"
                          value={row.keterangan_baris}
                          onChange={(e) => updateLine(idx, 'keterangan_baris', e.target.value)}
                          placeholder="Detail item..."
                          className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        />
                      </div>

                      <div className="sm:col-span-3 flex flex-col gap-1">
                        <label className="text-[11px] font-bold text-slate-500">
                          Nominal (Rp) <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={row.nominal}
                          onChange={(e) => updateLine(idx, 'nominal', e.target.value)}
                          placeholder="0"
                          className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm text-right font-bold focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        />
                      </div>

                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          disabled={lines.length <= 1}
                          onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                          title="Hapus Baris"
                          className="h-9 w-9 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-40 flex items-center justify-center"
                        >
                          <span className="material-icons-round text-[18px]">delete_outline</span>
                        </button>
                      </div>

                      <div className="sm:col-span-6 flex flex-col gap-1 min-w-0">
                        <label className="text-[10px] font-semibold text-slate-400">
                          Komisi (Opsional)
                        </label>
                        <select
                          value={row.komisi_id}
                          onChange={(e) => updateLine(idx, 'komisi_id', e.target.value)}
                          className="w-full min-w-0 h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs"
                        >
                          <option value="">-- Tanpa Komisi --</option>
                          {master.komisiList
                            .filter((k) => !satelitId || k.satelit_id === Number(satelitId))
                            .map((k) => (
                              <option key={k.id} value={k.id}>
                                {k.nama_komisi}
                              </option>
                            ))}
                        </select>
                      </div>

                      <div className="sm:col-span-6 flex flex-col gap-1 min-w-0">
                        <label className="text-[10px] font-semibold text-slate-400">
                          Kegiatan (Opsional)
                        </label>
                        <select
                          value={row.kegiatan_id}
                          onChange={(e) => updateLine(idx, 'kegiatan_id', e.target.value)}
                          className="w-full min-w-0 h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs"
                        >
                          <option value="">-- Tanpa Kegiatan --</option>
                          {master.kegiatanList.map((kg) => (
                            <option key={kg.id} value={kg.id}>
                              {kg.nama_kegiatan || kg.judul}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 border-t border-slate-200 bg-white flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
              <div>
                <div className="text-xs font-bold text-slate-400 uppercase">Total {cfg.badgeText}</div>
                <div className="text-xl font-black text-slate-900">{formatRupiah(formTotal)}</div>
              </div>
              <div className="flex flex-wrap gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-bold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={submitState.status === 'loading'}
                  onClick={() => handleSave('Draft')}
                  className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs sm:text-sm font-bold"
                >
                  Simpan Draft
                </button>
                <button
                  type="button"
                  disabled={submitState.status === 'loading' || formTotal <= 0}
                  onClick={() => handleSave('Posted')}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5"
                >
                  <span className="material-icons-round text-[18px]">verified</span>
                  Simpan &amp; Posting
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
