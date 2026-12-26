'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Banknote,
  Building2,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  PackageCheck,
  RotateCcw,
  ShoppingBag,
  ShoppingCart,
  Wallet,
} from 'lucide-react';
import { useActiveSatelit } from '@/lib/activeSatelit';

interface AuthInfo {
  is_super_admin?: boolean;
  permissions?: string[];
  satelit_id?: number;
}

interface ListSummaryResponse {
  success?: boolean;
  meta?: {
    total?: number;
    summary?: Record<string, number>;
  };
}

interface StepStats {
  total: number;
  highlightLabel: string;
  highlightValue: string;
}

function formatRupiah(val: number): string {
  if (!Number.isFinite(val)) return 'Rp 0';
  return `Rp ${Math.round(val).toLocaleString('id-ID')}`;
}

export default function PembelianHubPage() {
  const { activeSatelitId } = useActiveSatelit();
  const [auth, setAuth] = useState<AuthInfo | null>(null);
  const [stats, setStats] = useState<Record<string, StepStats>>({});
  const [loadedKey, setLoadedKey] = useState<string>('');

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AuthInfo | null) => {
        if (active) setAuth(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const canMultiSatelit = Boolean(
    auth?.is_super_admin || auth?.permissions?.includes('multi_satelit_view')
  );
  const canCreate = Boolean(
    auth?.is_super_admin ||
      auth?.permissions?.includes('pembelian_create') ||
      auth?.permissions?.includes('pembelian_manage')
  );
  const canReceive = Boolean(
    auth?.is_super_admin ||
      auth?.permissions?.includes('pembelian_receive') ||
      auth?.permissions?.includes('pembelian_manage')
  );
  const canManage = Boolean(
    auth?.is_super_admin || auth?.permissions?.includes('pembelian_manage')
  );

  const fetchKey = auth
    ? `${canMultiSatelit ? activeSatelitId || 'ALL' : auth.satelit_id || 'NONE'}`
    : '';
  const loading = !fetchKey || loadedKey !== fetchKey;

  useEffect(() => {
    if (!auth || !fetchKey) return;
    let active = true;

    const qs = new URLSearchParams({ limit: '1', offset: '0' });
    if (canMultiSatelit && activeSatelitId) {
      qs.set('satelit_id', activeSatelitId);
    } else if (!canMultiSatelit && auth.satelit_id) {
      qs.set('satelit_id', String(auth.satelit_id));
    }

    const fetchSummary = async (endpoint: string): Promise<ListSummaryResponse | null> => {
      try {
        const res = await fetch(`${endpoint}?${qs.toString()}`);
        if (!res.ok) return null;
        return (await res.json()) as ListSummaryResponse;
      } catch {
        return null;
      }
    };

    const run = async () => {
      const [pr, po, grn, dp, faktur, bayar, retur] = await Promise.all([
        fetchSummary('/api/pembelian/pr'),
        fetchSummary('/api/pembelian/po'),
        fetchSummary('/api/pembelian/grn'),
        fetchSummary('/api/pembelian/dp'),
        fetchSummary('/api/pembelian/faktur'),
        fetchSummary('/api/pembelian/pembayaran'),
        fetchSummary('/api/pembelian/retur'),
      ]);

      if (!active) return;

      const nextStats: Record<string, StepStats> = {
        pr: {
          total: Number(pr?.meta?.total ?? pr?.meta?.summary?.total_count ?? 0),
          highlightLabel: 'Menunggu Review',
          highlightValue: `${Number(pr?.meta?.summary?.pending_count ?? 0)} dok`,
        },
        po: {
          total: Number(po?.meta?.total ?? po?.meta?.summary?.total_count ?? 0),
          highlightLabel: 'Total Nilai PO',
          highlightValue: formatRupiah(Number(po?.meta?.summary?.total_po ?? 0)),
        },
        grn: {
          total: Number(grn?.meta?.total ?? grn?.meta?.summary?.total_count ?? 0),
          highlightLabel: 'Draft',
          highlightValue: `${Number(grn?.meta?.summary?.draft_count ?? 0)} dok`,
        },
        dp: {
          total: Number(dp?.meta?.total ?? dp?.meta?.summary?.total_count ?? 0),
          highlightLabel: 'Total DP',
          highlightValue: formatRupiah(Number(dp?.meta?.summary?.total_nominal ?? dp?.meta?.summary?.total_dp ?? 0)),
        },
        faktur: {
          total: Number(faktur?.meta?.total ?? faktur?.meta?.summary?.total_count ?? 0),
          highlightLabel: 'Sisa Hutang',
          highlightValue: formatRupiah(Number(faktur?.meta?.summary?.total_sisa_hutang ?? 0)),
        },
        pembayaran: {
          total: Number(bayar?.meta?.total ?? bayar?.meta?.summary?.total_count ?? 0),
          highlightLabel: 'Total Dibayar',
          highlightValue: formatRupiah(Number(bayar?.meta?.summary?.total_dibayar ?? 0)),
        },
        retur: {
          total: Number(retur?.meta?.total ?? retur?.meta?.summary?.total_count ?? 0),
          highlightLabel: 'Nilai Retur',
          highlightValue: formatRupiah(Number(retur?.meta?.summary?.total_nilai ?? 0)),
        },
      };
      setStats(nextStats);
      setLoadedKey(fetchKey);
    };

    run();
    return () => {
      active = false;
    };
  }, [auth, activeSatelitId, canMultiSatelit, fetchKey]);

  const steps = [
    {
      key: 'pr',
      step: '01',
      title: 'Permintaan Pembelian (PR)',
      shortTitle: 'PR',
      desc: 'Pengajuan kebutuhan barang/jasa dari satelit & komisi beserta estimasi anggaran.',
      href: '/pembelian/pr',
      icon: ClipboardList,
      accent: 'bg-violet-50 text-violet-700 border-violet-200',
      badge: 'Approval',
    },
    {
      key: 'po',
      step: '02',
      title: 'Pesanan Pembelian (PO)',
      shortTitle: 'PO',
      desc: 'Penerbitan pesanan resmi ke vendor, bisa tarik banyak item dari PR disetujui.',
      href: '/pembelian/po',
      icon: ShoppingCart,
      accent: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      badge: 'Multi-PR',
    },
    {
      key: 'grn',
      step: '03',
      title: 'Penerimaan Barang (GRN)',
      shortTitle: 'GRN',
      desc: 'Catat barang diterima baik/bermasalah, surat jalan, dan sinkronisasi Master Barang.',
      href: '/pembelian/penerimaan',
      icon: PackageCheck,
      accent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      badge: 'Inventaris',
    },
    {
      key: 'dp',
      step: '04',
      title: 'Uang Muka (DP)',
      shortTitle: 'DP',
      desc: 'Pencatatan & jurnal otomatis uang muka pembelian kepada vendor berdasarkan PO.',
      href: '/pembelian/uang-muka',
      icon: Wallet,
      accent: 'bg-amber-50 text-amber-700 border-amber-200',
      badge: 'Jurnal',
    },
    {
      key: 'faktur',
      step: '05',
      title: 'Faktur Pembelian',
      shortTitle: 'Faktur',
      desc: 'Pencatatan tagihan vendor, pajak PPN/PPh, alokasi DP, dan jurnal hutang usaha.',
      href: '/pembelian/faktur',
      icon: FileSpreadsheet,
      accent: 'bg-sky-50 text-sky-700 border-sky-200',
      badge: 'AP & Pajak',
    },
    {
      key: 'pembayaran',
      step: '06',
      title: 'Pembayaran Pembelian',
      shortTitle: 'Bayar',
      desc: 'Pelunasan multi-faktur vendor via kas/bank termasuk biaya admin & bukti transfer.',
      href: '/pembelian/pembayaran',
      icon: CreditCard,
      accent: 'bg-teal-50 text-teal-700 border-teal-200',
      badge: 'Kas/Bank',
    },
    {
      key: 'retur',
      step: '07',
      title: 'Retur Pembelian',
      shortTitle: 'Retur',
      desc: 'Pengembalian barang bermasalah ke vendor: potong hutang, refund, atau tukar barang.',
      href: '/pembelian/retur',
      icon: RotateCcw,
      accent: 'bg-rose-50 text-rose-700 border-rose-200',
      badge: 'Resolusi',
    },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2.5">
            <ShoppingBag className="w-6 h-6 text-[#3B1F3D]" />
            <span>Modul Pembelian (Procure-to-Pay)</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Alur terintegrasi dari permintaan pembelian, pesanan vendor, penerimaan barang, hingga pelunasan &amp; retur.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canCreate && (
            <Link
              href="/pembelian/pr"
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <ClipboardList className="w-4 h-4" /> Buka PR
            </Link>
          )}
          {canReceive && (
            <Link
              href="/pembelian/penerimaan"
              className="px-4 py-2.5 rounded-xl bg-[#3B1F3D] hover:bg-[#4e2a51] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <PackageCheck className="w-4 h-4" /> Terima Barang
            </Link>
          )}
        </div>
      </div>

      {/* Visual P2P Flow Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
          Alur Procure-to-Pay (7 Tahap)
        </div>
        <div className="flex items-center gap-2 min-w-max">
          {steps.map((s, idx) => {
            const Icon = s.icon;
            return (
              <React.Fragment key={s.key}>
                <Link
                  href={s.href}
                  className="group flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 hover:border-[#3B1F3D]/40 hover:bg-slate-50 transition-all"
                >
                  <span className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${s.accent}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 leading-none">
                      {s.step}
                    </div>
                    <div className="text-xs font-extrabold text-slate-800 group-hover:text-[#3B1F3D] leading-tight mt-0.5">
                      {s.shortTitle}
                    </div>
                  </div>
                </Link>
                {idx < steps.length - 1 && (
                  <ArrowRight className="w-4 h-4 text-slate-300 shrink-0" />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Step Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {steps.map((s) => {
          const Icon = s.icon;
          const st = stats[s.key];
          return (
            <Link
              key={s.key}
              href={s.href}
              className="group bg-white rounded-2xl border border-slate-200 hover:border-[#3B1F3D]/40 p-5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${s.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-extrabold uppercase tracking-wide">
                    Tahap {s.step} · {s.badge}
                  </span>
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 group-hover:text-[#3B1F3D] transition-colors">
                    {s.title}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {s.desc}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-end justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    {loading ? 'Memuat...' : st ? st.highlightLabel : 'Status'}
                  </div>
                  <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                    {loading ? '—' : st ? st.highlightValue : '—'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Dokumen</div>
                  <div className="inline-flex items-center gap-1 text-xs font-extrabold text-[#3B1F3D]">
                    <span>{loading ? '—' : st ? st.total : 0}</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </div>
              </div>
            </Link>
          );
        })}

        {/* Master Vendor Card */}
        <Link
          href="/buku-besar/vendor"
          className="group bg-gradient-to-br from-[#3B1F3D] to-[#261327] text-white rounded-2xl border border-[#3B1F3D] p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5 text-white" />
              </div>
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-white/90 text-[10px] font-extrabold uppercase tracking-wide">
                Master Data
              </span>
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">
                Master Vendor &amp; Supplier
              </h2>
              <p className="text-xs text-white/75 mt-1 leading-relaxed">
                Kelola profil vendor, NPWP, syarat pembayaran, rekening bank, PPN/PPh default, dan akun hutang.
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-white/15 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-white/80">
              {canManage ? 'Kelola & Tambah Vendor' : 'Lihat Daftar Vendor'}
            </span>
            <ArrowRight className="w-4 h-4 text-white group-hover:translate-x-0.5 transition-transform" />
          </div>
        </Link>
      </div>

      {/* Quick Info */}
      <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-[#3B1F3D] flex items-center justify-center shrink-0">
            <Banknote className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-extrabold text-slate-800">
              Integrasi Otomatis ke Buku Besar &amp; Master Inventaris
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Posting GRN dapat langsung memperbarui stok Master Barang, sedangkan DP, Faktur, Pembayaran, dan Retur secara otomatis membuat jurnal seimbang lengkap dengan dimensi Satelit &amp; Vendor.
            </p>
          </div>
        </div>
        <Link
          href="/buku-besar/jurnal"
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
        >
          Lihat Jurnal Buku Besar <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}
