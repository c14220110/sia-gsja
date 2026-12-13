/**
 * PDF Document Export utilities for Rancangan Anggaran (RA) Detail and Kegiatan LPJ Detail.
 * Uses jsPDF + jspdf-autotable with official GSJA Eben Haezer Surabaya letterhead.
 */
import { formatAkunRa, formatTanggalPelaksanaan } from '@/lib/anggaranFormat';

const fmt = (n: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(
    Number.isFinite(n) ? n : 0
  );

const fmtDateLong = (d?: string | null) => {
  if (!d) return '-';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
};

const fmtTime = (t?: string | null) => (t ? String(t).substring(0, 5) : '-');

function safeFilename(raw: string): string {
  return String(raw || 'dokumen')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_');
}

async function loadGsjaLogoBase64(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch('/assets/logo_gsja.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function drawKopGSJA(
  doc: any,
  logoDataUrl: string | null,
  judulDokumen: string,
  subJudul: string,
  kodeText: string,
  statusText: string
): number {
  const pw = doc.internal.pageSize.getWidth();

  // Top dark accent bar
  doc.setFillColor(30, 41, 59);
  doc.rect(0, 0, pw, 4, 'F');

  // Logo
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', 14, 9, 16, 16);
    } catch {
      // ignore image errors
    }
  }

  const textX = logoDataUrl ? 34 : 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('GEREJA SIDANG JEMAAT ALLAH (GSJA) EBEN HAEZER SURABAYA', textX, 13);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(judulDokumen, textX, 20);

  if (subJudul) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(subJudul, pw - textX - 75)[0] || subJudul, textX, 25.5);
  }

  // Right badge: Kode & Status
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text(`Kode: ${kodeText || '-'}`, pw - 14, 14, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(55, 48, 163);
  doc.text(`Status: ${(statusText || '-').toUpperCase()}`, pw - 14, 20, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Dicetak: ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`,
    pw - 14,
    25,
    { align: 'right' }
  );

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(14, 29, pw - 14, 29);

  return 33;
}

function drawFooterPages(doc: any) {
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const pc = doc.getNumberOfPages();
  for (let i = 1; i <= pc; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `SIM GSJA Eben Haezer Surabaya — Dicetak pada ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`,
      14,
      ph - 7
    );
    doc.text(`Halaman ${i} dari ${pc}`, pw - 14, ph - 7, { align: 'right' });
  }
}

export async function exportRADetailToPDF(params: { data: any; items: any[] }) {
  const { data, items } = params;
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const logo = await loadGsjaLogoBase64();

  const status = data?.status || 'Draft';
  const isReviewed = ['Disetujui Penuh', 'Disetujui Sebagian', 'Ditolak', 'Revisi'].includes(status);

  let y = drawKopGSJA(
    doc,
    logo,
    'DETAIL RANCANGAN ANGGARAN (RA)',
    data?.nama_rancangan || 'Dokumen Rancangan Anggaran',
    data?.kode_dokumen || data?.id || 'DRAFT',
    status
  );

  // Metadata Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, y, pw - 28, 22, 2, 2, 'FD');

  const polaLabel = data?.pola_penggunaan === 'Sekali Pakai' ? 'Tunggal' : data?.pola_penggunaan || '-';
  const pelaksanaTgl = formatTanggalPelaksanaan(data?.tanggal_mulai, data?.tanggal_selesai, data?.estimasi_waktu);
  const metaPairs: [string, string, number, number][] = [
    ['Satelit', data?.nama_satelit || '-', 18, y + 6],
    ['Komisi / Unit', data?.nama_komisi || 'Umum (Non-Komisi)', 85, y + 6],
    ['Kategori RA', data?.kategori_ra || '-', 158, y + 6],
    ['Pola Penggunaan', polaLabel, 222, y + 6],
    ['Tahun Anggaran', String(data?.tahun || '-'), 18, y + 15.5],
    ['Tanggal Pelaksanaan', pelaksanaTgl, 85, y + 15.5],
    ['Dibuat Oleh', data?.pembuat || 'Sistem', 158, y + 15.5],
    ['Total Item', `${(items || []).length} item`, 222, y + 15.5],
  ];

  metaPairs.forEach(([label, val, x, py]) => {
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(label.toUpperCase(), x, py);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(String(val).slice(0, 38), x, py + 4);
  });

  y += 26;

  // Normalize items from either View/API or New/Edit form state
  const normalized = (items || []).map((it: any) => {
    const jenis = it.jenis_anggaran || it.jenis || 'Pengeluaran';
    const harga = Number(it.harga_satuan ?? it.harga ?? 0);
    const jumlah = Number(it.jumlah ?? 0);
    const total = Number(it.total ?? jumlah * harga);
    const akunText = it.coa && (!it.kode_akun && !it.nama_akun) ? it.coa : formatAkunRa(it);
    return {
      ...it,
      jenis,
      jumlah,
      harga,
      total,
      akunText: akunText || '-',
    };
  });

  const penItems = normalized.filter((i) => i.jenis === 'Penerimaan');
  const kelItems = normalized.filter((i) => i.jenis !== 'Penerimaan');

  const bodyRows: any[] = [];
  const sectionRows: number[] = [];

  const pushGroup = (label: string, groupItems: any[]) => {
    if (groupItems.length === 0) return;
    sectionRows.push(bodyRows.length);
    bodyRows.push([{ content: label, colSpan: isReviewed ? 10 : 7 }]);
    groupItems.forEach((item, idx) => {
      const uraianFull = item.deskripsi ? `${item.uraian}\n(${item.deskripsi})` : item.uraian;
      const baseRow = [
        idx + 1,
        uraianFull || '-',
        item.akunText,
        item.sumber_dana || '-',
        item.jumlah,
        item.satuan || '-',
        fmt(item.harga),
        fmt(item.total),
      ];
      // When not reviewed, wait — head below uses 8 columns if non-reviewed! Keep consistent col count!
      if (isReviewed) {
        bodyRows.push([
          ...baseRow,
          item.status_item || '-',
          item.nominal_disetujui != null ? fmt(Number(item.nominal_disetujui)) : '-',
          item.catatan_reviewer || '-',
        ]);
      } else {
        bodyRows.push(baseRow);
      }
    });
  };

  const colSpanCount = isReviewed ? 11 : 8;
  const pushGroupAligned = (label: string, groupItems: any[]) => {
    if (groupItems.length === 0) return;
    sectionRows.push(bodyRows.length);
    bodyRows.push([{ content: label, colSpan: colSpanCount }]);
    groupItems.forEach((item, idx) => {
      const uraianFull = item.deskripsi ? `${item.uraian}\n(${item.deskripsi})` : item.uraian;
      const baseRow = [
        idx + 1,
        uraianFull || '-',
        item.akunText,
        item.sumber_dana || '-',
        item.jumlah,
        item.satuan || '-',
        fmt(item.harga),
        fmt(item.total),
      ];
      if (isReviewed) {
        bodyRows.push([
          ...baseRow,
          item.status_item || '-',
          item.nominal_disetujui != null ? fmt(Number(item.nominal_disetujui)) : '-',
          item.catatan_reviewer || '-',
        ]);
      } else {
        bodyRows.push(baseRow);
      }
    });
  };

  pushGroupAligned('↑ PENERIMAAN', penItems);
  pushGroupAligned('↓ PENGELUARAN', kelItems);

  if (bodyRows.length === 0) {
    bodyRows.push([{ content: 'Belum ada item rincian anggaran.', colSpan: colSpanCount }]);
  }

  const headCols = isReviewed
    ? [['No', 'Uraian & Deskripsi', 'Akun COA', 'Sumber Dana', 'Jml', 'Satuan', 'Harga', 'Total Ajuan', 'Status', 'Disetujui', 'Catatan']]
    : [['No', 'Uraian & Deskripsi', 'Akun COA', 'Sumber Dana', 'Jml', 'Satuan', 'Harga', 'Total']];

  const colStyles: Record<number, any> = isReviewed
    ? {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 58 },
        2: { cellWidth: 38 },
        3: { cellWidth: 22 },
        4: { cellWidth: 11, halign: 'center' },
        5: { cellWidth: 16, halign: 'center' },
        6: { cellWidth: 25, halign: 'right' },
        7: { cellWidth: 25, halign: 'right' },
        8: { cellWidth: 18, halign: 'center' },
        9: { cellWidth: 25, halign: 'right' },
        10: { cellWidth: 22 },
      }
    : {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 78 },
        2: { cellWidth: 52 },
        3: { cellWidth: 28 },
        4: { cellWidth: 14, halign: 'center' },
        5: { cellWidth: 22, halign: 'center' },
        6: { cellWidth: 32, halign: 'right' },
        7: { cellWidth: 33, halign: 'right' },
      };

  autoTable(doc, {
    startY: y,
    head: headCols,
    body: bodyRows,
    theme: 'grid',
    styles: { fontSize: 7.5, font: 'helvetica', cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: colStyles,
    didParseCell: (hook: any) => {
      if (hook.section !== 'body') return;
      if (sectionRows.includes(hook.row.index)) {
        const text = String(hook.cell.raw || '');
        const isPen = text.includes('PENERIMAAN');
        hook.cell.styles.fillColor = isPen ? [236, 253, 245] : [254, 242, 242];
        hook.cell.styles.textColor = isPen ? [4, 120, 87] : [185, 28, 28];
        hook.cell.styles.fontStyle = 'bold';
        hook.cell.styles.fontSize = 8;
      }
    },
    margin: { left: 14, right: 14 },
  });

  // Unused helper reference guard
  void pushGroup;

  let endY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 6 : y + 20;
  const ph = doc.internal.pageSize.getHeight();

  const totalP = penItems.reduce((a, c) => a + c.total, 0);
  const totalK = kelItems.reduce((a, c) => a + c.total, 0);
  const totalPAcc = penItems
    .filter((i) => i.status_item === 'ACC')
    .reduce((a, c) => a + Number(c.nominal_disetujui ?? c.total), 0);
  const totalKAcc = kelItems
    .filter((i) => ['ACC', 'ACC_DIPOTONG'].includes(i.status_item))
    .reduce((a, c) => a + Number(c.nominal_disetujui ?? c.total), 0);

  if (endY + 42 > ph - 12) {
    doc.addPage();
    endY = 16;
  }

  // Summary strip
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(14, endY, pw - 28, 16, 2, 2, 'F');

  const summaryCols = isReviewed
    ? [
        ['TOTAL PENERIMAAN (ACC)', fmt(totalPAcc), [52, 211, 153]],
        ['TOTAL PENGELUARAN (ACC)', fmt(totalKAcc), [248, 113, 113]],
        ['PENGAJUAN AWAL', fmt(totalK), [203, 213, 225]],
        ['ESTIMASI SALDO (ACC)', fmt(totalPAcc - totalKAcc), totalPAcc - totalKAcc >= 0 ? [52, 211, 153] : [248, 113, 113]],
      ]
    : [
        ['TOTAL PENERIMAAN', fmt(totalP), [52, 211, 153]],
        ['TOTAL PENGELUARAN', fmt(totalK), [248, 113, 113]],
        ['JUMLAH ITEM', `${normalized.length} item`, [203, 213, 225]],
        ['ESTIMASI SALDO', fmt(totalP - totalK), totalP - totalK >= 0 ? [52, 211, 153] : [248, 113, 113]],
      ];

  const colWidth = (pw - 28) / summaryCols.length;
  summaryCols.forEach(([label, val, rgb], i) => {
    const cx = 18 + i * colWidth;
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(148, 163, 184);
    doc.text(String(label), cx, endY + 5.5);
    doc.setFontSize(10);
    doc.setTextColor((rgb as number[])[0], (rgb as number[])[1], (rgb as number[])[2]);
    doc.text(String(val), cx, endY + 12);
  });

  endY += 20;

  if (isReviewed && data?.catatan_reviewer) {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(67, 56, 202);
    doc.text('Catatan Umum Reviewer:', 14, endY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(String(data.catatan_reviewer), pw - 28);
    doc.text(wrapped, 14, endY + 4.5);
    endY += 6 + wrapped.length * 4;
  }

  // Signature strip
  if (endY + 24 <= ph - 12) {
    const sigY = endY + 4;
    const sigTitles = ['Dibuat Oleh / PIC', 'Mengetahui, Ketua Satelit', 'Disetujui, Majelis / Keuangan'];
    sigTitles.forEach((title, idx) => {
      const sx = 24 + idx * 92;
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(title, sx, sigY);
      doc.line(sx, sigY + 16, sx + 55, sigY + 16);
    });
  }

  drawFooterPages(doc);
  doc.save(`RA_${safeFilename(data?.kode_dokumen || data?.id || 'draft')}.pdf`);
}

export async function exportLPJDetailToPDF(params: {
  kegiatan: any;
  lpj: any;
  items: any[];
  raInfo?: any;
  comparisonData?: any[];
  bertahapData?: any[];
}) {
  const { kegiatan, lpj, items, raInfo, comparisonData = [], bertahapData = [] } = params;
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const logo = await loadGsjaLogoBase64();

  let y = drawKopGSJA(
    doc,
    logo,
    'LAPORAN PERTANGGUNGJAWABAN KEGIATAN (LPJ)',
    kegiatan?.nama_kegiatan || 'Detail Realisasi Kegiatan',
    kegiatan?.kode_kegiatan || String(lpj?.kegiatan_id || '-'),
    lpj?.status_lpj || 'Draft'
  );

  // Info box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, y, pw - 28, 22, 2, 2, 'FD');

  const pelaksana = kegiatan?.nama_komisi || kegiatan?.nama_departemen || kegiatan?.nama_satelit || 'Pusat';
  const refRA = raInfo ? `${raInfo.kode} — ${raInfo.nama} (${raInfo.pola === 'Sekali Pakai' ? 'Tunggal' : raInfo.pola})` : 'Tanpa RA';

  const metaPairs: [string, string, number, number][] = [
    ['Tanggal Pelaksanaan', fmtDateLong(kegiatan?.tanggal_mulai), 18, y + 6],
    ['Waktu', `${fmtTime(kegiatan?.waktu_mulai)} – ${fmtTime(kegiatan?.waktu_selesai)} WIB`, 105, y + 6],
    ['Lokasi', kegiatan?.lokasi_kegiatan || '-', 168, y + 6],
    ['Pelaksana', pelaksana, 232, y + 6],
    ['Referensi Anggaran (RA)', refRA, 18, y + 15.5],
    ['Total Item Realisasi', `${(items || []).length} item`, 232, y + 15.5],
  ];

  metaPairs.forEach(([label, val, x, py]) => {
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(label.toUpperCase(), x, py);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(String(val).slice(0, 70), x, py + 4);
  });

  y += 26;

  if (lpj?.laporan_naratif) {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85);
    doc.text('Laporan Naratif Pelaksanaan:', 14, y + 2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const naratifLines = doc.splitTextToSize(String(lpj.laporan_naratif), pw - 28);
    doc.text(naratifLines, 14, y + 6.5);
    y += 9 + naratifLines.length * 4;
  }

  // Table 1: Rincian Realisasi LPJ
  const penItems = (items || []).filter((i) => i.jenis === 'Penerimaan');
  const kelItems = (items || []).filter((i) => i.jenis !== 'Penerimaan');
  const realisasiBody: any[] = [];
  const realisasiSectionRows: number[] = [];

  const appendRealisasi = (title: string, rows: any[]) => {
    if (!rows.length) return;
    realisasiSectionRows.push(realisasiBody.length);
    realisasiBody.push([{ content: title, colSpan: 7 }]);
    rows.forEach((it, idx) => {
      realisasiBody.push([
        idx + 1,
        it.deskripsi ? `${it.uraian}\n(${it.deskripsi})` : it.uraian || '-',
        it.coaLabel || '-',
        it.sumber_dana || '-',
        `${it.jumlah} ${it.satuan || ''}`.trim(),
        fmt(Number(it.harga || 0)),
        fmt(Number(it.total || 0)),
      ]);
    });
  };

  appendRealisasi('↑ REALISASI PENERIMAAN', penItems);
  appendRealisasi('↓ REALISASI PENGELUARAN / BEBAN', kelItems);
  if (!realisasiBody.length) {
    realisasiBody.push([{ content: 'Belum ada rincian realisasi LPJ.', colSpan: 7 }]);
  }

  autoTable(doc, {
    startY: y,
    head: [['No', 'Uraian Realisasi', 'Akun COA', 'Sumber Dana', 'Volume', 'Harga Satuan', 'Total Realisasi']],
    body: realisasiBody,
    theme: 'grid',
    styles: { fontSize: 7.5, font: 'helvetica', cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 82 },
      2: { cellWidth: 55 },
      3: { cellWidth: 28 },
      4: { cellWidth: 24, halign: 'center' },
      5: { cellWidth: 34, halign: 'right' },
      6: { cellWidth: 36, halign: 'right' },
    },
    didParseCell: (hook: any) => {
      if (hook.section !== 'body') return;
      if (realisasiSectionRows.includes(hook.row.index)) {
        const isPen = String(hook.cell.raw || '').includes('PENERIMAAN');
        hook.cell.styles.fillColor = isPen ? [236, 253, 245] : [254, 242, 242];
        hook.cell.styles.textColor = isPen ? [4, 120, 87] : [185, 28, 28];
        hook.cell.styles.fontStyle = 'bold';
        hook.cell.styles.fontSize = 8;
      }
    },
    margin: { left: 14, right: 14 },
  });

  y = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 5 : y + 20;

  // Table 2: Perbandingan RA vs LPJ (jika tersedia)
  if (raInfo?.pola === 'Bertahap' && bertahapData.length > 0) {
    if (y + 35 > ph - 14) {
      doc.addPage();
      y = 16;
    }
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text('Analisis Serapan Kumulatif — RA Bertahap', 14, y + 3);

    autoTable(doc, {
      startY: y + 5,
      head: [['Akun COA', 'Jenis', 'Plafon Tahunan', 'Terpakai Sblm', 'LPJ Ini', 'Sisa Plafon', 'Status']],
      body: bertahapData.map((r: any) => [
        `${r.kode} — ${r.nama}`,
        r.jenis,
        r.plafon > 0 ? fmt(r.plafon) : '-',
        r.terpakai_sebelumnya > 0 ? fmt(r.terpakai_sebelumnya) : '-',
        r.lpj_ini > 0 ? fmt(r.lpj_ini) : '-',
        fmt(r.sisa),
        r.isOver ? 'Over-budget' : r.pct > 80 ? `Kritis (${r.pct}%)` : `Aman (${r.pct}%)`,
      ]),
      theme: 'grid',
      styles: { fontSize: 7.5, font: 'helvetica', cellPadding: 2 },
      headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 78 },
        1: { cellWidth: 24 },
        2: { cellWidth: 34, halign: 'right' },
        3: { cellWidth: 34, halign: 'right' },
        4: { cellWidth: 34, halign: 'right' },
        5: { cellWidth: 34, halign: 'right' },
        6: { cellWidth: 31, halign: 'center' },
      },
      margin: { left: 14, right: 14 },
    });
    y = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 5 : y + 20;
  } else if (comparisonData.length > 0 && raInfo) {
    if (y + 35 > ph - 14) {
      doc.addPage();
      y = 16;
    }
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text('Perbandingan Rencana Anggaran (RA) vs Realisasi LPJ', 14, y + 3);

    autoTable(doc, {
      startY: y + 5,
      head: [['Akun COA', 'Jenis', 'Uraian RA', 'Total RA', 'Uraian LPJ', 'Total Realisasi', 'Selisih']],
      body: comparisonData.map((r: any) => [
        `${r.kode} — ${r.nama}`,
        r.jenis,
        r.ra_uraian || '-',
        r.ra_total > 0 ? fmt(r.ra_total) : '-',
        r.lpj_uraian || '-',
        r.lpj_total > 0 ? fmt(r.lpj_total) : '-',
        r.lpj_total > 0 || r.ra_total > 0 ? (r.selisih >= 0 ? `+${fmt(r.selisih)}` : fmt(r.selisih)) : '-',
      ]),
      theme: 'grid',
      styles: { fontSize: 7.5, font: 'helvetica', cellPadding: 2 },
      headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 58 },
        1: { cellWidth: 24 },
        2: { cellWidth: 46 },
        3: { cellWidth: 34, halign: 'right' },
        4: { cellWidth: 46 },
        5: { cellWidth: 34, halign: 'right' },
        6: { cellWidth: 27, halign: 'right' },
      },
      margin: { left: 14, right: 14 },
    });
    y = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 5 : y + 20;
  }

  // Summary strip + signatures
  if (y + 42 > ph - 12) {
    doc.addPage();
    y = 16;
  }

  const totalP = penItems.reduce((a, c) => a + Number(c.total || 0), 0);
  const totalK = kelItems.reduce((a, c) => a + Number(c.total || 0), 0);
  const sisa = totalP - totalK;
  const margin = totalP > 0 ? ((totalP - totalK) / totalP) * 100 : 0;

  doc.setFillColor(15, 23, 42);
  doc.roundedRect(14, y, pw - 28, 16, 2, 2, 'F');
  const summaryCols = [
    ['TOTAL PENERIMAAN', fmt(totalP), [52, 211, 153]],
    ['TOTAL PENGELUARAN', fmt(totalK), [248, 113, 113]],
    ['MARGIN', totalP > 0 ? `${margin.toFixed(1)}%` : '-', [255, 255, 255]],
    ['SISA / SURPLUS', fmt(sisa), sisa >= 0 ? [52, 211, 153] : [248, 113, 113]],
  ];
  const colW = (pw - 28) / summaryCols.length;
  summaryCols.forEach(([label, val, rgb], i) => {
    const cx = 18 + i * colW;
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(148, 163, 184);
    doc.text(String(label), cx, y + 5.5);
    doc.setFontSize(10);
    doc.setTextColor((rgb as number[])[0], (rgb as number[])[1], (rgb as number[])[2]);
    doc.text(String(val), cx, y + 12);
  });

  y += 22;
  if (y + 20 <= ph - 12) {
    ['Pelaksana / PIC Kegiatan', 'Bendahara Panitia', 'Menyetujui, Majelis / Reviewer'].forEach((title, idx) => {
      const sx = 24 + idx * 92;
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(title, sx, y);
      doc.line(sx, y + 15, sx + 55, y + 15);
    });
  }

  drawFooterPages(doc);
  doc.save(`LPJ_${safeFilename(kegiatan?.kode_kegiatan || lpj?.kegiatan_id || 'kegiatan')}.pdf`);
}
