import pool from '@/lib/db';

export type LabaRugiMode = 'standar' | 'multi_periode' | 'multi_year';

export type LaporanTab =
  | 'perubahan_ekuitas'
  | 'neraca'
  | 'proyeksi_kas'
  | 'arus_kas'
  | 'laba_rugi'
  | 'realisasi_anggaran';

export interface LaporanFilterParams {
  satelit_id?: number | null;
  start_date: string;
  end_date: string;
  tahun: number;
  laba_rugi_mode?: LabaRugiMode;
}

export interface CoaBalanceRow {
  coa_id: number;
  kode_akun: string;
  nama_akun: string;
  induk_akun_id: number | null;
  grup_laporan: string;
  saldo_normal: string;
  saldo: number;
}

export interface EkuitasAccountRow {
  coa_id: number;
  kode_akun: string;
  nama_akun: string;
  saldo_awal: number;
  penambahan: number;
  pengurangan: number;
  mutasi_bersih: number;
  saldo_akhir: number;
}

export interface PerubahanEkuitasResult {
  start_date: string;
  end_date: string;
  satelit_id: number | null;
  saldo_awal_akun_ekuitas: number;
  surplus_defisit_sebelumnya: number;
  total_ekuitas_awal: number;
  surplus_defisit_berjalan: number;
  total_mutasi_ekuitas_lain: number;
  total_ekuitas_akhir: number;
  akun_ekuitas: EkuitasAccountRow[];
}

export interface NeracaGroup {
  kode_header: string;
  nama_header: string;
  items: {
    coa_id: number;
    kode_akun: string;
    nama_akun: string;
    saldo: number;
    is_synthetic?: boolean;
  }[];
  subtotal: number;
}

export interface NeracaResult {
  start_date: string;
  end_date: string;
  satelit_id: number | null;
  aset: NeracaGroup[];
  liabilitas: NeracaGroup[];
  ekuitas: NeracaGroup[];
  total_aset: number;
  total_liabilitas: number;
  total_ekuitas: number;
  total_liabilitas_ekuitas: number;
  selisih: number;
  is_balanced: boolean;
  surplus_defisit_berjalan: number;
  surplus_defisit_sebelumnya: number;
}

export interface ProyeksiKasResult {
  tahun: number;
  end_date: string;
  satelit_id: number | null;
  kas_bank_accounts: {
    coa_id: number;
    kode_akun: string;
    nama_akun: string;
    saldo: number;
  }[];
  total_kas_bank: number;
  anggaran_pengeluaran_disetujui: number;
  anggaran_penerimaan_disetujui: number;
  realisasi_pengeluaran_aktual: number;
  realisasi_penerimaan_aktual: number;
  sisa_anggaran_pengeluaran: number;
  sisa_proyeksi_penerimaan: number;
  months_elapsed: number;
  remaining_months: number;
  total_kas_masuk_ytd: number;
  total_kas_keluar_ytd: number;
  avg_monthly_burn: number;
  projected_monthly_need: number;
  runway_months: number | null;
  surplus_defisit_kas_vs_sisa_anggaran: number;
  proyeksi_kas_akhir_tahun: number;
  monthly_projection: {
    bulan: number;
    nama_bulan: string;
    aktual_masuk: number;
    aktual_keluar: number;
    proyeksi_kebutuhan: number;
    status_bulan: 'Aktual' | 'Proyeksi';
  }[];
}

export interface ArusKasLine {
  coa_id: number;
  kode_akun: string;
  nama_akun: string;
  arus_masuk: number;
  arus_keluar: number;
  net: number;
}

export interface ArusKasTransferRow {
  jurnal_id: number;
  nomor_referensi: string;
  tanggal_transaksi: string;
  deskripsi: string;
  nominal: number;
}

export interface ArusKasResult {
  start_date: string;
  end_date: string;
  satelit_id: number | null;
  saldo_awal_kas: number;
  operasional: ArusKasLine[];
  investasi: ArusKasLine[];
  pendanaan: ArusKasLine[];
  transfer_antar_kas: ArusKasTransferRow[];
  total_operasional: number;
  total_investasi: number;
  total_pendanaan: number;
  kenaikan_penurunan_kas: number;
  saldo_akhir_kas_hitung: number;
  saldo_akhir_kas_aktual: number;
  selisih_kas: number;
}

export interface LabaRugiRowStandar {
  coa_id: number;
  kode_akun: string;
  nama_akun: string;
  nominal: number;
}

export interface LabaRugiRowMultiPeriode {
  coa_id: number;
  kode_akun: string;
  nama_akun: string;
  months: number[];
  total: number;
}

export interface LabaRugiRowMultiYear {
  coa_id: number;
  kode_akun: string;
  nama_akun: string;
  amounts: Record<number, number>;
  variance_nominal: number;
  variance_pct: number | null;
}

export interface LabaRugiResult {
  mode: LabaRugiMode;
  start_date: string;
  end_date: string;
  tahun: number;
  satelit_id: number | null;
  standar?: {
    sections: {
      key: string;
      title: string;
      jenis: 'Pendapatan' | 'Beban';
      rows: LabaRugiRowStandar[];
      subtotal: number;
    }[];
    total_pendapatan: number;
    total_beban: number;
    surplus_defisit_bersih: number;
  };
  multi_periode?: {
    tahun: number;
    sections: {
      key: string;
      title: string;
      jenis: 'Pendapatan' | 'Beban';
      rows: LabaRugiRowMultiPeriode[];
      subtotal_months: number[];
      subtotal_total: number;
    }[];
    total_pendapatan_months: number[];
    total_pendapatan: number;
    total_beban_months: number[];
    total_beban: number;
    surplus_defisit_months: number[];
    surplus_defisit_total: number;
  };
  multi_year?: {
    years: number[];
    sections: {
      key: string;
      title: string;
      jenis: 'Pendapatan' | 'Beban';
      rows: LabaRugiRowMultiYear[];
      subtotal_years: Record<number, number>;
      variance_nominal: number;
      variance_pct: number | null;
    }[];
    total_pendapatan_years: Record<number, number>;
    total_beban_years: Record<number, number>;
    surplus_defisit_years: Record<number, number>;
    surplus_defisit_variance_nominal: number;
    surplus_defisit_variance_pct: number | null;
  };
}

export interface RealisasiAnggaranRow {
  coa_id: number;
  kode_akun: string;
  nama_akun: string;
  kategori: 'Penerimaan' | 'Pengeluaran';
  anggaran_disetujui: number;
  realisasi_aktual: number;
  selisih: number;
  persentase_serapan: number;
}

export interface RealisasiAnggaranResult {
  tahun: number;
  satelit_id: number | null;
  penerimaan: RealisasiAnggaranRow[];
  pengeluaran: RealisasiAnggaranRow[];
  summary: {
    total_anggaran_penerimaan: number;
    total_realisasi_penerimaan: number;
    serapan_penerimaan_pct: number;
    total_anggaran_pengeluaran: number;
    total_realisasi_pengeluaran: number;
    sisa_plafon_pengeluaran: number;
    serapan_pengeluaran_pct: number;
  };
}

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const APPROVED_RA_STATUSES = ['Disetujui Penuh', 'Disetujui Sebagian', 'Disetujui'];
const APPROVED_ITEM_STATUSES = ['ACC', 'ACC_DIPOTONG', 'Disetujui', 'Disetujui Sebagian'];

function toNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

const KAS_BANK_SQL_PREDICATE = (alias: string) =>
  `(${alias}.kode_akun LIKE '111%' OR ${alias}.kode_akun LIKE '112%')
   AND ${alias}.kode_akun NOT IN ('11198', '11199')
   AND LOWER(${alias}.nama_akun) NOT LIKE '%ayat silang%'
   AND ${alias}.grup_laporan = 'Neraca'
   AND ${alias}.saldo_normal = 'Debit'
   AND ${alias}.tipe_akun = 'Detail'`;

