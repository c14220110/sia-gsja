'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  FileSpreadsheet,
  Printer,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Wallet,
  Scale,
  ArrowLeftRight,
  BarChart3,
  Target,
  X,
} from 'lucide-react';
import type {
  LaporanTab,
  LabaRugiMode,
  PerubahanEkuitasResult,
  NeracaResult,
  ProyeksiKasResult,
  ArusKasResult,
  LabaRugiResult,
  RealisasiAnggaranResult,
} from '@/server/repositories/laporanKeuangan.repository';

interface SatelitOption {
  id: number;
  nama_satelit: string;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const TABS: { key: LaporanTab; label: string; shortLabel: string }[] = [
  { key: 'perubahan_ekuitas', label: 'Perubahan Ekuitas', shortLabel: 'Ekuitas' },
  { key: 'neraca', label: 'Neraca', shortLabel: 'Neraca' },
  { key: 'proyeksi_kas', label: 'Proyeksi Kebutuhan Kas', shortLabel: 'Proyeksi Kas' },
  { key: 'arus_kas', label: 'Arus Kas', shortLabel: 'Arus Kas' },
  { key: 'laba_rugi', label: 'Laba Rugi (3 Menu)', shortLabel: 'Laba Rugi' },
  { key: 'realisasi_anggaran', label: 'Realisasi Anggaran', shortLabel: 'Anggaran' },
];

const VALID_TABS: LaporanTab[] = TABS.map((t) => t.key);

function parseTabParam(raw: string | null): LaporanTab | null {
  if (!raw) return null;
  return VALID_TABS.includes(raw as LaporanTab) ? (raw as LaporanTab) : null;
}

function fmtIDR(raw: number | null | undefined): string {
  const n = Number(raw ?? 0);
  const safe = Number.isFinite(n) ? (Math.abs(n) < 0.005 ? 0 : n) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

function fmtSignedIDR(raw: number | null | undefined): string {
  const n = Number(raw ?? 0);
  if (!Number.isFinite(n) || Math.abs(n) < 0.005) return fmtIDR(0);
  if (n < 0) return `(${fmtIDR(Math.abs(n))})`;
  return fmtIDR(n);
}

function fmtPct(raw: number | null | undefined): string {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return '-';
  return `${raw.toFixed(1)}%`;
}

function fmtDateLabel(dateStr: string): string {
  if (!dateStr) return '-';
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch('/assets/logo_gsja.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function LaporanKeuanganContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 7 }, (_, i) => currentYear - 4 + i);

  const [activeTab, setActiveTab] = useState<LaporanTab>(() => parseTabParam(tabParam) ?? 'perubahan_ekuitas');

  useEffect(() => {
    const nextTab = parseTabParam(tabParam);
    if (nextTab) {
      setActiveTab((prev) => (prev === nextTab ? prev : nextTab));
    }
  }, [tabParam]);

  const handleSelectTab = (key: LaporanTab) => {
    setActiveTab(key);
    router.replace(`/laporan-keuangan?tab=${key}`, { scroll: false });
  };
  const [lrMode, setLrMode] = useState<LabaRugiMode>('standar');
  const [tahun, setTahun] = useState<number>(currentYear);
  const [startDate, setStartDate] = useState<string>(`${currentYear}-01-01`);
  const [endDate, setEndDate] = useState<string>(`${currentYear}-12-31`);
  const [satelitId, setSatelitId] = useState<string>('');
  const [satelitList, setSatelitList] = useState<SatelitOption[]>([]);

  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const [ekuitasData, setEkuitasData] = useState<PerubahanEkuitasResult | null>(null);
  const [neracaData, setNeracaData] = useState<NeracaResult | null>(null);
  const [proyeksiData, setProyeksiData] = useState<ProyeksiKasResult | null>(null);
  const [arusKasData, setArusKasData] = useState<ArusKasResult | null>(null);
  const [labaRugiData, setLabaRugiData] = useState<LabaRugiResult | null>(null);
  const [realisasiData, setRealisasiData] = useState<RealisasiAnggaranResult | null>(null);

  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  // Fetch Satelit Options
  useEffect(() => {
    let active = true;
    const fetchSatelit = async () => {
      try {
        const res = await fetch('/api/options?type=satelit');
        const json = await res.json();
        if (json.success && active && Array.isArray(json.data)) {
          setSatelitList(json.data);
        }
      } catch (e) {
        console.error('[LaporanKeuanganPage] fetchSatelit error:', e);
      }
    };
    fetchSatelit();
    return () => {
      active = false;
    };
  }, []);

  // Sync date range when year dropdown changes
  const handleYearChange = (newYear: number) => {
    setTahun(newYear);
    setStartDate(`${newYear}-01-01`);
    setEndDate(`${newYear}-12-31`);
  };

  // Fetch Active Tab Report
  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg('');

    const fetchReport = async () => {
      try {
        const qs = new URLSearchParams({
          tab: activeTab,
          tahun: String(tahun),
          start_date: startDate,
          end_date: endDate,
        });
        if (satelitId) qs.set('satelit_id', satelitId);
        if (activeTab === 'laba_rugi') qs.set('mode', lrMode);

        const res = await fetch(`/api/laporan/keuangan?${qs.toString()}`);
        const json = await res.json();
        if (!active) return;

        if (!json.success) {
          setErrorMsg(json.message || 'Gagal memuat laporan keuangan');
          return;
        }

        switch (activeTab) {
          case 'perubahan_ekuitas':
            setEkuitasData(json.data as PerubahanEkuitasResult);
            break;
          case 'neraca':
            setNeracaData(json.data as NeracaResult);
            break;
          case 'proyeksi_kas':
            setProyeksiData(json.data as ProyeksiKasResult);
            break;
          case 'arus_kas':
            setArusKasData(json.data as ArusKasResult);
            break;
          case 'laba_rugi':
            setLabaRugiData(json.data as LabaRugiResult);
            break;
          case 'realisasi_anggaran':
            setRealisasiData(json.data as RealisasiAnggaranResult);
            break;
        }
      } catch (e) {
        console.error('[LaporanKeuanganPage] fetchReport error:', e);
        if (active) setErrorMsg('Terjadi kesalahan jaringan saat memuat laporan');
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchReport();
    return () => {
      active = false;
    };
  }, [activeTab, lrMode, tahun, startDate, endDate, satelitId, refreshTick]);

  const satelitLabel = satelitId
    ? satelitList.find((s) => String(s.id) === satelitId)?.nama_satelit || `Satelit #${satelitId}`
    : 'Semua Satelit (Konsolidasi)';

  const periodeLabel =
    activeTab === 'proyeksi_kas' ||
    activeTab === 'realisasi_anggaran' ||
    (activeTab === 'laba_rugi' && lrMode === 'multi_periode')
      ? `Tahun Anggaran ${tahun}`
      : activeTab === 'laba_rugi' && lrMode === 'multi_year'
        ? `Perbandingan Tahun ${tahun - 2} - ${tahun}`
        : activeTab === 'neraca'
          ? `Per Tanggal ${fmtDateLabel(endDate)}`
          : `${fmtDateLabel(startDate)} s/d ${fmtDateLabel(endDate)}`;

  const reportTitle = (() => {
    switch (activeTab) {
      case 'perubahan_ekuitas':
        return 'LAPORAN PERUBAHAN EKUITAS PEMILIK';
      case 'neraca':
        return 'LAPORAN POSISI KEUANGAN (NERACA)';
      case 'proyeksi_kas':
        return 'LAPORAN PROYEKSI KEBUTUHAN KAS';
      case 'arus_kas':
        return 'LAPORAN ARUS KAS';
      case 'laba_rugi':
        return lrMode === 'multi_periode'
          ? 'LAPORAN LABA RUGI — MULTI PERIODE (JAN-DES)'
          : lrMode === 'multi_year'
            ? 'LAPORAN LABA RUGI — MULTI YEAR COMPARISON'
            : 'LAPORAN LABA RUGI (AKTIVITAS)';
      case 'realisasi_anggaran':
        return 'LAPORAN REALISASI ANGGARAN VS AKTUAL';
    }
  })();

  const handleExportLandscapePDF = useCallback(async () => {
    setIsExportingPdf(true);
    try {
      const { jsPDF } = await import('jspdf');
      const autoTable = (await import('jspdf-autotable')).default;

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pw = doc.internal.pageSize.getWidth();
      const logo = await loadLogoDataUrl();

      // Header Kop GSJA
      doc.setFillColor(30, 41, 59);
      doc.rect(0, 0, pw, 4, 'F');
      if (logo) {
        try {
          doc.addImage(logo, 'PNG', 14, 8, 15, 15);
        } catch {
          // ignore logo rendering error
        }
      }
      const tx = logo ? 33 : 14;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text('GEREJA SIDANG JEMAAT ALLAH (GSJA) EBEN HAEZER SURABAYA', tx, 12);

      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text(reportTitle, tx, 18.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      doc.text(`Satelit: ${satelitLabel}   |   Periode: ${periodeLabel}`, tx, 24);

      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Dicetak: ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`,
        pw - 14,
        24,
        { align: 'right' }
      );
      doc.setDrawColor(203, 213, 225);
      doc.line(14, 27.5, pw - 14, 27.5);

      const startY = 32;

      if (activeTab === 'perubahan_ekuitas' && ekuitasData) {
        const bodyRows: (string | { content: string; styles?: Record<string, unknown> })[][] = [
          [
            '-',
            'Saldo Awal Akun Ekuitas (3xxx)',
            fmtSignedIDR(ekuitasData.saldo_awal_akun_ekuitas),
            '-',
            '-',
            '-',
            fmtSignedIDR(ekuitasData.saldo_awal_akun_ekuitas),
          ],
        ];
        if (Math.abs(ekuitasData.surplus_defisit_sebelumnya) >= 0.005) {
          bodyRows.push([
            '39001',
            'Surplus / (Defisit) Ditahan Periode Sebelumnya',
            fmtSignedIDR(ekuitasData.surplus_defisit_sebelumnya),
            '-',
            '-',
            '-',
            fmtSignedIDR(ekuitasData.surplus_defisit_sebelumnya),
          ]);
        }
        bodyRows.push([
          '39002',
          'Surplus / (Defisit) Periode Berjalan (dari Laba Rugi)',
          fmtIDR(0),
          ekuitasData.surplus_defisit_berjalan >= 0 ? fmtIDR(ekuitasData.surplus_defisit_berjalan) : '-',
          ekuitasData.surplus_defisit_berjalan < 0 ? fmtIDR(Math.abs(ekuitasData.surplus_defisit_berjalan)) : '-',
          fmtSignedIDR(ekuitasData.surplus_defisit_berjalan),
          fmtSignedIDR(ekuitasData.surplus_defisit_berjalan),
        ]);
        for (const row of ekuitasData.akun_ekuitas) {
          bodyRows.push([
            row.kode_akun,
            row.nama_akun,
            fmtSignedIDR(row.saldo_awal),
            fmtIDR(row.penambahan),
            fmtIDR(row.pengurangan),
            fmtSignedIDR(row.mutasi_bersih),
            fmtSignedIDR(row.saldo_akhir),
          ]);
        }
        bodyRows.push([
          { content: 'TOTAL EKUITAS AKHIR', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
          { content: '', styles: { fillColor: [241, 245, 249] } },
          { content: fmtSignedIDR(ekuitasData.total_ekuitas_awal), styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249] } },
          { content: '-', styles: { halign: 'right', fillColor: [241, 245, 249] } },
          { content: '-', styles: { halign: 'right', fillColor: [241, 245, 249] } },
          {
            content: fmtSignedIDR(ekuitasData.surplus_defisit_berjalan + ekuitasData.total_mutasi_ekuitas_lain),
            styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249] },
          },
          { content: fmtSignedIDR(ekuitasData.total_ekuitas_akhir), styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249] } },
        ]);

        autoTable(doc, {
          startY,
          head: [['Kode', 'Uraian Ekuitas', 'Saldo Awal', 'Penambahan (+)', 'Pengurangan (-)', 'Mutasi Bersih', 'Saldo Akhir']],
          body: bodyRows,
          styles: { fontSize: 8.5, cellPadding: 2.5 },
          headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
          columnStyles: {
            0: { cellWidth: 22 },
            2: { halign: 'right' },
            3: { halign: 'right' },
            4: { halign: 'right' },
            5: { halign: 'right' },
            6: { halign: 'right' },
          },
        });
      } else if (activeTab === 'laba_rugi' && labaRugiData) {
        if (labaRugiData.mode === 'standar' && labaRugiData.standar) {
          const rows: (string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[][] = [];
          for (const sec of labaRugiData.standar.sections) {
            rows.push([
              { content: sec.title.toUpperCase(), colSpan: 3, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
            ]);
            if (sec.rows.length === 0) {
              rows.push(['-', 'Tidak ada transaksi pada kategori ini', fmtIDR(0)]);
            } else {
              for (const r of sec.rows) {
                rows.push([r.kode_akun, r.nama_akun, fmtSignedIDR(r.nominal)]);
              }
            }
            rows.push([
              '',
              { content: `Subtotal ${sec.title}`, styles: { fontStyle: 'bold' } },
              { content: fmtSignedIDR(sec.subtotal), styles: { fontStyle: 'bold', halign: 'right' } },
            ]);
          }
          rows.push([
            '',
            { content: 'SURPLUS / (DEFISIT) BERSIH', styles: { fontStyle: 'bold', fillColor: [226, 232, 240] } },
            { content: fmtSignedIDR(labaRugiData.standar.surplus_defisit_bersih), styles: { fontStyle: 'bold', halign: 'right', fillColor: [226, 232, 240] } },
          ]);

          autoTable(doc, {
            startY,
            head: [['Kode Akun', 'Nama Akun', 'Nominal']],
            body: rows,
            styles: { fontSize: 8.5, cellPadding: 2.3 },
            headStyles: { fillColor: [30, 41, 59], textColor: 255 },
            columnStyles: { 0: { cellWidth: 28 }, 2: { halign: 'right', cellWidth: 50 } },
          });
        } else if (labaRugiData.mode === 'multi_periode' && labaRugiData.multi_periode) {
          const mp = labaRugiData.multi_periode;
          const head = [['Kode', 'Akun', ...MONTH_SHORT, 'Total']];
          const body: (string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[][] = [];
          for (const sec of mp.sections) {
            body.push([
              { content: sec.title.toUpperCase(), colSpan: 15, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
            ]);
            for (const r of sec.rows) {
              body.push([r.kode_akun, r.nama_akun, ...r.months.map((m) => fmtSignedIDR(m)), fmtSignedIDR(r.total)]);
            }
            body.push([
              '',
              { content: `Subtotal ${sec.title}`, styles: { fontStyle: 'bold' } },
              ...sec.subtotal_months.map((m) => ({ content: fmtSignedIDR(m), styles: { fontStyle: 'bold', halign: 'right' } })),
              { content: fmtSignedIDR(sec.subtotal_total), styles: { fontStyle: 'bold', halign: 'right' } },
            ]);
          }
          body.push([
            '',
            { content: 'SURPLUS / (DEFISIT) BERSIH', styles: { fontStyle: 'bold', fillColor: [226, 232, 240] } },
            ...mp.surplus_defisit_months.map((m) => ({
              content: fmtSignedIDR(m),
              styles: { fontStyle: 'bold', halign: 'right', fillColor: [226, 232, 240] },
            })),
            {
              content: fmtSignedIDR(mp.surplus_defisit_total),
              styles: { fontStyle: 'bold', halign: 'right', fillColor: [226, 232, 240] },
            },
          ]);

          autoTable(doc, {
            startY,
            head,
            body,
            styles: { fontSize: 6.5, cellPadding: 1.5 },
            headStyles: { fillColor: [30, 41, 59], textColor: 255 },
            columnStyles: {
              0: { cellWidth: 14 },
              1: { cellWidth: 38 },
            },
          });
        } else if (labaRugiData.mode === 'multi_year' && labaRugiData.multi_year) {
          const my = labaRugiData.multi_year;
          const head = [['Kode', 'Akun', ...my.years.map(String), `Selisih (${my.years[2]} vs ${my.years[1]})`, '%']];
          const body: (string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[][] = [];
          for (const sec of my.sections) {
            body.push([
              { content: sec.title.toUpperCase(), colSpan: 7, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
            ]);
            for (const r of sec.rows) {
              body.push([
                r.kode_akun,
                r.nama_akun,
                ...my.years.map((y) => fmtSignedIDR(r.amounts[y] || 0)),
                fmtSignedIDR(r.variance_nominal),
                fmtPct(r.variance_pct),
              ]);
            }
            body.push([
              '',
              { content: `Subtotal ${sec.title}`, styles: { fontStyle: 'bold' } },
              ...my.years.map((y) => ({ content: fmtSignedIDR(sec.subtotal_years[y] || 0), styles: { fontStyle: 'bold', halign: 'right' } })),
              { content: fmtSignedIDR(sec.variance_nominal), styles: { fontStyle: 'bold', halign: 'right' } },
              { content: fmtPct(sec.variance_pct), styles: { fontStyle: 'bold', halign: 'right' } },
            ]);
          }
          body.push([
            '',
            { content: 'SURPLUS / (DEFISIT) BERSIH', styles: { fontStyle: 'bold', fillColor: [226, 232, 240] } },
            ...my.years.map((y) => ({
              content: fmtSignedIDR(my.surplus_defisit_years[y] || 0),
              styles: { fontStyle: 'bold', halign: 'right', fillColor: [226, 232, 240] },
            })),
            {
              content: fmtSignedIDR(my.surplus_defisit_variance_nominal),
              styles: { fontStyle: 'bold', halign: 'right', fillColor: [226, 232, 240] },
            },
            {
              content: fmtPct(my.surplus_defisit_variance_pct),
              styles: { fontStyle: 'bold', halign: 'right', fillColor: [226, 232, 240] },
            },
          ]);

          autoTable(doc, {
            startY,
            head,
            body,
            styles: { fontSize: 8, cellPadding: 2.2 },
            headStyles: { fillColor: [30, 41, 59], textColor: 255 },
          });
        }
      } else if (activeTab === 'neraca' && neracaData) {
        const body: (string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[][] = [];
        const pushGroups = (title: string, groups: NeracaResult['aset'], total: number) => {
          body.push([{ content: title, colSpan: 3, styles: { fontStyle: 'bold', fillColor: [226, 232, 240] } }]);
          for (const g of groups) {
            body.push([{ content: `${g.kode_header} - ${g.nama_header}`, colSpan: 3, styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } }]);
            for (const it of g.items) {
              body.push([it.kode_akun, it.nama_akun, fmtSignedIDR(it.saldo)]);
            }
          }
          body.push(['', { content: `TOTAL ${title}`, styles: { fontStyle: 'bold' } }, { content: fmtSignedIDR(total), styles: { fontStyle: 'bold', halign: 'right' } }]);
        };
        pushGroups('ASET', neracaData.aset, neracaData.total_aset);
        pushGroups('LIABILITAS', neracaData.liabilitas, neracaData.total_liabilitas);
        pushGroups('EKUITAS / ASET NETO', neracaData.ekuitas, neracaData.total_ekuitas);
        autoTable(doc, {
          startY,
          head: [['Kode Akun', 'Nama Akun', 'Saldo']],
          body,
          styles: { fontSize: 8.5, cellPadding: 2.2 },
          headStyles: { fillColor: [30, 41, 59], textColor: 255 },
          columnStyles: { 0: { cellWidth: 28 }, 2: { halign: 'right', cellWidth: 52 } },
        });
      } else if (activeTab === 'arus_kas' && arusKasData) {
        const body: (string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[][] = [];
        const pushSec = (title: string, lines: ArusKasResult['operasional'], total: number) => {
          body.push([{ content: title, colSpan: 4, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } }]);
          for (const l of lines) {
            body.push([l.kode_akun, l.nama_akun, fmtIDR(l.arus_masuk), fmtIDR(l.arus_keluar), fmtSignedIDR(l.net)]);
          }
          body.push(['', { content: `Total ${title}`, styles: { fontStyle: 'bold' } }, '', '', { content: fmtSignedIDR(total), styles: { fontStyle: 'bold', halign: 'right' } }]);
        };
        pushSec('AKTIVITAS OPERASIONAL', arusKasData.operasional, arusKasData.total_operasional);
        pushSec('AKTIVITAS INVESTASI', arusKasData.investasi, arusKasData.total_investasi);
        pushSec('AKTIVITAS PENDANAAN', arusKasData.pendanaan, arusKasData.total_pendanaan);
        body.push(['', 'Saldo Awal Kas', '', '', fmtSignedIDR(arusKasData.saldo_awal_kas)]);
        body.push(['', 'Kenaikan / (Penurunan) Bersih Kas', '', '', fmtSignedIDR(arusKasData.kenaikan_penurunan_kas)]);
        body.push(['', { content: 'SALDO AKHIR KAS', styles: { fontStyle: 'bold', fillColor: [226, 232, 240] } }, '', '', { content: fmtSignedIDR(arusKasData.saldo_akhir_kas_aktual), styles: { fontStyle: 'bold', halign: 'right', fillColor: [226, 232, 240] } }]);
        autoTable(doc, {
          startY,
          head: [['Kode', 'Akun Lawan', 'Kas Masuk', 'Kas Keluar', 'Net Arus Kas']],
          body,
          styles: { fontSize: 8.5, cellPadding: 2.2 },
          headStyles: { fillColor: [30, 41, 59], textColor: 255 },
          columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
        });
      } else if (activeTab === 'proyeksi_kas' && proyeksiData) {
        autoTable(doc, {
          startY,
          head: [['Bulan', 'Status', 'Kas Masuk Aktual', 'Kas Keluar Aktual', 'Proyeksi Kebutuhan']],
          body: proyeksiData.monthly_projection.map((m) => [
            m.nama_bulan,
            m.status_bulan,
            fmtIDR(m.aktual_masuk),
            fmtIDR(m.aktual_keluar),
            fmtIDR(m.proyeksi_kebutuhan),
          ]),
          styles: { fontSize: 8.5, cellPadding: 2.2 },
          headStyles: { fillColor: [30, 41, 59], textColor: 255 },
          columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
        });
      } else if (activeTab === 'realisasi_anggaran' && realisasiData) {
        const all = [...realisasiData.penerimaan, ...realisasiData.pengeluaran];
        autoTable(doc, {
          startY,
          head: [['Kategori', 'Kode', 'Nama Akun', 'Anggaran Disetujui', 'Realisasi Aktual', 'Selisih', '% Serapan']],
          body: all.map((r) => [
            r.kategori,
            r.kode_akun,
            r.nama_akun,
            fmtIDR(r.anggaran_disetujui),
            fmtSignedIDR(r.realisasi_aktual),
            fmtSignedIDR(r.selisih),
            fmtPct(r.persentase_serapan),
          ]),
          styles: { fontSize: 8.5, cellPadding: 2.2 },
          headStyles: { fillColor: [30, 41, 59], textColor: 255 },
          columnStyles: {
            3: { halign: 'right' },
            4: { halign: 'right' },
            5: { halign: 'right' },
            6: { halign: 'right' },
          },
        });
      }

      // Page numbers footer
      const ph = doc.internal.pageSize.getHeight();
      const pc = doc.getNumberOfPages();
      for (let i = 1; i <= pc; i++) {
        doc.setPage(i);
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text(`SIM GSJA Eben Haezer Surabaya — ${reportTitle}`, 14, ph - 7);
        doc.text(`Halaman ${i} dari ${pc}`, pw - 14, ph - 7, { align: 'right' });
      }

      const filename = `${activeTab}_${tahun}_${satelitId || 'semua'}.pdf`;
      doc.save(filename);
    } catch (e) {
      console.error('[LaporanKeuanganPage] export PDF error:', e);
    } finally {
      setIsExportingPdf(false);
    }
  }, [
    activeTab,
    ekuitasData,
    neracaData,
    proyeksiData,
    arusKasData,
    labaRugiData,
    realisasiData,
    reportTitle,
    satelitLabel,
    periodeLabel,
    tahun,
    satelitId,
  ]);

  const showLandscapeAction =
    activeTab === 'perubahan_ekuitas' ||
    activeTab === 'laba_rugi' ||
    activeTab === 'neraca' ||
    activeTab === 'arus_kas' ||
    activeTab === 'proyeksi_kas' ||
    activeTab === 'realisasi_anggaran';

  return (
    <div className="w-full flex justify-center items-start pb-20 animate-in fade-in slide-in-from-bottom-2">
      <style>{`
        @media print {
          @page { size: landscape; margin: 10mm; }
          body * { visibility: hidden; }
          #landscape-print-sheet, #landscape-print-sheet * { visibility: visible; }
          #landscape-print-sheet {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            box-shadow: none !important;
            border: none !important;
          }
        }
      `}</style>

      <div className="w-full max-w-[1280px] flex flex-col gap-5 min-w-0">
        {/* Header & Filter Card */}
        <div className="w-full bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 flex flex-col gap-5 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-56 h-56 bg-indigo-50/70 rounded-bl-full pointer-events-none" />

          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 relative z-10">
            <div className="flex flex-col gap-1.5 min-w-0">
              <span className="px-2.5 py-0.5 bg-indigo-100 text-indigo-700 rounded text-[11px] font-bold uppercase tracking-wider border border-indigo-200 w-fit">
                FINANCIAL STATEMENTS &amp; ANALYSIS
              </span>
              <h1 className="text-slate-900 text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
                <FileSpreadsheet className="w-6 h-6 text-indigo-600 shrink-0" />
                <span>Laporan Keuangan Terpadu</span>
              </h1>
              <p className="text-slate-500 text-xs sm:text-sm max-w-2xl">
                Konsolidasi laporan akuntansi berbasis jurnal berstatus <span className="font-semibold text-slate-700">Posted</span> serta pembandingan anggaran disetujui.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-start md:justify-end">
              <button
                type="button"
                onClick={() => setRefreshTick((t) => t + 1)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-semibold rounded-lg transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span>Muat Ulang</span>
              </button>

              {showLandscapeAction && (
                <button
                  type="button"
                  onClick={() => setIsPrintModalOpen(true)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold rounded-lg shadow-sm transition-colors disabled:opacity-50"
                >
                  <Printer className="w-4 h-4" />
                  <span>Preview &amp; PDF Landscape</span>
                </button>
              )}
            </div>
          </div>

          {/* Filter Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 relative z-10">
            <div className="flex flex-col gap-1 min-w-0">
              <label htmlFor="laporan-filter-satelit" className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Satelit</label>
              <select
                id="laporan-filter-satelit"
                name="satelit_id"
                value={satelitId}
                onChange={(e) => setSatelitId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                <option value="">Semua Satelit</option>
                {satelitList.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.nama_satelit}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <label htmlFor="laporan-filter-tahun" className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Tahun Buku</label>
              <select
                id="laporan-filter-tahun"
                name="tahun"
                value={tahun}
                onChange={(e) => handleYearChange(Number(e.target.value))}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <label htmlFor="laporan-filter-start-date" className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Tanggal Mulai</label>
              <input
                id="laporan-filter-start-date"
                name="start_date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value || `${tahun}-01-01`)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <label htmlFor="laporan-filter-end-date" className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Tanggal Akhir / Posisi</label>
              <input
                id="laporan-filter-end-date"
                name="end_date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value || `${tahun}-12-31`)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
          </div>

          {/* 6-Tab Navigation */}
          <div className="w-full overflow-x-auto pb-1">
            <div className="inline-flex sm:flex sm:flex-wrap gap-1.5 min-w-max sm:min-w-0">
              {TABS.map((t) => {
                const isActive = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => handleSelectTab(t.key)}
                    className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    <span className="hidden sm:inline">{t.label}</span>
                    <span className="sm:hidden">{t.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="w-full bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-4 text-sm font-semibold flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div className="w-full bg-white rounded-xl border border-slate-200 p-8 flex flex-col items-center justify-center gap-3 text-slate-500">
            <RefreshCw className="w-7 h-7 animate-spin text-indigo-600" />
            <p className="text-sm font-semibold">Menghitung agregasi laporan keuangan...</p>
          </div>
        )}

        {/* TAB 1: PERUBAHAN EKUITAS (#5) */}
        {!loading && activeTab === 'perubahan_ekuitas' && ekuitasData && (
          <div className="flex flex-col gap-4 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <KpiCard
                title="Ekuitas Awal Periode"
                value={fmtSignedIDR(ekuitasData.total_ekuitas_awal)}
                subtitle={`Per ${fmtDateLabel(ekuitasData.start_date)}`}
                tone="slate"
                icon={<Wallet className="w-4 h-4" />}
              />
              <KpiCard
                title="Surplus / (Defisit) Berjalan"
                value={fmtSignedIDR(ekuitasData.surplus_defisit_berjalan)}
                subtitle="Dari Laporan Laba Rugi"
                tone={ekuitasData.surplus_defisit_berjalan >= 0 ? 'emerald' : 'rose'}
                icon={ekuitasData.surplus_defisit_berjalan >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
              />
              <KpiCard
                title="Mutasi Ekuitas Lain (3xxx)"
                value={fmtSignedIDR(ekuitasData.total_mutasi_ekuitas_lain)}
                subtitle="Penambahan / pengurangan modal"
                tone="indigo"
                icon={<ArrowLeftRight className="w-4 h-4" />}
              />
              <KpiCard
                title="Ekuitas Akhir Periode"
                value={fmtSignedIDR(ekuitasData.total_ekuitas_akhir)}
                subtitle={`Per ${fmtDateLabel(ekuitasData.end_date)}`}
                tone="blue"
                icon={<Scale className="w-4 h-4" />}
              />
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">Rincian Perubahan Ekuitas Pemilik / Aset Neto</h2>
                  <p className="text-xs text-slate-500">
                    {satelitLabel} • {periodeLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPrintModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-lg border border-indigo-200 w-fit"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Popup Cetak / PDF Landscape</span>
                </button>
              </div>

              <div className="w-full overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left border-collapse min-w-[680px]">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[11px] font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Kode</th>
                      <th className="px-4 py-3">Uraian Komponen Ekuitas</th>
                      <th className="px-4 py-3 text-right">Saldo Awal</th>
                      <th className="px-4 py-3 text-right">Penambahan (Kredit)</th>
                      <th className="px-4 py-3 text-right">Pengurangan (Debit)</th>
                      <th className="px-4 py-3 text-right">Mutasi Bersih</th>
                      <th className="px-4 py-3 text-right">Saldo Akhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {Math.abs(ekuitasData.surplus_defisit_sebelumnya) >= 0.005 && (
                      <tr className="bg-amber-50/40">
                        <td className="px-4 py-3 font-mono text-slate-600">39001</td>
                        <td className="px-4 py-3 font-semibold text-slate-800">
                          Surplus / (Defisit) Ditahan Periode Sebelumnya
                        </td>
                        <td className="px-4 py-3 text-right font-mono">{fmtSignedIDR(ekuitasData.surplus_defisit_sebelumnya)}</td>
                        <td className="px-4 py-3 text-right text-slate-400">-</td>
                        <td className="px-4 py-3 text-right text-slate-400">-</td>
                        <td className="px-4 py-3 text-right text-slate-400">-</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold">
                          {fmtSignedIDR(ekuitasData.surplus_defisit_sebelumnya)}
                        </td>
                      </tr>
                    )}

                    <tr className="bg-indigo-50/40">
                      <td className="px-4 py-3 font-mono text-indigo-700 font-semibold">39002</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        Surplus / (Defisit) Periode Berjalan (Laba Rugi)
                      </td>
                      <td className="px-4 py-3 text-right font-mono">{fmtIDR(0)}</td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-700">
                        {ekuitasData.surplus_defisit_berjalan >= 0 ? fmtIDR(ekuitasData.surplus_defisit_berjalan) : '-'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-rose-700">
                        {ekuitasData.surplus_defisit_berjalan < 0 ? fmtIDR(Math.abs(ekuitasData.surplus_defisit_berjalan)) : '-'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">
                        {fmtSignedIDR(ekuitasData.surplus_defisit_berjalan)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                        {fmtSignedIDR(ekuitasData.surplus_defisit_berjalan)}
                      </td>
                    </tr>

                    {ekuitasData.akun_ekuitas.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                          Belum ada akun ekuitas (3xxxx) aktif yang tercatat.
                        </td>
                      </tr>
                    ) : (
                      ekuitasData.akun_ekuitas.map((row) => (
                        <tr key={row.coa_id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 font-mono text-slate-600">{row.kode_akun}</td>
                          <td className="px-4 py-3 font-medium text-slate-800">{row.nama_akun}</td>
                          <td className="px-4 py-3 text-right font-mono">{fmtSignedIDR(row.saldo_awal)}</td>
                          <td className="px-4 py-3 text-right font-mono text-emerald-700">{fmtIDR(row.penambahan)}</td>
                          <td className="px-4 py-3 text-right font-mono text-rose-700">{fmtIDR(row.pengurangan)}</td>
                          <td className="px-4 py-3 text-right font-mono">{fmtSignedIDR(row.mutasi_bersih)}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                            {fmtSignedIDR(row.saldo_akhir)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-slate-900 text-white font-bold">
                    <tr>
                      <td colSpan={2} className="px-4 py-3.5">
                        TOTAL EKUITAS / ASET NETO AKHIR
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono">{fmtSignedIDR(ekuitasData.total_ekuitas_awal)}</td>
                      <td className="px-4 py-3.5 text-right font-mono">-</td>
                      <td className="px-4 py-3.5 text-right font-mono">-</td>
                      <td className="px-4 py-3.5 text-right font-mono">
                        {fmtSignedIDR(ekuitasData.surplus_defisit_berjalan + ekuitasData.total_mutasi_ekuitas_lain)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-emerald-300">
                        {fmtSignedIDR(ekuitasData.total_ekuitas_akhir)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: NERACA (#6) */}
        {!loading && activeTab === 'neraca' && neracaData && (
          <div className="flex flex-col gap-4 min-w-0">
            {/* Balance Check Banner */}
            <div
              className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                neracaData.is_balanced
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-bold">
                {neracaData.is_balanced ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                )}
                <span>
                  {neracaData.is_balanced
                    ? 'NERACA SEIMBANG (BALANCED): Total Aset = Total Liabilitas + Ekuitas'
                    : `PERHATIAN — SELISIH NERACA: ${fmtSignedIDR(neracaData.selisih)}`}
                </span>
              </div>
              <span className="text-xs font-semibold">
                Posisi per {fmtDateLabel(neracaData.end_date)} • {satelitLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <KpiCard
                title="Total Aset (1xxx)"
                value={fmtSignedIDR(neracaData.total_aset)}
                subtitle="Harta lancar & aset tetap"
                tone="blue"
                icon={<Wallet className="w-4 h-4" />}
              />
              <KpiCard
                title="Total Liabilitas (2xxx)"
                value={fmtSignedIDR(neracaData.total_liabilitas)}
                subtitle="Kewajiban jangka pendek & panjang"
                tone="amber"
                icon={<Scale className="w-4 h-4" />}
              />
              <KpiCard
                title="Total Ekuitas (3xxx + L/R)"
                value={fmtSignedIDR(neracaData.total_ekuitas)}
                subtitle={`Termasuk L/R Berjalan ${fmtSignedIDR(neracaData.surplus_defisit_berjalan)}`}
                tone="emerald"
                icon={<TrendingUp className="w-4 h-4" />}
              />
              <KpiCard
                title="Total Liabilitas + Ekuitas"
                value={fmtSignedIDR(neracaData.total_liabilitas_ekuitas)}
                subtitle={`Selisih: ${fmtSignedIDR(neracaData.selisih)}`}
                tone={neracaData.is_balanced ? 'slate' : 'rose'}
                icon={<CheckCircle2 className="w-4 h-4" />}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Left Column: ASET */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
                <div className="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                  <span className="font-bold text-sm">ASET (AKTIVA)</span>
                  <span className="font-mono font-bold text-sm text-sky-300">{fmtSignedIDR(neracaData.total_aset)}</span>
                </div>
                <div className="w-full overflow-x-auto flex-1">
                  <table className="w-full text-xs sm:text-sm border-collapse min-w-[340px]">
                    <tbody className="divide-y divide-slate-100">
                      {neracaData.aset.length === 0 ? (
                        <tr>
                          <td className="px-4 py-8 text-center text-slate-400">
                            Belum ada saldo Aset (1xxx) dari jurnal Posted hingga {fmtDateLabel(neracaData.end_date)}.
                          </td>
                        </tr>
                      ) : (
                        neracaData.aset.map((grp) => (
                          <React.Fragment key={grp.kode_header}>
                            <tr className="bg-slate-50 font-bold text-slate-700">
                              <td className="px-4 py-2.5" colSpan={2}>
                                {grp.kode_header} — {grp.nama_header}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono">{fmtSignedIDR(grp.subtotal)}</td>
                            </tr>
                            {grp.items.map((it) => (
                              <tr key={it.coa_id} className="hover:bg-slate-50/60">
                                <td className="px-4 py-2 font-mono text-slate-500 w-24">{it.kode_akun}</td>
                                <td className="px-4 py-2 text-slate-800">{it.nama_akun}</td>
                                <td className="px-4 py-2 text-right font-mono font-medium">{fmtSignedIDR(it.saldo)}</td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Right Column: LIABILITAS + EKUITAS */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
                <div className="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                  <span className="font-bold text-sm">LIABILITAS &amp; EKUITAS (PASIVA)</span>
                  <span className="font-mono font-bold text-sm text-emerald-300">
                    {fmtSignedIDR(neracaData.total_liabilitas_ekuitas)}
                  </span>
                </div>
                <div className="w-full overflow-x-auto flex-1">
                  <table className="w-full text-xs sm:text-sm border-collapse min-w-[340px]">
                    <tbody className="divide-y divide-slate-100">
                      <tr className="bg-amber-50/70 font-bold text-amber-900">
                        <td className="px-4 py-2.5" colSpan={2}>
                          LIABILITAS (2xxx)
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">{fmtSignedIDR(neracaData.total_liabilitas)}</td>
                      </tr>
                      {neracaData.liabilitas.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="px-4 py-4 text-center text-slate-400">
                            Saldo Liabilitas Rp 0
                          </td>
                        </tr>
                      ) : (
                        neracaData.liabilitas.map((grp) => (
                          <React.Fragment key={grp.kode_header}>
                            <tr className="bg-slate-50 font-semibold text-slate-700">
                              <td className="px-4 py-2" colSpan={2}>
                                {grp.kode_header} — {grp.nama_header}
                              </td>
                              <td className="px-4 py-2 text-right font-mono">{fmtSignedIDR(grp.subtotal)}</td>
                            </tr>
                            {grp.items.map((it) => (
                              <tr key={it.coa_id} className="hover:bg-slate-50/60">
                                <td className="px-4 py-2 font-mono text-slate-500 w-24">{it.kode_akun}</td>
                                <td className="px-4 py-2 text-slate-800">{it.nama_akun}</td>
                                <td className="px-4 py-2 text-right font-mono">{fmtSignedIDR(it.saldo)}</td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))
                      )}

                      <tr className="bg-emerald-50/70 font-bold text-emerald-900">
                        <td className="px-4 py-2.5" colSpan={2}>
                          EKUITAS / ASET NETO (3xxx + SURPLUS/DEFISIT)
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">{fmtSignedIDR(neracaData.total_ekuitas)}</td>
                      </tr>
                      {neracaData.ekuitas.map((grp) => (
                        <React.Fragment key={grp.kode_header}>
                          <tr className="bg-slate-50 font-semibold text-slate-700">
                            <td className="px-4 py-2" colSpan={2}>
                              {grp.kode_header} — {grp.nama_header}
                            </td>
                            <td className="px-4 py-2 text-right font-mono">{fmtSignedIDR(grp.subtotal)}</td>
                          </tr>
                          {grp.items.map((it) => (
                            <tr key={`${grp.kode_header}-${it.coa_id}`} className="hover:bg-slate-50/60">
                              <td className="px-4 py-2 font-mono text-slate-500 w-24">{it.kode_akun}</td>
                              <td className="px-4 py-2 text-slate-800">
                                {it.nama_akun}
                                {it.is_synthetic && (
                                  <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-indigo-100 text-indigo-700 font-semibold">
                                    Auto L/R
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-2 text-right font-mono font-medium">{fmtSignedIDR(it.saldo)}</td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PROYEKSI KEBUTUHAN KAS (#7) */}
        {!loading && activeTab === 'proyeksi_kas' && proyeksiData && (
          <div className="flex flex-col gap-4 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <KpiCard
                title="Total Kas & Bank Aktual"
                value={fmtSignedIDR(proyeksiData.total_kas_bank)}
                subtitle={`Posisi s/d ${fmtDateLabel(proyeksiData.end_date)}`}
                tone="blue"
                icon={<Wallet className="w-4 h-4" />}
              />
              <KpiCard
                title="Sisa Anggaran Pengeluaran"
                value={fmtIDR(proyeksiData.sisa_anggaran_pengeluaran)}
                subtitle={`Dari plafon ${fmtIDR(proyeksiData.anggaran_pengeluaran_disetujui)}`}
                tone="amber"
                icon={<Target className="w-4 h-4" />}
              />
              <KpiCard
                title="Rata-rata Burn Kas / Bulan"
                value={fmtIDR(proyeksiData.avg_monthly_burn)}
                subtitle={
                  proyeksiData.runway_months !== null
                    ? `Runway estimasi: ${proyeksiData.runway_months.toFixed(1)} bulan`
                    : 'Runway: N/A (belum ada kas keluar)'
                }
                tone="indigo"
                icon={<TrendingDown className="w-4 h-4" />}
              />
              <KpiCard
                title="Kas vs Sisa Anggaran"
                value={fmtSignedIDR(proyeksiData.surplus_defisit_kas_vs_sisa_anggaran)}
                subtitle={
                  proyeksiData.surplus_defisit_kas_vs_sisa_anggaran >= 0
                    ? 'Kas cukup menutup sisa anggaran'
                    : 'Defisit kas — butuh penerimaan tambahan'
                }
                tone={proyeksiData.surplus_defisit_kas_vs_sisa_anggaran >= 0 ? 'emerald' : 'rose'}
                icon={<BarChart3 className="w-4 h-4" />}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Cash & Bank Balances */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">Saldo Akun Kas &amp; Bank (111xx - 112xx)</h2>
                  <span className="font-mono font-bold text-sm text-indigo-700">{fmtSignedIDR(proyeksiData.total_kas_bank)}</span>
                </div>
                <div className="w-full overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm min-w-[340px]">
                    <thead className="bg-slate-50 text-slate-600 text-[11px] uppercase font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 text-left">Kode</th>
                        <th className="px-4 py-2.5 text-left">Nama Akun Kas / Bank</th>
                        <th className="px-4 py-2.5 text-right">Saldo Aktual</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {proyeksiData.kas_bank_accounts.map((acc) => (
                        <tr key={acc.coa_id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono text-slate-500">{acc.kode_akun}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-800">{acc.nama_akun}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold">{fmtSignedIDR(acc.saldo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Budget vs Cash Summary */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-5 flex flex-col gap-3">
                <h2 className="text-sm sm:text-base font-bold text-slate-900">Ringkasan Kebutuhan &amp; Proyeksi Tahun {proyeksiData.tahun}</h2>
                <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                  <SummaryRow label="Anggaran Penerimaan Disetujui" value={fmtIDR(proyeksiData.anggaran_penerimaan_disetujui)} />
                  <SummaryRow label="Realisasi Penerimaan Aktual (YTD)" value={fmtIDR(proyeksiData.realisasi_penerimaan_aktual)} />
                  <SummaryRow label="Sisa Proyeksi Penerimaan" value={fmtIDR(proyeksiData.sisa_proyeksi_penerimaan)} />
                  <SummaryRow label="Anggaran Pengeluaran Disetujui" value={fmtIDR(proyeksiData.anggaran_pengeluaran_disetujui)} />
                  <SummaryRow label="Realisasi Pengeluaran Aktual (YTD)" value={fmtIDR(proyeksiData.realisasi_pengeluaran_aktual)} />
                  <SummaryRow
                    label={`Kebutuhan Kas / Bulan (${proyeksiData.remaining_months} bln tersisa)`}
                    value={fmtIDR(proyeksiData.projected_monthly_need)}
                    bold
                  />
                  <SummaryRow
                    label="Proyeksi Kas Akhir Tahun (Jika Penerimaan & Pengeluaran 100%)"
                    value={fmtSignedIDR(proyeksiData.proyeksi_kas_akhir_tahun)}
                    bold
                  />
                </div>
              </div>
            </div>

            {/* Monthly Cash Projection Table */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-slate-200">
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Arus Kas Aktual &amp; Proyeksi Kebutuhan Bulanan ({proyeksiData.tahun})
                </h2>
              </div>
              <div className="w-full overflow-x-auto">
                <table className="w-full text-xs sm:text-sm min-w-[600px]">
                  <thead className="bg-slate-50 text-slate-600 text-[11px] uppercase font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 text-left">Bulan</th>
                      <th className="px-4 py-3 text-left">Status</th>
                      <th className="px-4 py-3 text-right">Kas Masuk Aktual</th>
                      <th className="px-4 py-3 text-right">Kas Keluar Aktual</th>
                      <th className="px-4 py-3 text-right">Proyeksi Kebutuhan Sisa Anggaran</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {proyeksiData.monthly_projection.map((m) => (
                      <tr key={m.bulan} className={m.status_bulan === 'Proyeksi' ? 'bg-indigo-50/30' : ''}>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">{m.nama_bulan}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              m.status_bulan === 'Aktual'
                                ? 'bg-slate-100 text-slate-700'
                                : 'bg-indigo-100 text-indigo-700'
                            }`}
                          >
                            {m.status_bulan}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-emerald-700">{fmtIDR(m.aktual_masuk)}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-rose-700">{fmtIDR(m.aktual_keluar)}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-indigo-700">
                          {fmtIDR(m.proyeksi_kebutuhan)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: ARUS KAS (#8) */}
        {!loading && activeTab === 'arus_kas' && arusKasData && (
          <div className="flex flex-col gap-4 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <KpiCard title="Saldo Awal Kas" value={fmtSignedIDR(arusKasData.saldo_awal_kas)} subtitle={`Sebelum ${fmtDateLabel(arusKasData.start_date)}`} tone="slate" />
              <KpiCard
                title="Arus Kas Operasional"
                value={fmtSignedIDR(arusKasData.total_operasional)}
                subtitle="Penerimaan & beban"
                tone={arusKasData.total_operasional >= 0 ? 'emerald' : 'rose'}
              />
              <KpiCard
                title="Arus Kas Investasi"
                value={fmtSignedIDR(arusKasData.total_investasi)}
                subtitle="Aset tetap & deposito"
                tone="indigo"
              />
              <KpiCard
                title="Arus Kas Pendanaan"
                value={fmtSignedIDR(arusKasData.total_pendanaan)}
                subtitle="Hutang jangka panjang & modal"
                tone="amber"
              />
              <KpiCard
                title="Saldo Akhir Kas"
                value={fmtSignedIDR(arusKasData.saldo_akhir_kas_aktual)}
                subtitle={`Net: ${fmtSignedIDR(arusKasData.kenaikan_penurunan_kas)}`}
                tone="blue"
              />
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">Laporan Arus Kas (Metode Langsung / Counterparty)</h2>
                  <p className="text-xs text-slate-500">
                    {satelitLabel} • {periodeLabel}
                  </p>
                </div>
                {Math.abs(arusKasData.selisih_kas) < 0.01 ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold w-fit">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Rekonsiliasi Saldo Kas Klop
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold w-fit">
                    <AlertTriangle className="w-3.5 h-3.5" /> Selisih: {fmtSignedIDR(arusKasData.selisih_kas)}
                  </span>
                )}
              </div>

              <div className="w-full overflow-x-auto">
                <table className="w-full text-xs sm:text-sm min-w-[640px]">
                  <thead className="bg-slate-50 text-slate-600 text-[11px] uppercase font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 text-left">Kode</th>
                      <th className="px-4 py-3 text-left">Akun Counterparty / Aktivitas</th>
                      <th className="px-4 py-3 text-right">Kas Masuk</th>
                      <th className="px-4 py-3 text-right">Kas Keluar</th>
                      <th className="px-4 py-3 text-right">Arus Kas Bersih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <ArusKasSectionRows
                      title="A. Aktivitas Operasional"
                      lines={arusKasData.operasional}
                      total={arusKasData.total_operasional}
                    />
                    <ArusKasSectionRows
                      title="B. Aktivitas Investasi (Aset Tetap & Deposito)"
                      lines={arusKasData.investasi}
                      total={arusKasData.total_investasi}
                    />
                    <ArusKasSectionRows
                      title="C. Aktivitas Pendanaan & Ekuitas"
                      lines={arusKasData.pendanaan}
                      total={arusKasData.total_pendanaan}
                    />
                  </tbody>
                  <tfoot className="bg-slate-900 text-white font-bold">
                    <tr>
                      <td colSpan={4} className="px-4 py-2.5">
                        Kenaikan / (Penurunan) Bersih Kas &amp; Setara Kas
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">{fmtSignedIDR(arusKasData.kenaikan_penurunan_kas)}</td>
                    </tr>
                    <tr className="bg-slate-800">
                      <td colSpan={4} className="px-4 py-2.5">
                        Saldo Kas &amp; Bank Awal Periode
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">{fmtSignedIDR(arusKasData.saldo_awal_kas)}</td>
                    </tr>
                    <tr className="bg-slate-950">
                      <td colSpan={4} className="px-4 py-3">
                        SALDO KAS &amp; BANK AKHIR PERIODE
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-300">
                        {fmtSignedIDR(arusKasData.saldo_akhir_kas_aktual)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {arusKasData.transfer_antar_kas.length > 0 && (
                <div className="border-t border-slate-200 p-4 bg-slate-50">
                  <p className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                    Mutasi Transfer Internal Antar Akun Kas / Bank ({arusKasData.transfer_antar_kas.length} transaksi, efek bersih Rp 0)
                  </p>
                  <div className="space-y-1 text-xs text-slate-600">
                    {arusKasData.transfer_antar_kas.map((tr) => (
                      <div key={tr.jurnal_id} className="flex justify-between gap-2">
                        <span>
                          {fmtDateLabel(tr.tanggal_transaksi)} — <span className="font-mono">{tr.nomor_referensi}</span> ({tr.deskripsi})
                        </span>
                        <span className="font-mono font-semibold">{fmtIDR(tr.nominal)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: LABA RUGI 3 MENU (#9) */}
        {!loading && activeTab === 'laba_rugi' && labaRugiData && (
          <div className="flex flex-col gap-4 min-w-0">
            {/* Sub-Menu Mode Switcher */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'standar', label: '1. Standar (Rentang Tanggal)' },
                    { id: 'multi_periode', label: '2. Multi Periode (Jan - Des)' },
                    { id: 'multi_year', label: '3. Multi Year (3 Tahun)' },
                  ] as { id: LabaRugiMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setLrMode(m.id)}
                    className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                      lrMode === m.id
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIsPrintModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-lg border border-indigo-200 w-fit"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Preview &amp; PDF Landscape</span>
              </button>
            </div>

            {/* Mode A: Standar */}
            {labaRugiData.mode === 'standar' && labaRugiData.standar && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <KpiCard
                    title="Total Pendapatan"
                    value={fmtSignedIDR(labaRugiData.standar.total_pendapatan)}
                    subtitle="Operasional & luar usaha"
                    tone="emerald"
                    icon={<TrendingUp className="w-4 h-4" />}
                  />
                  <KpiCard
                    title="Total Beban"
                    value={fmtSignedIDR(labaRugiData.standar.total_beban)}
                    subtitle="Pelayanan, kantor & luar usaha"
                    tone="rose"
                    icon={<TrendingDown className="w-4 h-4" />}
                  />
                  <KpiCard
                    title="Surplus / (Defisit) Bersih"
                    value={fmtSignedIDR(labaRugiData.standar.surplus_defisit_bersih)}
                    subtitle={periodeLabel}
                    tone={labaRugiData.standar.surplus_defisit_bersih >= 0 ? 'blue' : 'amber'}
                    icon={<Scale className="w-4 h-4" />}
                  />
                </div>

                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="w-full overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm min-w-[500px]">
                      <thead className="bg-slate-50 text-slate-600 text-[11px] uppercase font-bold border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3 text-left">Kode Akun</th>
                          <th className="px-4 py-3 text-left">Nama Akun</th>
                          <th className="px-4 py-3 text-right">Nominal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {labaRugiData.standar.sections.map((sec) => (
                          <React.Fragment key={sec.key}>
                            <tr className="bg-slate-50 font-bold text-slate-800">
                              <td colSpan={2} className="px-4 py-2.5">
                                {sec.title}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono">{fmtSignedIDR(sec.subtotal)}</td>
                            </tr>
                            {sec.rows.length === 0 ? (
                              <tr>
                                <td colSpan={3} className="px-4 py-3 text-center text-slate-400 italic">
                                  Tidak ada transaksi posted
                                </td>
                              </tr>
                            ) : (
                              sec.rows.map((r) => (
                                <tr key={r.coa_id} className="hover:bg-slate-50/70">
                                  <td className="px-4 py-2 font-mono text-slate-500">{r.kode_akun}</td>
                                  <td className="px-4 py-2 text-slate-800">{r.nama_akun}</td>
                                  <td className="px-4 py-2 text-right font-mono font-medium">{fmtSignedIDR(r.nominal)}</td>
                                </tr>
                              ))
                            )}
                          </React.Fragment>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-900 text-white font-bold">
                        <tr>
                          <td colSpan={2} className="px-4 py-3.5">
                            SURPLUS / (DEFISIT) BERSIH PERIODE BERJALAN
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-emerald-300">
                            {fmtSignedIDR(labaRugiData.standar.surplus_defisit_bersih)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </>
            )}

            {/* Mode B: Multi Periode (Jan..Des) */}
            {labaRugiData.mode === 'multi_periode' && labaRugiData.multi_periode && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 sm:px-6 py-4 border-b border-slate-200">
                  <h2 className="text-base font-bold text-slate-900">
                    Laba Rugi Multi Periode — Tahun {labaRugiData.multi_periode.tahun}
                  </h2>
                  <p className="text-xs text-slate-500">Geser tabel secara horizontal untuk melihat kolom Januari s/d Desember.</p>
                </div>
                <div className="w-full overflow-x-auto">
                  <table className="w-full text-xs border-collapse min-w-[1250px]">
                    <thead className="bg-slate-900 text-white text-[11px] uppercase font-bold">
                      <tr>
                        <th className="px-3 py-3 text-left sticky left-0 bg-slate-900 z-10">Kode</th>
                        <th className="px-3 py-3 text-left sticky left-[72px] bg-slate-900 z-10 min-w-[200px]">Nama Akun</th>
                        {MONTH_SHORT.map((m) => (
                          <th key={m} className="px-2.5 py-3 text-right">
                            {m}
                          </th>
                        ))}
                        <th className="px-3 py-3 text-right bg-slate-800">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {labaRugiData.multi_periode.sections.map((sec) => (
                        <React.Fragment key={sec.key}>
                          <tr className="bg-slate-100 font-bold text-slate-800">
                            <td colSpan={2} className="px-3 py-2.5 sticky left-0 bg-slate-100 z-10">
                              {sec.title}
                            </td>
                            {sec.subtotal_months.map((val, i) => (
                              <td key={i} className="px-2.5 py-2.5 text-right font-mono">
                                {fmtSignedIDR(val)}
                              </td>
                            ))}
                            <td className="px-3 py-2.5 text-right font-mono bg-slate-200">
                              {fmtSignedIDR(sec.subtotal_total)}
                            </td>
                          </tr>
                          {sec.rows.map((r) => (
                            <tr key={r.coa_id} className="hover:bg-slate-50">
                              <td className="px-3 py-2 font-mono text-slate-500 sticky left-0 bg-white z-10">{r.kode_akun}</td>
                              <td className="px-3 py-2 text-slate-800 sticky left-[72px] bg-white z-10">{r.nama_akun}</td>
                              {r.months.map((val, i) => (
                                <td key={i} className="px-2.5 py-2 text-right font-mono text-slate-700">
                                  {Math.abs(val) < 0.005 ? '-' : fmtSignedIDR(val)}
                                </td>
                              ))}
                              <td className="px-3 py-2 text-right font-mono font-semibold bg-slate-50">
                                {fmtSignedIDR(r.total)}
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-900 text-white font-bold">
                      <tr>
                        <td colSpan={2} className="px-3 py-3 sticky left-0 bg-slate-900 z-10">
                          SURPLUS / (DEFISIT) BERSIH
                        </td>
                        {labaRugiData.multi_periode.surplus_defisit_months.map((val, i) => (
                          <td key={i} className="px-2.5 py-3 text-right font-mono text-emerald-300">
                            {fmtSignedIDR(val)}
                          </td>
                        ))}
                        <td className="px-3 py-3 text-right font-mono bg-slate-800 text-emerald-300">
                          {fmtSignedIDR(labaRugiData.multi_periode.surplus_defisit_total)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}

            {/* Mode C: Multi Year */}
            {labaRugiData.mode === 'multi_year' && labaRugiData.multi_year && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 sm:px-6 py-4 border-b border-slate-200">
                  <h2 className="text-base font-bold text-slate-900">
                    Perbandingan Laba Rugi Multi Year ({labaRugiData.multi_year.years.join(' vs ')})
                  </h2>
                </div>
                <div className="w-full overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm min-w-[760px]">
                    <thead className="bg-slate-900 text-white text-[11px] uppercase font-bold">
                      <tr>
                        <th className="px-4 py-3 text-left">Kode</th>
                        <th className="px-4 py-3 text-left">Nama Akun</th>
                        {labaRugiData.multi_year.years.map((y) => (
                          <th key={y} className="px-4 py-3 text-right">
                            {y}
                          </th>
                        ))}
                        <th className="px-4 py-3 text-right">
                          Selisih ({labaRugiData.multi_year.years[2]} vs {labaRugiData.multi_year.years[1]})
                        </th>
                        <th className="px-4 py-3 text-right">% YoY</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {labaRugiData.multi_year.sections.map((sec) => (
                        <React.Fragment key={sec.key}>
                          <tr className="bg-slate-100 font-bold text-slate-800">
                            <td colSpan={2} className="px-4 py-2.5">
                              {sec.title}
                            </td>
                            {labaRugiData.multi_year!.years.map((y) => (
                              <td key={y} className="px-4 py-2.5 text-right font-mono">
                                {fmtSignedIDR(sec.subtotal_years[y] || 0)}
                              </td>
                            ))}
                            <td className="px-4 py-2.5 text-right font-mono">{fmtSignedIDR(sec.variance_nominal)}</td>
                            <td className="px-4 py-2.5 text-right font-mono">{fmtPct(sec.variance_pct)}</td>
                          </tr>
                          {sec.rows.map((r) => (
                            <tr key={r.coa_id} className="hover:bg-slate-50">
                              <td className="px-4 py-2 font-mono text-slate-500">{r.kode_akun}</td>
                              <td className="px-4 py-2 text-slate-800">{r.nama_akun}</td>
                              {labaRugiData.multi_year!.years.map((y) => (
                                <td key={y} className="px-4 py-2 text-right font-mono">
                                  {fmtSignedIDR(r.amounts[y] || 0)}
                                </td>
                              ))}
                              <td className="px-4 py-2 text-right font-mono">{fmtSignedIDR(r.variance_nominal)}</td>
                              <td className="px-4 py-2 text-right font-mono">{fmtPct(r.variance_pct)}</td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-900 text-white font-bold">
                      <tr>
                        <td colSpan={2} className="px-4 py-3.5">
                          SURPLUS / (DEFISIT) BERSIH
                        </td>
                        {labaRugiData.multi_year.years.map((y) => (
                          <td key={y} className="px-4 py-3.5 text-right font-mono text-emerald-300">
                            {fmtSignedIDR(labaRugiData.multi_year!.surplus_defisit_years[y] || 0)}
                          </td>
                        ))}
                        <td className="px-4 py-3.5 text-right font-mono">
                          {fmtSignedIDR(labaRugiData.multi_year.surplus_defisit_variance_nominal)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono">
                          {fmtPct(labaRugiData.multi_year.surplus_defisit_variance_pct)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 6: REALISASI ANGGARAN (#10) */}
        {!loading && activeTab === 'realisasi_anggaran' && realisasiData && (
          <div className="flex flex-col gap-4 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <KpiCard
                title="Anggaran Penerimaan Disetujui"
                value={fmtIDR(realisasiData.summary.total_anggaran_penerimaan)}
                subtitle={`Realisasi: ${fmtSignedIDR(realisasiData.summary.total_realisasi_penerimaan)}`}
                tone="emerald"
              />
              <KpiCard
                title="% Serapan Penerimaan"
                value={fmtPct(realisasiData.summary.serapan_penerimaan_pct)}
                subtitle={`Tahun ${realisasiData.tahun}`}
                tone="blue"
              />
              <KpiCard
                title="Anggaran Pengeluaran Disetujui"
                value={fmtIDR(realisasiData.summary.total_anggaran_pengeluaran)}
                subtitle={`Realisasi: ${fmtSignedIDR(realisasiData.summary.total_realisasi_pengeluaran)}`}
                tone="amber"
              />
              <KpiCard
                title="Sisa Plafon Pengeluaran"
                value={fmtSignedIDR(realisasiData.summary.sisa_plafon_pengeluaran)}
                subtitle={`Serapan: ${fmtPct(realisasiData.summary.serapan_pengeluaran_pct)}`}
                tone={realisasiData.summary.sisa_plafon_pengeluaran >= 0 ? 'indigo' : 'rose'}
              />
            </div>

            <RealisasiTableCard
              title={`Realisasi Anggaran Penerimaan (${realisasiData.tahun})`}
              rows={realisasiData.penerimaan}
              emptyText="Belum ada anggaran penerimaan disetujui atau realisasi pendapatan pada tahun ini."
            />

            <RealisasiTableCard
              title={`Realisasi Anggaran Pengeluaran (${realisasiData.tahun})`}
              rows={realisasiData.pengeluaran}
              emptyText="Belum ada anggaran pengeluaran disetujui atau realisasi beban pada tahun ini."
            />
          </div>
        )}
      </div>

      {/* Landscape Printable Preview & PDF Export Modal */}
      {isPrintModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[1160px] max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
            {/* Modal Toolbar */}
            <div className="px-4 sm:px-6 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Printer className="w-4 h-4 text-indigo-300 shrink-0" />
                <span className="font-bold text-xs sm:text-sm truncate">
                  Preview Cetak Landscape — {reportTitle}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportLandscapePDF}
                  disabled={isExportingPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isExportingPdf ? 'Menyiapkan PDF...' : 'Export PDF (Landscape)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Browser</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPrintModalOpen(false)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                  aria-label="Tutup Preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Landscape Sheet */}
            <div className="flex-1 overflow-auto bg-slate-100 p-3 sm:p-6">
              <div
                id="landscape-print-sheet"
                className="bg-white border border-slate-300 shadow-sm rounded-lg p-5 sm:p-8 min-w-[920px] mx-auto"
              >
                <div className="flex items-center justify-between border-b-2 border-slate-800 pb-3 mb-5">
                  <div>
                    <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Gereja Sidang Jemaat Allah (GSJA) Eben Haezer Surabaya
                    </p>
                    <h3 className="text-lg font-black text-slate-900">{reportTitle}</h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Satelit: <span className="font-semibold">{satelitLabel}</span> &nbsp;|&nbsp; Periode:{' '}
                      <span className="font-semibold">{periodeLabel}</span>
                    </p>
                  </div>
                  <div className="text-right text-[11px] text-slate-500">
                    <p className="font-bold text-slate-700">Format: Landscape A4</p>
                    <p>Dicetak: {new Date().toLocaleDateString('id-ID')}</p>
                  </div>
                </div>

                {/* Render Printable Content according to activeTab */}
                {activeTab === 'perubahan_ekuitas' && ekuitasData && (
                  <table className="w-full text-xs border-collapse border border-slate-300">
                    <thead className="bg-slate-800 text-white">
                      <tr>
                        <th className="border border-slate-300 px-3 py-2 text-left">Kode</th>
                        <th className="border border-slate-300 px-3 py-2 text-left">Uraian Ekuitas</th>
                        <th className="border border-slate-300 px-3 py-2 text-right">Saldo Awal</th>
                        <th className="border border-slate-300 px-3 py-2 text-right">Penambahan (+)</th>
                        <th className="border border-slate-300 px-3 py-2 text-right">Pengurangan (-)</th>
                        <th className="border border-slate-300 px-3 py-2 text-right">Mutasi Bersih</th>
                        <th className="border border-slate-300 px-3 py-2 text-right">Saldo Akhir</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Math.abs(ekuitasData.surplus_defisit_sebelumnya) >= 0.005 && (
                        <tr>
                          <td className="border border-slate-200 px-3 py-2 font-mono">39001</td>
                          <td className="border border-slate-200 px-3 py-2">Surplus / (Defisit) Periode Sebelumnya</td>
                          <td className="border border-slate-200 px-3 py-2 text-right font-mono">
                            {fmtSignedIDR(ekuitasData.surplus_defisit_sebelumnya)}
                          </td>
                          <td className="border border-slate-200 px-3 py-2 text-right">-</td>
                          <td className="border border-slate-200 px-3 py-2 text-right">-</td>
                          <td className="border border-slate-200 px-3 py-2 text-right">-</td>
                          <td className="border border-slate-200 px-3 py-2 text-right font-mono">
                            {fmtSignedIDR(ekuitasData.surplus_defisit_sebelumnya)}
                          </td>
                        </tr>
                      )}
                      <tr>
                        <td className="border border-slate-200 px-3 py-2 font-mono">39002</td>
                        <td className="border border-slate-200 px-3 py-2 font-semibold">Surplus / (Defisit) Berjalan</td>
                        <td className="border border-slate-200 px-3 py-2 text-right font-mono">{fmtIDR(0)}</td>
                        <td className="border border-slate-200 px-3 py-2 text-right font-mono">
                          {ekuitasData.surplus_defisit_berjalan >= 0 ? fmtIDR(ekuitasData.surplus_defisit_berjalan) : '-'}
                        </td>
                        <td className="border border-slate-200 px-3 py-2 text-right font-mono">
                          {ekuitasData.surplus_defisit_berjalan < 0 ? fmtIDR(Math.abs(ekuitasData.surplus_defisit_berjalan)) : '-'}
                        </td>
                        <td className="border border-slate-200 px-3 py-2 text-right font-mono">
                          {fmtSignedIDR(ekuitasData.surplus_defisit_berjalan)}
                        </td>
                        <td className="border border-slate-200 px-3 py-2 text-right font-mono font-bold">
                          {fmtSignedIDR(ekuitasData.surplus_defisit_berjalan)}
                        </td>
                      </tr>
                      {ekuitasData.akun_ekuitas.map((r) => (
                        <tr key={r.coa_id}>
                          <td className="border border-slate-200 px-3 py-2 font-mono">{r.kode_akun}</td>
                          <td className="border border-slate-200 px-3 py-2">{r.nama_akun}</td>
                          <td className="border border-slate-200 px-3 py-2 text-right font-mono">{fmtSignedIDR(r.saldo_awal)}</td>
                          <td className="border border-slate-200 px-3 py-2 text-right font-mono">{fmtIDR(r.penambahan)}</td>
                          <td className="border border-slate-200 px-3 py-2 text-right font-mono">{fmtIDR(r.pengurangan)}</td>
                          <td className="border border-slate-200 px-3 py-2 text-right font-mono">{fmtSignedIDR(r.mutasi_bersih)}</td>
                          <td className="border border-slate-200 px-3 py-2 text-right font-mono font-semibold">
                            {fmtSignedIDR(r.saldo_akhir)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-100 font-bold">
                        <td colSpan={2} className="border border-slate-300 px-3 py-2.5">
                          TOTAL EKUITAS AKHIR
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 text-right font-mono">
                          {fmtSignedIDR(ekuitasData.total_ekuitas_awal)}
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 text-right">-</td>
                        <td className="border border-slate-300 px-3 py-2.5 text-right">-</td>
                        <td className="border border-slate-300 px-3 py-2.5 text-right font-mono">
                          {fmtSignedIDR(ekuitasData.surplus_defisit_berjalan + ekuitasData.total_mutasi_ekuitas_lain)}
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 text-right font-mono">
                          {fmtSignedIDR(ekuitasData.total_ekuitas_akhir)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                )}

                {activeTab === 'laba_rugi' && labaRugiData?.mode === 'standar' && labaRugiData.standar && (
                  <table className="w-full text-xs border-collapse border border-slate-300">
                    <thead className="bg-slate-800 text-white">
                      <tr>
                        <th className="border border-slate-300 px-3 py-2 text-left">Kode Akun</th>
                        <th className="border border-slate-300 px-3 py-2 text-left">Nama Akun</th>
                        <th className="border border-slate-300 px-3 py-2 text-right">Nominal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {labaRugiData.standar.sections.map((sec) => (
                        <React.Fragment key={sec.key}>
                          <tr className="bg-slate-100 font-bold">
                            <td colSpan={2} className="border border-slate-300 px-3 py-2">
                              {sec.title}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono">
                              {fmtSignedIDR(sec.subtotal)}
                            </td>
                          </tr>
                          {sec.rows.map((r) => (
                            <tr key={r.coa_id}>
                              <td className="border border-slate-200 px-3 py-1.5 font-mono">{r.kode_akun}</td>
                              <td className="border border-slate-200 px-3 py-1.5">{r.nama_akun}</td>
                              <td className="border border-slate-200 px-3 py-1.5 text-right font-mono">
                                {fmtSignedIDR(r.nominal)}
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                      <tr className="bg-slate-200 font-bold">
                        <td colSpan={2} className="border border-slate-300 px-3 py-2.5">
                          SURPLUS / (DEFISIT) BERSIH
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 text-right font-mono">
                          {fmtSignedIDR(labaRugiData.standar.surplus_defisit_bersih)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                )}

                {activeTab === 'laba_rugi' && labaRugiData?.mode === 'multi_periode' && labaRugiData.multi_periode && (
                  <table className="w-full text-[10px] border-collapse border border-slate-300">
                    <thead className="bg-slate-800 text-white">
                      <tr>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">Kode</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">Akun</th>
                        {MONTH_SHORT.map((m) => (
                          <th key={m} className="border border-slate-300 px-1.5 py-1.5 text-right">
                            {m}
                          </th>
                        ))}
                        <th className="border border-slate-300 px-2 py-1.5 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {labaRugiData.multi_periode.sections.map((sec) => (
                        <React.Fragment key={sec.key}>
                          <tr className="bg-slate-100 font-bold">
                            <td colSpan={2} className="border border-slate-300 px-2 py-1.5">
                              {sec.title}
                            </td>
                            {sec.subtotal_months.map((v, i) => (
                              <td key={i} className="border border-slate-300 px-1.5 py-1.5 text-right font-mono">
                                {fmtSignedIDR(v)}
                              </td>
                            ))}
                            <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                              {fmtSignedIDR(sec.subtotal_total)}
                            </td>
                          </tr>
                          {sec.rows.map((r) => (
                            <tr key={r.coa_id}>
                              <td className="border border-slate-200 px-2 py-1 font-mono">{r.kode_akun}</td>
                              <td className="border border-slate-200 px-2 py-1">{r.nama_akun}</td>
                              {r.months.map((v, i) => (
                                <td key={i} className="border border-slate-200 px-1.5 py-1 text-right font-mono">
                                  {Math.abs(v) < 0.005 ? '-' : fmtSignedIDR(v)}
                                </td>
                              ))}
                              <td className="border border-slate-200 px-2 py-1 text-right font-mono font-semibold">
                                {fmtSignedIDR(r.total)}
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                      <tr className="bg-slate-200 font-bold">
                        <td colSpan={2} className="border border-slate-300 px-2 py-2">
                          SURPLUS / (DEFISIT) BERSIH
                        </td>
                        {labaRugiData.multi_periode.surplus_defisit_months.map((v, i) => (
                          <td key={i} className="border border-slate-300 px-1.5 py-2 text-right font-mono">
                            {fmtSignedIDR(v)}
                          </td>
                        ))}
                        <td className="border border-slate-300 px-2 py-2 text-right font-mono">
                          {fmtSignedIDR(labaRugiData.multi_periode.surplus_defisit_total)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                )}

                {activeTab === 'laba_rugi' && labaRugiData?.mode === 'multi_year' && labaRugiData.multi_year && (
                  <table className="w-full text-xs border-collapse border border-slate-300">
                    <thead className="bg-slate-800 text-white">
                      <tr>
                        <th className="border border-slate-300 px-3 py-2 text-left">Kode</th>
                        <th className="border border-slate-300 px-3 py-2 text-left">Akun</th>
                        {labaRugiData.multi_year.years.map((y) => (
                          <th key={y} className="border border-slate-300 px-3 py-2 text-right">
                            {y}
                          </th>
                        ))}
                        <th className="border border-slate-300 px-3 py-2 text-right">Selisih YoY</th>
                        <th className="border border-slate-300 px-3 py-2 text-right">%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {labaRugiData.multi_year.sections.map((sec) => (
                        <React.Fragment key={sec.key}>
                          <tr className="bg-slate-100 font-bold">
                            <td colSpan={2} className="border border-slate-300 px-3 py-2">
                              {sec.title}
                            </td>
                            {labaRugiData.multi_year!.years.map((y) => (
                              <td key={y} className="border border-slate-300 px-3 py-2 text-right font-mono">
                                {fmtSignedIDR(sec.subtotal_years[y] || 0)}
                              </td>
                            ))}
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono">
                              {fmtSignedIDR(sec.variance_nominal)}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono">
                              {fmtPct(sec.variance_pct)}
                            </td>
                          </tr>
                          {sec.rows.map((r) => (
                            <tr key={r.coa_id}>
                              <td className="border border-slate-200 px-3 py-1.5 font-mono">{r.kode_akun}</td>
                              <td className="border border-slate-200 px-3 py-1.5">{r.nama_akun}</td>
                              {labaRugiData.multi_year!.years.map((y) => (
                                <td key={y} className="border border-slate-200 px-3 py-1.5 text-right font-mono">
                                  {fmtSignedIDR(r.amounts[y] || 0)}
                                </td>
                              ))}
                              <td className="border border-slate-200 px-3 py-1.5 text-right font-mono">
                                {fmtSignedIDR(r.variance_nominal)}
                              </td>
                              <td className="border border-slate-200 px-3 py-1.5 text-right font-mono">
                                {fmtPct(r.variance_pct)}
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                      <tr className="bg-slate-200 font-bold">
                        <td colSpan={2} className="border border-slate-300 px-3 py-2.5">
                          SURPLUS / (DEFISIT) BERSIH
                        </td>
                        {labaRugiData.multi_year.years.map((y) => (
                          <td key={y} className="border border-slate-300 px-3 py-2.5 text-right font-mono">
                            {fmtSignedIDR(labaRugiData.multi_year!.surplus_defisit_years[y] || 0)}
                          </td>
                        ))}
                        <td className="border border-slate-300 px-3 py-2.5 text-right font-mono">
                          {fmtSignedIDR(labaRugiData.multi_year.surplus_defisit_variance_nominal)}
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 text-right font-mono">
                          {fmtPct(labaRugiData.multi_year.surplus_defisit_variance_pct)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                )}

                {activeTab !== 'perubahan_ekuitas' && activeTab !== 'laba_rugi' && (
                  <p className="text-xs text-slate-600 py-6 text-center">
                    Klik tombol <span className="font-bold">Export PDF (Landscape)</span> di atas untuk mengunduh dokumen PDF Landscape laporan ini.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({
  title,
  value,
  subtitle,
  tone,
  icon,
}: {
  title: string;
  value: string;
  subtitle: string;
  tone: 'slate' | 'emerald' | 'rose' | 'indigo' | 'blue' | 'amber';
  icon?: React.ReactNode;
}) {
  const toneStyles: Record<typeof tone, string> = {
    slate: 'bg-white border-slate-200 text-slate-900',
    emerald: 'bg-emerald-50/70 border-emerald-200 text-emerald-900',
    rose: 'bg-rose-50/70 border-rose-200 text-rose-900',
    indigo: 'bg-indigo-50/70 border-indigo-200 text-indigo-900',
    blue: 'bg-sky-50/70 border-sky-200 text-sky-900',
    amber: 'bg-amber-50/70 border-amber-200 text-amber-900',
  };
  return (
    <div className={`rounded-xl border p-4 shadow-sm flex flex-col gap-1 min-w-0 ${toneStyles[tone]}`}>
      <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider opacity-75">
        <span className="truncate">{title}</span>
        {icon && <span className="shrink-0">{icon}</span>}
      </div>
      <div className="text-base sm:text-lg font-black font-mono truncate">{value}</div>
      <div className="text-[11px] opacity-75 truncate">{subtitle}</div>
    </div>
  );
}

function SummaryRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`py-2 flex items-center justify-between gap-3 ${bold ? 'font-bold text-slate-900' : 'text-slate-700'}`}>
      <span>{label}</span>
      <span className="font-mono whitespace-nowrap">{value}</span>
    </div>
  );
}

function ArusKasSectionRows({
  title,
  lines,
  total,
}: {
  title: string;
  lines: ArusKasResult['operasional'];
  total: number;
}) {
  return (
    <>
      <tr className="bg-slate-50 font-bold text-slate-800">
        <td colSpan={4} className="px-4 py-2.5">
          {title}
        </td>
        <td className="px-4 py-2.5 text-right font-mono">{fmtSignedIDR(total)}</td>
      </tr>
      {lines.length === 0 ? (
        <tr>
          <td colSpan={5} className="px-4 py-3 text-center text-slate-400 italic">
            Tidak ada arus kas pada aktivitas ini
          </td>
        </tr>
      ) : (
        lines.map((l) => (
          <tr key={l.coa_id} className="hover:bg-slate-50/70">
            <td className="px-4 py-2 font-mono text-slate-500">{l.kode_akun}</td>
            <td className="px-4 py-2 text-slate-800">{l.nama_akun}</td>
            <td className="px-4 py-2 text-right font-mono text-emerald-700">{fmtIDR(l.arus_masuk)}</td>
            <td className="px-4 py-2 text-right font-mono text-rose-700">{fmtIDR(l.arus_keluar)}</td>
            <td className="px-4 py-2 text-right font-mono font-semibold">{fmtSignedIDR(l.net)}</td>
          </tr>
        ))
      )}
    </>
  );
}

function RealisasiTableCard({
  title,
  rows,
  emptyText,
}: {
  title: string;
  rows: RealisasiAnggaranResult['penerimaan'];
  emptyText: string;
}) {
  const totalAng = rows.reduce((acc, r) => acc + r.anggaran_disetujui, 0);
  const totalReal = rows.reduce((acc, r) => acc + r.realisasi_aktual, 0);
  const totalSelisih = rows.reduce((acc, r) => acc + r.selisih, 0);
  const totalPct = totalAng > 0 ? (totalReal / totalAng) * 100 : 0;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
        <h2 className="text-sm sm:text-base font-bold text-slate-900">{title}</h2>
        <span className="text-xs font-bold text-slate-500">{rows.length} akun</span>
      </div>
      <div className="w-full overflow-x-auto">
        <table className="w-full text-xs sm:text-sm min-w-[700px]">
          <thead className="bg-slate-50 text-slate-600 text-[11px] uppercase font-bold border-b border-slate-200">
            <tr>
              <th className="px-4 py-3 text-left">Kode</th>
              <th className="px-4 py-3 text-left">Nama Akun</th>
              <th className="px-4 py-3 text-right">Anggaran Disetujui</th>
              <th className="px-4 py-3 text-right">Realisasi Aktual</th>
              <th className="px-4 py-3 text-right">Selisih</th>
              <th className="px-4 py-3 text-right w-40">% Serapan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const barWidth = Math.max(0, Math.min(100, r.persentase_serapan));
                const isOver = r.kategori === 'Pengeluaran' && r.anggaran_disetujui > 0 && r.realisasi_aktual > r.anggaran_disetujui;
                return (
                  <tr key={`${r.coa_id}-${r.kategori}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-slate-500">{r.kode_akun}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-800">{r.nama_akun}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{fmtIDR(r.anggaran_disetujui)}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold">{fmtSignedIDR(r.realisasi_aktual)}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-semibold ${
                        r.selisih >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {fmtSignedIDR(r.selisih)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-20 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${isOver ? 'bg-rose-500' : 'bg-indigo-600'}`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                        <span className="font-mono font-bold w-12 text-right">{fmtPct(r.persentase_serapan)}</span>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="bg-slate-900 text-white font-bold">
              <tr>
                <td colSpan={2} className="px-4 py-3">
                  TOTAL
                </td>
                <td className="px-4 py-3 text-right font-mono">{fmtIDR(totalAng)}</td>
                <td className="px-4 py-3 text-right font-mono">{fmtSignedIDR(totalReal)}</td>
                <td className="px-4 py-3 text-right font-mono">{fmtSignedIDR(totalSelisih)}</td>
                <td className="px-4 py-3 text-right font-mono">{fmtPct(totalPct)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

export default function LaporanKeuanganPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full flex items-center justify-center py-20 text-slate-500">
          <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mr-2" />
          <span className="text-sm font-semibold">Memuat laporan keuangan...</span>
        </div>
      }
    >
      <LaporanKeuanganContent />
    </Suspense>
  );
}