function isKasBankCoa(
  kodeAkun: string,
  namaAkun: string,
  grupLaporan: string,
  saldoNormal: string
): boolean {
  const k = (kodeAkun || '').trim();
  if (k === '11198' || k === '11199') return false;
  if (!(k.startsWith('111') || k.startsWith('112'))) return false;
  if ((namaAkun || '').toLowerCase().includes('ayat silang')) return false;
  return grupLaporan === 'Neraca' && saldoNormal === 'Debit';
}

export class LaporanKeuanganRepository {
  /**
   * Computes net Surplus / (Defisit) across all Laba Rugi COAs for a date condition.
   */
  private async getNetLabaRugi(
    dateOp: 'range' | 'lt',
    startDate: string,
    endDate: string,
    satelitId: number | null | undefined
  ): Promise<number> {
    const conditions: string[] = [
      `j.status = 'Posted'`,
      `c.grup_laporan = 'Laba Rugi'`,
      `c.tipe_akun = 'Detail'`,
    ];
    const values: (string | number)[] = [];
    let idx = 1;

    if (dateOp === 'range') {
      conditions.push(`j.tanggal_transaksi >= $${idx++}`);
      values.push(startDate);
      conditions.push(`j.tanggal_transaksi <= $${idx++}`);
      values.push(endDate);
    } else {
      conditions.push(`j.tanggal_transaksi < $${idx++}`);
      values.push(startDate);
    }

    if (satelitId) {
      conditions.push(`d.satelit_id = $${idx++}`);
      values.push(satelitId);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const res = await pool.query(
      `
      SELECT COALESCE(SUM(
        CASE
          WHEN d.posisi = 'Kredit' THEN d.nominal
          ELSE -d.nominal
        END
      ), 0) AS net_income
      FROM public.buku_besar_jurnal_detail d
      JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
      JOIN public.buku_besar_coa c ON c.id = d.coa_id
      ${where}
      `,
      values
    );

    return toNum(res.rows[0]?.net_income);
  }

  /**
   * #5: Laporan Perubahan Ekuitas Pemilik
   */
  async getPerubahanEkuitas(params: LaporanFilterParams): Promise<PerubahanEkuitasResult> {
    const { start_date, end_date, satelit_id } = params;

    const joinConditions: string[] = [`j.status = 'Posted'`];
    const values: (string | number)[] = [start_date, end_date];
    let idx = 3;

    if (satelit_id) {
      joinConditions.push(`d.satelit_id = $${idx++}`);
      values.push(satelit_id);
    }

    const joinExtra = joinConditions.join(' AND ');

    const eqRes = await pool.query(
      `
      SELECT
        c.id AS coa_id,
        c.kode_akun,
        c.nama_akun,
        c.grup_laporan,
        c.saldo_normal,
        c.saldo_normal,
        COALESCE(SUM(
          CASE
            WHEN j.tanggal_transaksi < $1 AND ${joinExtra} THEN
              CASE WHEN d.posisi = 'Kredit' THEN d.nominal ELSE -d.nominal END
            ELSE 0
          END
        ), 0) AS saldo_awal,
        COALESCE(SUM(
          CASE
            WHEN j.tanggal_transaksi >= $1 AND j.tanggal_transaksi <= $2 AND ${joinExtra}
                 AND d.posisi = 'Kredit' THEN d.nominal
            ELSE 0
          END
        ), 0) AS penambahan,
        COALESCE(SUM(
          CASE
            WHEN j.tanggal_transaksi >= $1 AND j.tanggal_transaksi <= $2 AND ${joinExtra}
                 AND d.posisi = 'Debit' THEN d.nominal
            ELSE 0
          END
        ), 0) AS pengurangan
      FROM public.buku_besar_coa c
      LEFT JOIN public.buku_besar_jurnal_detail d ON d.coa_id = c.id
      LEFT JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
      WHERE c.kode_akun LIKE '3%'
        AND c.tipe_akun = 'Detail'
      GROUP BY c.id, c.kode_akun, c.nama_akun, c.saldo_normal
      ORDER BY c.kode_akun ASC
      `,
      values
    );

    const [surplusSebelumnya, surplusBerjalan] = await Promise.all([
      this.getNetLabaRugi('lt', start_date, end_date, satelit_id),
      this.getNetLabaRugi('range', start_date, end_date, satelit_id),
    ]);

    const akunEkuitas: EkuitasAccountRow[] = eqRes.rows.map((r) => {
      const saldoAwal = toNum(r.saldo_awal);
      const penambahan = toNum(r.penambahan);
      const pengurangan = toNum(r.pengurangan);
      const mutasiBersih = penambahan - pengurangan;
      return {
        coa_id: r.coa_id,
        kode_akun: r.kode_akun,
        nama_akun: r.nama_akun,
        saldo_awal: saldoAwal,
        penambahan,
        pengurangan,
        mutasi_bersih: mutasiBersih,
        saldo_akhir: saldoAwal + mutasiBersih,
      };
    });

    const saldoAwalAkunEkuitas = akunEkuitas.reduce((acc, r) => acc + r.saldo_awal, 0);
    const totalEkuitasAwal = saldoAwalAkunEkuitas + surplusSebelumnya;
    const totalMutasiEkuitasLain = akunEkuitas.reduce((acc, r) => acc + r.mutasi_bersih, 0);
    const totalEkuitasAkhir = totalEkuitasAwal + surplusBerjalan + totalMutasiEkuitasLain;

    return {
      start_date,
      end_date,
      satelit_id: satelit_id ?? null,
      saldo_awal_akun_ekuitas: saldoAwalAkunEkuitas,
      surplus_defisit_sebelumnya: surplusSebelumnya,
      total_ekuitas_awal: totalEkuitasAwal,
      surplus_defisit_berjalan: surplusBerjalan,
      total_mutasi_ekuitas_lain: totalMutasiEkuitasLain,
      total_ekuitas_akhir: totalEkuitasAkhir,
      akun_ekuitas: akunEkuitas,
    };
  }

  /**
   * #6: Neraca (Balance Sheet) per end_date
   */
  async getNeraca(params: LaporanFilterParams): Promise<NeracaResult> {
    const { start_date, end_date, satelit_id } = params;

    const joinConditions: string[] = [
      `j.status = 'Posted'`,
      `j.tanggal_transaksi <= $1`,
    ];
    const values: (string | number)[] = [end_date];
    let idx = 2;

    if (satelit_id) {
      joinConditions.push(`d.satelit_id = $${idx++}`);
      values.push(satelit_id);
    }

    const joinClause = joinConditions.join(' AND ');

    const [coaRes, headerRes, surplusSebelumnya, surplusBerjalan] = await Promise.all([
      pool.query(
        `
        SELECT
          c.id AS coa_id,
          c.kode_akun,
          c.nama_akun,
          c.induk_akun_id,
          c.saldo_normal,
          COALESCE(SUM(
            CASE
              WHEN j.id IS NOT NULL AND ${joinClause} THEN
                CASE WHEN c.kode_akun LIKE '1%'
                  THEN (CASE WHEN d.posisi = 'Debit' THEN d.nominal ELSE -d.nominal END)
                  ELSE (CASE WHEN d.posisi = 'Kredit' THEN d.nominal ELSE -d.nominal END)
                END
              ELSE 0
            END
          ), 0) AS saldo
        FROM public.buku_besar_coa c
        LEFT JOIN public.buku_besar_jurnal_detail d ON d.coa_id = c.id
        LEFT JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
        WHERE c.grup_laporan = 'Neraca'
          AND c.tipe_akun = 'Detail'
        GROUP BY c.id, c.kode_akun, c.nama_akun, c.induk_akun_id, c.saldo_normal
        ORDER BY c.kode_akun ASC
        `,
        values
      ),
      pool.query(
        `SELECT id, kode_akun, nama_akun, induk_akun_id FROM public.buku_besar_coa WHERE grup_laporan = 'Neraca' AND tipe_akun = 'Header' ORDER BY kode_akun ASC`
      ),
      this.getNetLabaRugi('lt', start_date, end_date, satelit_id),
      this.getNetLabaRugi('range', start_date, end_date, satelit_id),
    ]);

    const headerMap = new Map<number, { kode_akun: string; nama_akun: string; induk_akun_id: number | null }>();
    for (const h of headerRes.rows) {
      headerMap.set(h.id, {
        kode_akun: h.kode_akun,
        nama_akun: h.nama_akun,
        induk_akun_id: h.induk_akun_id,
      });
    }

    const resolveGroupMeta = (kodeAkun: string, indukId: number | null): { kode: string; nama: string } => {
      // Walk up to level-2 header (whose parent is root 10000/20000/30000) if available
      let currId = indukId;
      let chosen: { kode_akun: string; nama_akun: string; induk_akun_id: number | null } | undefined;
      let guard = 0;
      while (currId && guard < 6) {
        const h = headerMap.get(currId);
        if (!h) break;
        if (h.induk_akun_id === null) break;
        chosen = h;
        currId = h.induk_akun_id;
        guard++;
      }
      if (chosen) {
        // For Aset (1xxxx), group cleanly into 11000 Aset Lancar vs 12000 Aset Tetap & Investasi
        // For Liabilitas (2xxxx), group into 21000 Jangka Pendek vs 22000 Jangka Panjang
        if (kodeAkun.startsWith('11')) return { kode: '11000', nama: 'Aset Lancar' };
        if (kodeAkun.startsWith('12')) return { kode: '12000', nama: 'Aset Tetap & Investasi' };
        if (kodeAkun.startsWith('21')) return { kode: '21000', nama: 'Liabilitas Jangka Pendek' };
        if (kodeAkun.startsWith('22')) return { kode: '22000', nama: 'Liabilitas Jangka Panjang' };
        return { kode: chosen.kode_akun, nama: chosen.nama_akun };
      }
      if (kodeAkun.startsWith('1')) return { kode: '19000', nama: 'Aset Lainnya' };
      if (kodeAkun.startsWith('2')) return { kode: '29000', nama: 'Liabilitas Lainnya' };
      return { kode: '30000', nama: 'Ekuitas / Aset Neto' };
    };

    const asetMap = new Map<string, NeracaGroup>();
    const liabMap = new Map<string, NeracaGroup>();
    const ekuitasMap = new Map<string, NeracaGroup>();

    for (const r of coaRes.rows) {
      const saldo = toNum(r.saldo);
      const kode: string = r.kode_akun;
      // Show accounts with non-zero balance (so Neraca stays concise; empty accounts won't clutter)
      if (Math.abs(saldo) < 0.005) continue;

      const meta = resolveGroupMeta(kode, r.induk_akun_id);
      const targetMap = kode.startsWith('1') ? asetMap : kode.startsWith('2') ? liabMap : ekuitasMap;

      if (!targetMap.has(meta.kode)) {
        targetMap.set(meta.kode, {
          kode_header: meta.kode,
          nama_header: meta.nama,
          items: [],
          subtotal: 0,
        });
      }
      const grp = targetMap.get(meta.kode)!;
      grp.items.push({
        coa_id: r.coa_id,
        kode_akun: kode,
        nama_akun: r.nama_akun,
        saldo,
      });
      grp.subtotal += saldo;
    }

    // Add Surplus / Defisit Berjalan (and unclosed prior-period if non-zero) into Ekuitas
    if (!ekuitasMap.has('39000')) {
      ekuitasMap.set('39000', {
        kode_header: '39000',
        nama_header: 'Surplus / (Defisit) Aktivitas',
        items: [],
        subtotal: 0,
      });
    }
    const surplusGroup = ekuitasMap.get('39000')!;
    if (Math.abs(surplusSebelumnya) >= 0.005) {
      surplusGroup.items.push({
        coa_id: -1,
        kode_akun: '39001',
        nama_akun: 'Surplus / (Defisit) Periode Sebelumnya (Unclosed)',
        saldo: surplusSebelumnya,
        is_synthetic: true,
      });
      surplusGroup.subtotal += surplusSebelumnya;
    }
    surplusGroup.items.push({
      coa_id: -2,
      kode_akun: '39002',
      nama_akun: 'Surplus / (Defisit) Periode Berjalan',
      saldo: surplusBerjalan,
      is_synthetic: true,
    });
    surplusGroup.subtotal += surplusBerjalan;

    const aset = Array.from(asetMap.values()).sort((a, b) => a.kode_header.localeCompare(b.kode_header));
    const liabilitas = Array.from(liabMap.values()).sort((a, b) => a.kode_header.localeCompare(b.kode_header));
    const ekuitas = Array.from(ekuitasMap.values()).sort((a, b) => a.kode_header.localeCompare(b.kode_header));

    const totalAset = aset.reduce((acc, g) => acc + g.subtotal, 0);
    const totalLiabilitas = liabilitas.reduce((acc, g) => acc + g.subtotal, 0);
    const totalEkuitas = ekuitas.reduce((acc, g) => acc + g.subtotal, 0);
    const totalPasiva = totalLiabilitas + totalEkuitas;
    const selisih = totalAset - totalPasiva;

    return {
      start_date,
      end_date,
      satelit_id: satelit_id ?? null,
      aset,
      liabilitas,
      ekuitas,
      total_aset: totalAset,
      total_liabilitas: totalLiabilitas,
      total_ekuitas: totalEkuitas,
      total_liabilitas_ekuitas: totalPasiva,
      selisih,
      is_balanced: Math.abs(selisih) < 0.01,
      surplus_defisit_berjalan: surplusBerjalan,
      surplus_defisit_sebelumnya: surplusSebelumnya,
    };
  }

  /**
   * #7: Proyeksi Kebutuhan Kas
   */
  async getProyeksiKas(params: LaporanFilterParams): Promise<ProyeksiKasResult> {
    const { tahun, end_date, satelit_id } = params;

    // 1. Saldo Kas & Bank Aktual up to end_date
    const kasJoinConds: string[] = [
      `j.status = 'Posted'`,
      `j.tanggal_transaksi <= $1`,
    ];
    const kasValues: (string | number)[] = [end_date];
    let idxKas = 2;
    if (satelit_id) {
      kasJoinConds.push(`d.satelit_id = $${idxKas++}`);
      kasValues.push(satelit_id);
    }

    const kasRes = await pool.query(
      `
      SELECT
        c.id AS coa_id,
        c.kode_akun,
        c.nama_akun,
        c.grup_laporan,
        c.saldo_normal,
        COALESCE(SUM(
          CASE
            WHEN j.id IS NOT NULL AND ${kasJoinConds.join(' AND ')} THEN
              CASE WHEN d.posisi = 'Debit' THEN d.nominal ELSE -d.nominal END
            ELSE 0
          END
        ), 0) AS saldo
      FROM public.buku_besar_coa c
      LEFT JOIN public.buku_besar_jurnal_detail d ON d.coa_id = c.id
      LEFT JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
      WHERE c.is_active = true
        AND ${KAS_BANK_SQL_PREDICATE('c')}
      GROUP BY c.id, c.kode_akun, c.nama_akun
      ORDER BY c.kode_akun ASC
      `,
      kasValues
    );

    const kasAccounts = kasRes.rows.map((r) => ({
      coa_id: r.coa_id,
      kode_akun: r.kode_akun,
      nama_akun: r.nama_akun,
      saldo: toNum(r.saldo),
    }));
    const totalKasBank = kasAccounts.reduce((acc, r) => acc + r.saldo, 0);

    // 2. Approved Anggaran Tahun berjalan
    const angConds: string[] = [
      `a.tahun = $1`,
      `a.status = ANY($2)`,
      `d.status_item = ANY($3)`,
    ];
    const angValues: (string | number | string[])[] = [
      tahun,
      APPROVED_RA_STATUSES,
      APPROVED_ITEM_STATUSES,
    ];
    let idxAng = 4;
    if (satelit_id) {
      angConds.push(`a.satelit_id = $${idxAng++}`);
      angValues.push(satelit_id);
    }

    const angRes = await pool.query(
      `
      SELECT
        COALESCE(SUM(CASE WHEN d.jenis_anggaran = 'Pengeluaran' THEN COALESCE(d.nominal_disetujui, 0) ELSE 0 END), 0) AS anggaran_pengeluaran,
        COALESCE(SUM(CASE WHEN d.jenis_anggaran = 'Penerimaan'  THEN COALESCE(d.nominal_disetujui, 0) ELSE 0 END), 0) AS anggaran_penerimaan
      FROM public.anggaran_tahunan a
      JOIN public.anggaran_tahunan_detail d ON d.anggaran_tahunan_id = a.id
      WHERE ${angConds.join(' AND ')}
      `,
      angValues
    );

    const anggaranPengeluaran = toNum(angRes.rows[0]?.anggaran_pengeluaran);
    const anggaranPenerimaan = toNum(angRes.rows[0]?.anggaran_penerimaan);

    // 3. Actual Laba Rugi realization for selected year up to end_date
    const realConds: string[] = [
      `j.status = 'Posted'`,
      `EXTRACT(YEAR FROM j.tanggal_transaksi) = $1`,
      `j.tanggal_transaksi <= $2`,
    ];
    const realValues: (string | number)[] = [tahun, end_date];
    let idxReal = 3;
    if (satelit_id) {
      realConds.push(`d.satelit_id = $${idxReal++}`);
      realValues.push(satelit_id);
    }

    const realRes = await pool.query(
      `
      SELECT
        COALESCE(SUM(
          CASE WHEN LEFT(c.kode_akun, 1) IN ('5','6','8') THEN
            (CASE WHEN d.posisi = 'Debit' THEN d.nominal ELSE -d.nominal END)
          ELSE 0 END
        ), 0) AS realisasi_pengeluaran,
        COALESCE(SUM(
          CASE WHEN LEFT(c.kode_akun, 1) IN ('4','7') THEN
            (CASE WHEN d.posisi = 'Kredit' THEN d.nominal ELSE -d.nominal END)
          ELSE 0 END
        ), 0) AS realisasi_penerimaan
      FROM public.buku_besar_jurnal_detail d
      JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
      JOIN public.buku_besar_coa c ON c.id = d.coa_id
      WHERE ${realConds.join(' AND ')}
      `,
      realValues
    );

    const realisasiPengeluaran = Math.max(0, toNum(realRes.rows[0]?.realisasi_pengeluaran));
    const realisasiPenerimaan = Math.max(0, toNum(realRes.rows[0]?.realisasi_penerimaan));

    // 4. Monthly actual cash inflows & outflows for `tahun`
    const monthConds: string[] = [
      `j.status = 'Posted'`,
      `EXTRACT(YEAR FROM j.tanggal_transaksi) = $1`,
      `j.tanggal_transaksi <= $2`,
      KAS_BANK_SQL_PREDICATE('c'),
    ];
    const monthValues: (string | number)[] = [tahun, end_date];
    let idxMonth = 3;
    if (satelit_id) {
      monthConds.push(`d.satelit_id = $${idxMonth++}`);
      monthValues.push(satelit_id);
    }

    const monthRes = await pool.query(
      `
      SELECT
        EXTRACT(MONTH FROM j.tanggal_transaksi)::int AS bulan,
        COALESCE(SUM(CASE WHEN d.posisi = 'Debit'  THEN d.nominal ELSE 0 END), 0) AS kas_masuk,
        COALESCE(SUM(CASE WHEN d.posisi = 'Kredit' THEN d.nominal ELSE 0 END), 0) AS kas_keluar
      FROM public.buku_besar_jurnal_detail d
      JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
      JOIN public.buku_besar_coa c ON c.id = d.coa_id
      WHERE ${monthConds.join(' AND ')}
      GROUP BY EXTRACT(MONTH FROM j.tanggal_transaksi)
      ORDER BY bulan ASC
      `,
      monthValues
    );

    const monthMap = new Map<number, { masuk: number; keluar: number }>();
    for (const r of monthRes.rows) {
      monthMap.set(Number(r.bulan), {
        masuk: toNum(r.kas_masuk),
        keluar: toNum(r.kas_keluar),
      });
    }

    const endDateObj = new Date(end_date);
    const endYear = Number.isNaN(endDateObj.getTime()) ? tahun : endDateObj.getUTCFullYear();
    const endMonth = Number.isNaN(endDateObj.getTime()) ? 12 : endDateObj.getUTCMonth() + 1;

    let monthsElapsed = 12;
    if (tahun > endYear) {
      monthsElapsed = 0;
    } else if (tahun === endYear) {
      monthsElapsed = Math.max(1, Math.min(12, endMonth));
    }
    const remainingMonths = Math.max(0, 12 - monthsElapsed);

    let totalKasMasukYtd = 0;
    let totalKasKeluarYtd = 0;
    monthMap.forEach((v) => {
      totalKasMasukYtd += v.masuk;
      totalKasKeluarYtd += v.keluar;
    });

    const sisaAnggaranPengeluaran = Math.max(0, anggaranPengeluaran - realisasiPengeluaran);
    const sisaProyeksiPenerimaan = Math.max(0, anggaranPenerimaan - realisasiPenerimaan);

    const avgMonthlyBurn = monthsElapsed > 0 ? totalKasKeluarYtd / monthsElapsed : 0;
    const projectedMonthlyNeed =
      remainingMonths > 0 ? sisaAnggaranPengeluaran / remainingMonths : sisaAnggaranPengeluaran;
    const runwayMonths =
      avgMonthlyBurn > 0 ? Math.max(0, totalKasBank / avgMonthlyBurn) : null;
    const surplusDefisitKasVsSisa = totalKasBank - sisaAnggaranPengeluaran;
    const proyeksiKasAkhirTahun = totalKasBank + sisaProyeksiPenerimaan - sisaAnggaranPengeluaran;

    const monthlyProjection = MONTH_NAMES.map((namaBulan, i) => {
      const m = i + 1;
      const actual = monthMap.get(m) || { masuk: 0, keluar: 0 };
      const isFuture = m > monthsElapsed;
      return {
        bulan: m,
        nama_bulan: namaBulan,
        aktual_masuk: actual.masuk,
        aktual_keluar: actual.keluar,
        proyeksi_kebutuhan: isFuture ? projectedMonthlyNeed : 0,
        status_bulan: (isFuture ? 'Proyeksi' : 'Aktual') as 'Aktual' | 'Proyeksi',
      };
    });

    return {
      tahun,
      end_date,
      satelit_id: satelit_id ?? null,
      kas_bank_accounts: kasAccounts,
      total_kas_bank: totalKasBank,
      anggaran_pengeluaran_disetujui: anggaranPengeluaran,
      anggaran_penerimaan_disetujui: anggaranPenerimaan,
      realisasi_pengeluaran_aktual: realisasiPengeluaran,
      realisasi_penerimaan_aktual: realisasiPenerimaan,
      sisa_anggaran_pengeluaran: sisaAnggaranPengeluaran,
      sisa_proyeksi_penerimaan: sisaProyeksiPenerimaan,
      months_elapsed: monthsElapsed,
      remaining_months: remainingMonths,
      total_kas_masuk_ytd: totalKasMasukYtd,
      total_kas_keluar_ytd: totalKasKeluarYtd,
      avg_monthly_burn: avgMonthlyBurn,
      projected_monthly_need: projectedMonthlyNeed,
      runway_months: runwayMonths,
      surplus_defisit_kas_vs_sisa_anggaran: surplusDefisitKasVsSisa,
      proyeksi_kas_akhir_tahun: proyeksiKasAkhirTahun,
      monthly_projection: monthlyProjection,
    };
  }

  /**
   * #8: Laporan Arus Kas (Direct / Counterparty Categorized)
   */
  async getArusKas(params: LaporanFilterParams): Promise<ArusKasResult> {
    const { start_date, end_date, satelit_id } = params;

    const getCashBalanceBefore = async (dateStr: string, inclusive: boolean): Promise<number> => {
      const conds: string[] = [
        `j.status = 'Posted'`,
        inclusive ? `j.tanggal_transaksi <= $1` : `j.tanggal_transaksi < $1`,
        KAS_BANK_SQL_PREDICATE('c'),
      ];
      const vals: (string | number)[] = [dateStr];
      let idx = 2;
      if (satelit_id) {
        conds.push(`d.satelit_id = $${idx++}`);
        vals.push(satelit_id);
      }
      const res = await pool.query(
        `
        SELECT COALESCE(SUM(
          CASE WHEN d.posisi = 'Debit' THEN d.nominal ELSE -d.nominal END
        ), 0) AS saldo
        FROM public.buku_besar_jurnal_detail d
        JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
        JOIN public.buku_besar_coa c ON c.id = d.coa_id
        WHERE ${conds.join(' AND ')}
        `,
        vals
      );
      return toNum(res.rows[0]?.saldo);
    };

    const [saldoAwalKas, saldoAkhirKasAktual] = await Promise.all([
      getCashBalanceBefore(start_date, false),
      getCashBalanceBefore(end_date, true),
    ]);

    // Fetch all details of Posted journals in [start_date, end_date] that touch at least one Kas/Bank line
    const jConds: string[] = [
      `j.status = 'Posted'`,
      `j.tanggal_transaksi >= $1`,
      `j.tanggal_transaksi <= $2`,
      `EXISTS (
        SELECT 1
        FROM public.buku_besar_jurnal_detail kd
        JOIN public.buku_besar_coa kc ON kc.id = kd.coa_id
        WHERE kd.jurnal_id = j.id
          AND ${KAS_BANK_SQL_PREDICATE('kc')}
          ${satelit_id ? 'AND kd.satelit_id = $3' : ''}
      )`,
    ];
    const jVals: (string | number)[] = satelit_id ? [start_date, end_date, satelit_id] : [start_date, end_date];

    const linesRes = await pool.query(
      `
      SELECT
        j.id AS jurnal_id,
        j.nomor_referensi,
        j.tanggal_transaksi,
        j.deskripsi,
        d.coa_id,
        d.satelit_id,
        d.posisi,
        d.nominal,
        c.kode_akun,
        c.nama_akun,
        c.grup_laporan,
        c.saldo_normal
      FROM public.buku_besar_jurnal j
      JOIN public.buku_besar_jurnal_detail d ON d.jurnal_id = j.id
      JOIN public.buku_besar_coa c ON c.id = d.coa_id
      WHERE ${jConds.join(' AND ')}
      ORDER BY j.tanggal_transaksi ASC, j.id ASC, d.id ASC
      `,
      jVals
    );

    type RawLine = {
      jurnal_id: number;
      nomor_referensi: string;
      tanggal_transaksi: string;
      deskripsi: string;
      coa_id: number;
      satelit_id: number | null;
      posisi: 'Debit' | 'Kredit';
      nominal: number;
      kode_akun: string;
      nama_akun: string;
      grup_laporan: string;
      saldo_normal: string;
    };

    const byJournal = new Map<number, RawLine[]>();
    for (const r of linesRes.rows) {
      const item: RawLine = {
        jurnal_id: r.jurnal_id,
        nomor_referensi: r.nomor_referensi,
        tanggal_transaksi: String(r.tanggal_transaksi),
        deskripsi: r.deskripsi || '',
        coa_id: r.coa_id,
        satelit_id: r.satelit_id ? Number(r.satelit_id) : null,
        posisi: r.posisi,
        nominal: toNum(r.nominal),
        kode_akun: r.kode_akun,
        nama_akun: r.nama_akun,
        grup_laporan: r.grup_laporan,
        saldo_normal: r.saldo_normal,
      };
      if (!byJournal.has(item.jurnal_id)) byJournal.set(item.jurnal_id, []);
      byJournal.get(item.jurnal_id)!.push(item);
    }

    const opMap = new Map<number, ArusKasLine>();
    const invMap = new Map<number, ArusKasLine>();
    const penMap = new Map<number, ArusKasLine>();
    const transfers: ArusKasTransferRow[] = [];

    const classifyAktivitas = (kodeAkun: string): 'operasional' | 'investasi' | 'pendanaan' => {
      if (kodeAkun.startsWith('12') || kodeAkun.startsWith('113')) return 'investasi';
      if (kodeAkun.startsWith('22') || kodeAkun.startsWith('3')) return 'pendanaan';
      return 'operasional';
    };

    const addToBucket = (
      aktivitas: 'operasional' | 'investasi' | 'pendanaan',
      coaId: number,
      kodeAkun: string,
      namaAkun: string,
      signedAmount: number
    ) => {
      const target =
        aktivitas === 'investasi' ? invMap : aktivitas === 'pendanaan' ? penMap : opMap;
      if (!target.has(coaId)) {
        target.set(coaId, {
          coa_id: coaId,
          kode_akun: kodeAkun,
          nama_akun: namaAkun,
          arus_masuk: 0,
          arus_keluar: 0,
          net: 0,
        });
      }
      const entry = target.get(coaId)!;
      if (signedAmount >= 0) {
        entry.arus_masuk += signedAmount;
      } else {
        entry.arus_keluar += Math.abs(signedAmount);
      }
      entry.net += signedAmount;
    };

    for (const [jurnalId, rows] of byJournal.entries()) {
      const kasLines = rows.filter(
        (r) =>
          isKasBankCoa(r.kode_akun, r.nama_akun, r.grup_laporan, r.saldo_normal) &&
          (!satelit_id || r.satelit_id === satelit_id)
      );
      const kasNet = kasLines.reduce(
        (acc, r) => acc + (r.posisi === 'Debit' ? r.nominal : -r.nominal),
        0
      );

      let counterparties = rows.filter(
        (r) => !isKasBankCoa(r.kode_akun, r.nama_akun, r.grup_laporan, r.saldo_normal)
      );
      if (satelit_id) {
        const sameSatelit = counterparties.filter((r) => r.satelit_id === satelit_id);
        if (sameSatelit.length > 0) counterparties = sameSatelit;
      }

      if (counterparties.length === 0) {
        // Internal Kas/Bank transfer
        const nominalTransfer = kasLines.reduce(
          (acc, r) => acc + (r.posisi === 'Debit' ? r.nominal : 0),
          0
        );
        transfers.push({
          jurnal_id: jurnalId,
          nomor_referensi: rows[0].nomor_referensi,
          tanggal_transaksi: rows[0].tanggal_transaksi,
          deskripsi: rows[0].deskripsi,
          nominal: nominalTransfer || Math.abs(kasNet),
        });
        // If satelit filter created an unbalanced cross-satelit transfer, record net effect in pendanaan
        if (Math.abs(kasNet) >= 0.01) {
          addToBucket('pendanaan', -99, '11190', 'Transfer Kas Antar Satelit', kasNet);
        }
        continue;
      }

      const rawTotal = counterparties.reduce(
        (acc, r) => acc + (r.posisi === 'Kredit' ? r.nominal : -r.nominal),
        0
      );

      // Preserve exact cash impact per journal even on mixed settlement or cross-satelit entries
      const exactMatch = Math.abs(rawTotal - kasNet) < 0.01;
      if (exactMatch) {
        for (const cp of counterparties) {
          const signed = cp.posisi === 'Kredit' ? cp.nominal : -cp.nominal;
          addToBucket(classifyAktivitas(cp.kode_akun), cp.coa_id, cp.kode_akun, cp.nama_akun, signed);
        }
      } else if (Math.abs(rawTotal) >= 0.01) {
        const ratio = kasNet / rawTotal;
        for (const cp of counterparties) {
          const signed = (cp.posisi === 'Kredit' ? cp.nominal : -cp.nominal) * ratio;
          addToBucket(classifyAktivitas(cp.kode_akun), cp.coa_id, cp.kode_akun, cp.nama_akun, signed);
        }
      } else if (Math.abs(kasNet) >= 0.01) {
        // Equal offsetting non-cash debits & credits alongside net cash movement
        const firstCp = counterparties[0];
        addToBucket(
          classifyAktivitas(firstCp.kode_akun),
          firstCp.coa_id,
          firstCp.kode_akun,
          firstCp.nama_akun,
          kasNet
        );
      }
    }

    const sortLines = (m: Map<number, ArusKasLine>) =>
      Array.from(m.values()).sort((a, b) => a.kode_akun.localeCompare(b.kode_akun));

    const operasional = sortLines(opMap);
    const investasi = sortLines(invMap);
    const pendanaan = sortLines(penMap);

    const totalOperasional = operasional.reduce((acc, r) => acc + r.net, 0);
    const totalInvestasi = investasi.reduce((acc, r) => acc + r.net, 0);
    const totalPendanaan = pendanaan.reduce((acc, r) => acc + r.net, 0);
    const kenaikanPenurunanKas = totalOperasional + totalInvestasi + totalPendanaan;
    const saldoAkhirKasHitung = saldoAwalKas + kenaikanPenurunanKas;
    const selisihKas = saldoAkhirKasAktual - saldoAkhirKasHitung;

    return {
      start_date,
      end_date,
      satelit_id: satelit_id ?? null,
      saldo_awal_kas: saldoAwalKas,
      operasional,
      investasi,
      pendanaan,
      transfer_antar_kas: transfers,
      total_operasional: totalOperasional,
      total_investasi: totalInvestasi,
      total_pendanaan: totalPendanaan,
      kenaikan_penurunan_kas: kenaikanPenurunanKas,
      saldo_akhir_kas_hitung: saldoAkhirKasHitung,
      saldo_akhir_kas_aktual: saldoAkhirKasAktual,
      selisih_kas: selisihKas,
    };
  }

  /**
   * #9: Laba Rugi 3 Menu (Standar, Multi Periode Jan..Des, Multi Year 3 tahun)
   */
  async getLabaRugi(params: LaporanFilterParams): Promise<LabaRugiResult> {
    const mode: LabaRugiMode = params.laba_rugi_mode || 'standar';
    const { start_date, end_date, tahun, satelit_id } = params;

    const sectionDefs: { key: string; prefix: string; title: string; jenis: 'Pendapatan' | 'Beban' }[] = [
      { key: '4', prefix: '4', title: 'Pendapatan Operasional', jenis: 'Pendapatan' },
      { key: '5', prefix: '5', title: 'Beban Pelayanan', jenis: 'Beban' },
      { key: '6', prefix: '6', title: 'Beban Operasional Kantor', jenis: 'Beban' },
      { key: '7', prefix: '7', title: 'Pendapatan di Luar Usaha', jenis: 'Pendapatan' },
      { key: '8', prefix: '8', title: 'Beban di Luar Usaha', jenis: 'Beban' },
    ];

    if (mode === 'standar') {
      const conds: string[] = [
        `j.status = 'Posted'`,
        `j.tanggal_transaksi >= $1`,
        `j.tanggal_transaksi <= $2`,
      ];
      const vals: (string | number)[] = [start_date, end_date];
      let idx = 3;
      if (satelit_id) {
        conds.push(`d.satelit_id = $${idx++}`);
        vals.push(satelit_id);
      }

      const res = await pool.query(
        `
        SELECT
          c.id AS coa_id,
          c.kode_akun,
          c.nama_akun,
          c.saldo_normal,
          COALESCE(SUM(
            CASE
              WHEN j.id IS NOT NULL AND ${conds.join(' AND ')} THEN
                CASE WHEN LEFT(c.kode_akun, 1) IN ('4', '7')
                  THEN (CASE WHEN d.posisi = 'Kredit' THEN d.nominal ELSE -d.nominal END)
                  ELSE (CASE WHEN d.posisi = 'Debit' THEN d.nominal ELSE -d.nominal END)
                END
              ELSE 0
            END
          ), 0) AS nominal
        FROM public.buku_besar_coa c
        LEFT JOIN public.buku_besar_jurnal_detail d ON d.coa_id = c.id
        LEFT JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
        WHERE c.grup_laporan = 'Laba Rugi'
          AND c.tipe_akun = 'Detail'
        GROUP BY c.id, c.kode_akun, c.nama_akun, c.saldo_normal
        ORDER BY c.kode_akun ASC
        `,
        vals
      );

      const sections = sectionDefs.map((sec) => {
        const rows: LabaRugiRowStandar[] = res.rows
          .filter((r) => String(r.kode_akun).startsWith(sec.prefix) && Math.abs(toNum(r.nominal)) >= 0.005)
          .map((r) => ({
            coa_id: r.coa_id,
            kode_akun: r.kode_akun,
            nama_akun: r.nama_akun,
            nominal: toNum(r.nominal),
          }));
        const subtotal = rows.reduce((acc, r) => acc + r.nominal, 0);
        return { key: sec.key, title: sec.title, jenis: sec.jenis, rows, subtotal };
      });

      const totalPendapatan = sections
        .filter((s) => s.jenis === 'Pendapatan')
        .reduce((acc, s) => acc + s.subtotal, 0);
      const totalBeban = sections
        .filter((s) => s.jenis === 'Beban')
        .reduce((acc, s) => acc + s.subtotal, 0);

      return {
        mode,
        start_date,
        end_date,
        tahun,
        satelit_id: satelit_id ?? null,
        standar: {
          sections,
          total_pendapatan: totalPendapatan,
          total_beban: totalBeban,
          surplus_defisit_bersih: totalPendapatan - totalBeban,
        },
      };
    }

    if (mode === 'multi_periode') {
      const conds: string[] = [
        `j.status = 'Posted'`,
        `EXTRACT(YEAR FROM j.tanggal_transaksi) = $1`,
      ];
      const vals: (string | number)[] = [tahun];
      let idx = 2;
      if (satelit_id) {
        conds.push(`d.satelit_id = $${idx++}`);
        vals.push(satelit_id);
      }

      const res = await pool.query(
        `
        SELECT
          c.id AS coa_id,
          c.kode_akun,
          c.nama_akun,
          c.saldo_normal,
          EXTRACT(MONTH FROM j.tanggal_transaksi)::int AS bulan,
          COALESCE(SUM(
            CASE WHEN LEFT(c.kode_akun, 1) IN ('4', '7')
              THEN (CASE WHEN d.posisi = 'Kredit' THEN d.nominal ELSE -d.nominal END)
              ELSE (CASE WHEN d.posisi = 'Debit' THEN d.nominal ELSE -d.nominal END)
            END
          ), 0) AS nominal
        FROM public.buku_besar_jurnal_detail d
        JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
        JOIN public.buku_besar_coa c ON c.id = d.coa_id
        WHERE ${conds.join(' AND ')}
          AND c.grup_laporan = 'Laba Rugi'
          AND c.tipe_akun = 'Detail'
        GROUP BY c.id, c.kode_akun, c.nama_akun, c.saldo_normal, EXTRACT(MONTH FROM j.tanggal_transaksi)
        ORDER BY c.kode_akun ASC
        `,
        vals
      );

      const coaMap = new Map<number, LabaRugiRowMultiPeriode>();
      for (const r of res.rows) {
        if (!coaMap.has(r.coa_id)) {
          coaMap.set(r.coa_id, {
            coa_id: r.coa_id,
            kode_akun: r.kode_akun,
            nama_akun: r.nama_akun,
            months: Array(12).fill(0),
            total: 0,
          });
        }
        const row = coaMap.get(r.coa_id)!;
        const mIdx = Number(r.bulan) - 1;
        if (mIdx >= 0 && mIdx < 12) {
          const val = toNum(r.nominal);
          row.months[mIdx] += val;
          row.total += val;
        }
      }

      const allRows = Array.from(coaMap.values()).filter((r) => Math.abs(r.total) >= 0.005 || r.months.some((m) => Math.abs(m) >= 0.005));

      const sections = sectionDefs.map((sec) => {
        const rows = allRows.filter((r) => r.kode_akun.startsWith(sec.prefix));
        const subtotalMonths = Array(12).fill(0);
        let subtotalTotal = 0;
        for (const r of rows) {
          for (let i = 0; i < 12; i++) subtotalMonths[i] += r.months[i];
          subtotalTotal += r.total;
        }
        return {
          key: sec.key,
          title: sec.title,
          jenis: sec.jenis,
          rows,
          subtotal_months: subtotalMonths,
          subtotal_total: subtotalTotal,
        };
      });

      const totalPendapatanMonths = Array(12).fill(0);
      const totalBebanMonths = Array(12).fill(0);
      let totalPendapatan = 0;
      let totalBeban = 0;

      for (const sec of sections) {
        if (sec.jenis === 'Pendapatan') {
          for (let i = 0; i < 12; i++) totalPendapatanMonths[i] += sec.subtotal_months[i];
          totalPendapatan += sec.subtotal_total;
        } else {
          for (let i = 0; i < 12; i++) totalBebanMonths[i] += sec.subtotal_months[i];
          totalBeban += sec.subtotal_total;
        }
      }

      const surplusMonths = totalPendapatanMonths.map((p, i) => p - totalBebanMonths[i]);

      return {
        mode,
        start_date,
        end_date,
        tahun,
        satelit_id: satelit_id ?? null,
        multi_periode: {
          tahun,
          sections,
          total_pendapatan_months: totalPendapatanMonths,
          total_pendapatan: totalPendapatan,
          total_beban_months: totalBebanMonths,
          total_beban: totalBeban,
          surplus_defisit_months: surplusMonths,
          surplus_defisit_total: totalPendapatan - totalBeban,
        },
      };
    }

    // Multi Year: tahun - 2, tahun - 1, tahun
    const years = [tahun - 2, tahun - 1, tahun];
    const conds: string[] = [
      `j.status = 'Posted'`,
      `EXTRACT(YEAR FROM j.tanggal_transaksi)::int = ANY($1)`,
    ];
    const vals: (number[] | number)[] = [years];
    let idx = 2;
    if (satelit_id) {
      conds.push(`d.satelit_id = $${idx++}`);
      vals.push(satelit_id);
    }

    const res = await pool.query(
      `
      SELECT
        c.id AS coa_id,
        c.kode_akun,
        c.nama_akun,
        c.grup_laporan,
        c.saldo_normal,
        c.saldo_normal,
        EXTRACT(YEAR FROM j.tanggal_transaksi)::int AS tahun,
        COALESCE(SUM(
          CASE WHEN LEFT(c.kode_akun, 1) IN ('4', '7')
            THEN (CASE WHEN d.posisi = 'Kredit' THEN d.nominal ELSE -d.nominal END)
            ELSE (CASE WHEN d.posisi = 'Debit' THEN d.nominal ELSE -d.nominal END)
          END
        ), 0) AS nominal
      FROM public.buku_besar_jurnal_detail d
      JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
      JOIN public.buku_besar_coa c ON c.id = d.coa_id
      WHERE ${conds.join(' AND ')}
        AND c.grup_laporan = 'Laba Rugi'
        AND c.tipe_akun = 'Detail'
      GROUP BY c.id, c.kode_akun, c.nama_akun, c.saldo_normal, EXTRACT(YEAR FROM j.tanggal_transaksi)
      ORDER BY c.kode_akun ASC
      `,
      vals
    );

    const coaMap = new Map<number, { coa_id: number; kode_akun: string; nama_akun: string; amounts: Record<number, number> }>();
    for (const r of res.rows) {
      if (!coaMap.has(r.coa_id)) {
        coaMap.set(r.coa_id, {
          coa_id: r.coa_id,
          kode_akun: r.kode_akun,
          nama_akun: r.nama_akun,
          amounts: { [years[0]]: 0, [years[1]]: 0, [years[2]]: 0 },
        });
      }
      const row = coaMap.get(r.coa_id)!;
      row.amounts[Number(r.tahun)] = toNum(r.nominal);
    }

    const calcVariancePct = (curr: number, prev: number): number | null => {
      if (Math.abs(prev) < 0.005) return null;
      return ((curr - prev) / Math.abs(prev)) * 100;
    };

    const allRows: LabaRugiRowMultiYear[] = Array.from(coaMap.values())
      .filter((r) => years.some((y) => Math.abs(r.amounts[y] || 0) >= 0.005))
      .map((r) => {
        const curr = r.amounts[tahun] || 0;
        const prev = r.amounts[tahun - 1] || 0;
        return {
          ...r,
          variance_nominal: curr - prev,
          variance_pct: calcVariancePct(curr, prev),
        };
      });

    const sections = sectionDefs.map((sec) => {
      const rows = allRows.filter((r) => r.kode_akun.startsWith(sec.prefix));
      const subtotalYears: Record<number, number> = {};
      for (const y of years) {
        subtotalYears[y] = rows.reduce((acc, r) => acc + (r.amounts[y] || 0), 0);
      }
      const varNom = (subtotalYears[tahun] || 0) - (subtotalYears[tahun - 1] || 0);
      return {
        key: sec.key,
        title: sec.title,
        jenis: sec.jenis,
        rows,
        subtotal_years: subtotalYears,
        variance_nominal: varNom,
        variance_pct: calcVariancePct(subtotalYears[tahun] || 0, subtotalYears[tahun - 1] || 0),
      };
    });

    const totalPendapatanYears: Record<number, number> = {};
    const totalBebanYears: Record<number, number> = {};
    const surplusYears: Record<number, number> = {};
    for (const y of years) {
      totalPendapatanYears[y] = sections
        .filter((s) => s.jenis === 'Pendapatan')
        .reduce((acc, s) => acc + (s.subtotal_years[y] || 0), 0);
      totalBebanYears[y] = sections
        .filter((s) => s.jenis === 'Beban')
        .reduce((acc, s) => acc + (s.subtotal_years[y] || 0), 0);
      surplusYears[y] = totalPendapatanYears[y] - totalBebanYears[y];
    }

    return {
      mode,
      start_date,
      end_date,
      tahun,
      satelit_id: satelit_id ?? null,
      multi_year: {
        years,
        sections,
        total_pendapatan_years: totalPendapatanYears,
        total_beban_years: totalBebanYears,
        surplus_defisit_years: surplusYears,
        surplus_defisit_variance_nominal: (surplusYears[tahun] || 0) - (surplusYears[tahun - 1] || 0),
        surplus_defisit_variance_pct: calcVariancePct(
          surplusYears[tahun] || 0,
          surplusYears[tahun - 1] || 0
        ),
      },
    };
  }

  /**
   * #10: Laporan Realisasi Anggaran (Anggaran Disetujui vs Realisasi Jurnal Posted)
   */
  async getRealisasiAnggaran(params: LaporanFilterParams): Promise<RealisasiAnggaranResult> {
    const { tahun, satelit_id } = params;

    const angConds: string[] = [
      `a.tahun = $1`,
      `a.status = ANY($2)`,
      `d.status_item = ANY($3)`,
    ];
    const angVals: (number | string[])[] = [tahun, APPROVED_RA_STATUSES, APPROVED_ITEM_STATUSES];
    let idxAng = 4;
    if (satelit_id) {
      angConds.push(`a.satelit_id = $${idxAng++}`);
      angVals.push(satelit_id);
    }

    const realConds: string[] = [
      `j.status = 'Posted'`,
      `EXTRACT(YEAR FROM j.tanggal_transaksi) = $1`,
    ];
    const realVals: number[] = [tahun];
    let idxReal = 2;
    if (satelit_id) {
      realConds.push(`det.satelit_id = $${idxReal++}`);
      realVals.push(satelit_id);
    }

    const angRes = await pool.query(
      `
      SELECT
        COALESCE(c.id, 0) AS coa_id,
        COALESCE(c.kode_akun, 'UNMAPPED') AS kode_akun,
        COALESCE(c.nama_akun, 'Anggaran Belum Dipetakan ke COA') AS nama_akun,
        d.jenis_anggaran,
        COALESCE(SUM(COALESCE(d.nominal_disetujui, 0)), 0) AS anggaran_disetujui
      FROM public.anggaran_tahunan a
      JOIN public.anggaran_tahunan_detail d ON d.anggaran_tahunan_id = a.id
      LEFT JOIN public.buku_besar_coa c ON c.id = d.coa_id
      WHERE ${angConds.join(' AND ')}
      GROUP BY COALESCE(c.id, 0), COALESCE(c.kode_akun, 'UNMAPPED'), COALESCE(c.nama_akun, 'Anggaran Belum Dipetakan ke COA'), d.jenis_anggaran
      ORDER BY kode_akun ASC
      `,
      angVals
    );

    const budgetCoaIds: number[] = Array.from(
      new Set(
        angRes.rows
          .map((r) => Number(r.coa_id))
          .filter((id) => Number.isInteger(id) && id > 0)
      )
    );

    const realCoaFilter =
      budgetCoaIds.length > 0
        ? `(c.grup_laporan = 'Laba Rugi' OR c.id = ANY($${idxReal++}))`
        : `c.grup_laporan = 'Laba Rugi'`;
    const realQueryVals: (number | number[])[] =
      budgetCoaIds.length > 0 ? [...realVals, budgetCoaIds] : realVals;

    const realRes = await pool.query(
      `
      SELECT
        c.id AS coa_id,
        c.kode_akun,
        c.nama_akun,
        c.grup_laporan,
        c.saldo_normal,
        COALESCE(SUM(
          CASE
            WHEN c.grup_laporan = 'Laba Rugi' THEN
              CASE WHEN LEFT(c.kode_akun, 1) IN ('4', '7')
                THEN (CASE WHEN det.posisi = 'Kredit' THEN det.nominal ELSE -det.nominal END)
                ELSE (CASE WHEN det.posisi = 'Debit' THEN det.nominal ELSE -det.nominal END)
              END
            ELSE
              CASE WHEN c.saldo_normal = 'Kredit'
                THEN (CASE WHEN det.posisi = 'Kredit' THEN det.nominal ELSE -det.nominal END)
                ELSE (CASE WHEN det.posisi = 'Debit' THEN det.nominal ELSE -det.nominal END)
              END
          END
        ), 0) AS realisasi_aktual
      FROM public.buku_besar_jurnal_detail det
      JOIN public.buku_besar_jurnal j ON j.id = det.jurnal_id
      JOIN public.buku_besar_coa c ON c.id = det.coa_id
      WHERE ${realConds.join(' AND ')}
        AND ${realCoaFilter}
      GROUP BY c.id, c.kode_akun, c.nama_akun, c.grup_laporan, c.saldo_normal
      ORDER BY c.kode_akun ASC
      `,
      realQueryVals
    );

    const realMap = new Map<number, { kode_akun: string; nama_akun: string; realisasi: number }>();
    for (const r of realRes.rows) {
      realMap.set(r.coa_id, {
        kode_akun: r.kode_akun,
        nama_akun: r.nama_akun,
        realisasi: toNum(r.realisasi_aktual),
      });
    }

    const merged = new Map<string, RealisasiAnggaranRow>();
    const coaAngCount = new Map<number, number>();
    for (const a of angRes.rows) {
      coaAngCount.set(a.coa_id, (coaAngCount.get(a.coa_id) || 0) + 1);
    }
    const assignedRealCoa = new Set<number>();

    for (const a of angRes.rows) {
      const kategori: 'Penerimaan' | 'Pengeluaran' =
        a.jenis_anggaran === 'Penerimaan' ? 'Penerimaan' : 'Pengeluaran';
      const key = `${a.coa_id}_${kategori}`;
      const anggaran = toNum(a.anggaran_disetujui);
      const realInfo = a.coa_id > 0 ? realMap.get(a.coa_id) : undefined;
      const isNaturalIncome = String(a.kode_akun).startsWith('4') || String(a.kode_akun).startsWith('7');
      const naturalKategori: 'Penerimaan' | 'Pengeluaran' = isNaturalIncome ? 'Penerimaan' : 'Pengeluaran';
      const allowReal =
        realInfo &&
        !assignedRealCoa.has(a.coa_id) &&
        ((coaAngCount.get(a.coa_id) || 0) === 1 || kategori === naturalKategori);
      const realisasi = allowReal && realInfo ? realInfo.realisasi : 0;
      if (allowReal) assignedRealCoa.add(a.coa_id);
      const selisih = kategori === 'Pengeluaran' ? anggaran - realisasi : realisasi - anggaran;
      const pct = anggaran > 0 ? (realisasi / anggaran) * 100 : 0;

      merged.set(key, {
        coa_id: a.coa_id,
        kode_akun: a.kode_akun,
        nama_akun: a.nama_akun,
        kategori,
        anggaran_disetujui: anggaran,
        realisasi_aktual: realisasi,
        selisih,
        persentase_serapan: Number.isFinite(pct) ? pct : 0,
      });
    }

    // Include Laba Rugi COAs that have posted journal realization even if unbudgeted
    for (const [coaId, info] of realMap.entries()) {
      if (Math.abs(info.realisasi) < 0.005) continue;
      const isIncome = info.kode_akun.startsWith('4') || info.kode_akun.startsWith('7');
      const kategori: 'Penerimaan' | 'Pengeluaran' = isIncome ? 'Penerimaan' : 'Pengeluaran';
      const key = `${coaId}_${kategori}`;
      if (!merged.has(key)) {
        const selisih = kategori === 'Pengeluaran' ? -info.realisasi : info.realisasi;
        merged.set(key, {
          coa_id: coaId,
          kode_akun: info.kode_akun,
          nama_akun: info.nama_akun,
          kategori,
          anggaran_disetujui: 0,
          realisasi_aktual: info.realisasi,
          selisih,
          persentase_serapan: 0,
        });
      }
    }

    const rows = Array.from(merged.values()).sort((a, b) => a.kode_akun.localeCompare(b.kode_akun));
    const penerimaan = rows.filter((r) => r.kategori === 'Penerimaan');
    const pengeluaran = rows.filter((r) => r.kategori === 'Pengeluaran');

    const totalAngPen = penerimaan.reduce((acc, r) => acc + r.anggaran_disetujui, 0);
    const totalRealPen = penerimaan.reduce((acc, r) => acc + r.realisasi_aktual, 0);
    const totalAngPeng = pengeluaran.reduce((acc, r) => acc + r.anggaran_disetujui, 0);
    const totalRealPeng = pengeluaran.reduce((acc, r) => acc + r.realisasi_aktual, 0);

    return {
      tahun,
      satelit_id: satelit_id ?? null,
      penerimaan,
      pengeluaran,
      summary: {
        total_anggaran_penerimaan: totalAngPen,
        total_realisasi_penerimaan: totalRealPen,
        serapan_penerimaan_pct: totalAngPen > 0 ? (totalRealPen / totalAngPen) * 100 : 0,
        total_anggaran_pengeluaran: totalAngPeng,
        total_realisasi_pengeluaran: totalRealPeng,
        sisa_plafon_pengeluaran: totalAngPeng - totalRealPeng,
        serapan_pengeluaran_pct: totalAngPeng > 0 ? (totalRealPeng / totalAngPeng) * 100 : 0,
      },
    };
  }
}
