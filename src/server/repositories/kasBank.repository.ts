import type { PoolClient } from 'pg';
import pool from '@/lib/db';

export type KasBankJenis = 'PEMBAYARAN' | 'PENERIMAAN' | 'TRANSFER';
export type KasBankStatus = 'Draft' | 'Posted' | 'Void';

export interface KasBankRincianBaris {
  coa_id: number;
  kode_akun?: string;
  nama_akun?: string;
  satelit_id?: number | null;
  departemen_id?: number | null;
  komisi_id?: number | null;
  kegiatan_id?: number | null;
  nominal: number;
  keterangan_baris?: string | null;
}

export interface KasBankTransaksiRow {
  id: number;
  nomor_dokumen: string;
  jenis: KasBankJenis;
  tanggal_transaksi: string;
  akun_kas_coa_id: number;
  akun_tujuan_coa_id: number | null;
  satelit_id: number | null;
  pihak_terkait: string | null;
  keterangan: string | null;
  rincian_baris: KasBankRincianBaris[];
  total_nominal: number;
  status: KasBankStatus;
  jurnal_id: number | null;
  is_reconciled: boolean;
  reconciled_at: string | null;
  reconciled_by: number | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  akun_kas_kode?: string;
  akun_kas_nama?: string;
  akun_tujuan_kode?: string | null;
  akun_tujuan_nama?: string | null;
  nama_satelit?: string | null;
  kode_satelit?: string | null;
  jurnal_nomor_referensi?: string | null;
  jurnal_status?: string | null;
  created_by_name?: string | null;
  reconciled_by_name?: string | null;
}

export interface KasBankFilterParams {
  jenis?: KasBankJenis;
  status?: string;
  akun_kas_coa_id?: number;
  satelit_id?: number;
  start_date?: string;
  end_date?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface CreateKasBankInput {
  jenis: KasBankJenis;
  tanggal_transaksi: string;
  akun_kas_coa_id: number;
  akun_tujuan_coa_id?: number | null;
  satelit_id?: number | null;
  pihak_terkait?: string | null;
  keterangan?: string | null;
  rincian_baris?: KasBankRincianBaris[];
  total_nominal?: number;
  status?: 'Draft' | 'Posted';
}

export interface UpdateKasBankInput extends CreateKasBankInput {
  id: number;
}

export interface RekonsiliasiFilterParams {
  akun_kas_coa_id: number;
  start_date?: string;
  end_date?: string;
  satelit_id?: number;
  reconcile_status?: 'all' | 'reconciled' | 'unreconciled';
}

export interface RekonsiliasiItem extends KasBankTransaksiRow {
  mutasi_posisi: 'Masuk' | 'Keluar';
  mutasi_nominal: number;
}

export interface RekonsiliasiSummary {
  akun: {
    id: number;
    kode_akun: string;
    nama_akun: string;
    grup_laporan: string;
    saldo_normal: string;
  };
  saldo_buku: number;
  saldo_buku_kas_bank: number;
  saldo_rekonsiliasi: number;
  total_masuk: number;
  total_keluar: number;
  total_masuk_reconciled: number;
  total_keluar_reconciled: number;
  jumlah_transaksi: number;
  jumlah_reconciled: number;
  jumlah_unreconciled: number;
  selisih_belum_rekonsiliasi: number;
}

interface JournalLineSpec {
  coa_id: number;
  satelit_id: number | null;
  departemen_id: number | null;
  komisi_id: number | null;
  kegiatan_id: number | null;
  posisi: 'Debit' | 'Kredit';
  nominal: number;
  keterangan_baris: string | null;
}

interface CoaRecord {
  id: number;
  kode_akun: string;
  nama_akun: string;
  grup_laporan: string;
  tipe_akun: string;
  saldo_normal: string;
  is_active: boolean;
}

export class KasBankValidationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'KasBankValidationError';
    this.statusCode = statusCode;
  }
}

const DOC_PREFIX_BY_JENIS: Record<KasBankJenis, string> = {
  PEMBAYARAN: 'KK',
  PENERIMAAN: 'KM',
  TRANSFER: 'KT',
};

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function isKasBankCoaRecord(coa: {
  kode_akun: string;
  nama_akun: string;
  grup_laporan: string;
  tipe_akun: string;
  saldo_normal: string;
  is_active: boolean;
}): boolean {
  const k = (coa.kode_akun || '').trim();
  if (k === '11198' || k === '11199') return false;
  if (/ayat silang/i.test(coa.nama_akun || '')) return false;
  return (
    Boolean(coa.is_active) &&
    coa.tipe_akun === 'Detail' &&
    coa.grup_laporan === 'Neraca' &&
    coa.saldo_normal === 'Debit' &&
    (k.startsWith('111') || k.startsWith('112'))
  );
}

function parseDateParts(dateStr: string): { yy: string; mm: string } {
  const clean = String(dateStr || '').slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3 && parts[0].length === 4 && parts[1].length === 2) {
    return { yy: parts[0].slice(-2), mm: parts[1] };
  }
  const now = new Date();
  return {
    yy: String(now.getFullYear()).slice(-2),
    mm: String(now.getMonth() + 1).padStart(2, '0'),
  };
}

function normalizeRow(row: Record<string, unknown>): KasBankTransaksiRow {
  const rincianRaw = row.rincian_baris;
  const rincian: KasBankRincianBaris[] = Array.isArray(rincianRaw)
    ? (rincianRaw as KasBankRincianBaris[])
    : [];

  return {
    ...(row as unknown as KasBankTransaksiRow),
    rincian_baris: rincian,
    total_nominal: Number(row.total_nominal ?? 0),
    is_reconciled: Boolean(row.is_reconciled),
  };
}

export class KasBankRepository {
  private async getSatelitCode(client: PoolClient, satelitId: number | null | undefined): Promise<string> {
    if (!satelitId) return 'PST';
    const res = await client.query<{ kode_satelit: string | null }>(
      `SELECT kode_satelit FROM public.satelit WHERE id = $1`,
      [satelitId]
    );
    if (res.rows.length === 0) {
      throw new KasBankValidationError(`Satelit ID ${satelitId} tidak ditemukan`);
    }
    const raw = (res.rows[0].kode_satelit || '').trim();
    if (!raw || raw === '00') return 'PST';
    return raw.toUpperCase();
  }

  private async generateSequentialNumber(
    client: PoolClient,
    tableName: 'kas_bank_transaksi' | 'buku_besar_jurnal',
    columnName: 'nomor_dokumen' | 'nomor_referensi',
    prefix: string
  ): Promise<string> {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${tableName}:${prefix}`]);

    const res = await client.query<Record<string, string>>(
      `SELECT ${columnName}
       FROM public.${tableName}
       WHERE ${columnName} LIKE $1
       ORDER BY LENGTH(${columnName}) DESC, ${columnName} DESC
       LIMIT 1`,
      [`${prefix}%`]
    );

    let nextNum = 1;
    if (res.rows.length > 0) {
      const lastRef = res.rows[0][columnName] || '';
      const lastSeg = lastRef.split('-').pop() || '0';
      const parsed = parseInt(lastSeg, 10);
      if (!Number.isNaN(parsed)) {
        nextNum = parsed + 1;
      }
    }
    return `${prefix}${String(nextNum).padStart(4, '0')}`;
  }

  private async getValidatedCoa(
    client: PoolClient,
    coaId: number,
    requireCashBank: boolean,
    label: string
  ): Promise<CoaRecord> {
    const res = await client.query<CoaRecord>(
      `SELECT id, kode_akun, nama_akun, grup_laporan, tipe_akun, saldo_normal, is_active
       FROM public.buku_besar_coa
       WHERE id = $1`,
      [coaId]
    );
    if (res.rows.length === 0) {
      throw new KasBankValidationError(`${label} (COA ID ${coaId}) tidak ditemukan`);
    }
    const coa = res.rows[0];
    if (!coa.is_active) {
      throw new KasBankValidationError(`Akun ${coa.kode_akun} - ${coa.nama_akun} sedang nonaktif`);
    }
    if (coa.tipe_akun !== 'Detail') {
      throw new KasBankValidationError(`Akun ${coa.kode_akun} - ${coa.nama_akun} harus bertipe Detail`);
    }
    if (requireCashBank && !isKasBankCoaRecord(coa)) {
      throw new KasBankValidationError(
        `${label} (${coa.kode_akun} - ${coa.nama_akun}) harus berupa akun Kas/Bank aktif (Detail Neraca Debit kode 111xx/112xx)`
      );
    }
    return coa;
  }

  private async validateAndNormalizePayload(
    client: PoolClient,
    input: CreateKasBankInput
  ): Promise<{
    jenis: KasBankJenis;
    tanggal_transaksi: string;
    akun_kas_coa_id: number;
    akun_kas: CoaRecord;
    akun_tujuan_coa_id: number | null;
    akun_tujuan: CoaRecord | null;
    satelit_id: number | null;
    pihak_terkait: string | null;
    keterangan: string | null;
    rincian_baris: KasBankRincianBaris[];
    total_nominal: number;
  }> {
    const { jenis, tanggal_transaksi, akun_kas_coa_id } = input;
    if (!['PEMBAYARAN', 'PENERIMAAN', 'TRANSFER'].includes(jenis)) {
      throw new KasBankValidationError('Jenis transaksi harus PEMBAYARAN, PENERIMAAN, atau TRANSFER');
    }
    if (!tanggal_transaksi || !/^\d{4}-\d{2}-\d{2}/.test(tanggal_transaksi)) {
      throw new KasBankValidationError('Tanggal transaksi wajib diisi dengan format YYYY-MM-DD');
    }
    if (!akun_kas_coa_id || Number.isNaN(Number(akun_kas_coa_id))) {
      throw new KasBankValidationError('Akun Kas/Bank wajib dipilih');
    }

    const akunKas = await this.getValidatedCoa(
      client,
      Number(akun_kas_coa_id),
      true,
      jenis === 'TRANSFER' ? 'Akun Kas/Bank Asal' : 'Akun Kas/Bank'
    );

    const satelitId = input.satelit_id ? Number(input.satelit_id) : null;
    if (satelitId) {
      await this.getSatelitCode(client, satelitId);
    }

    let akunTujuan: CoaRecord | null = null;
    let akunTujuanId: number | null = null;
    const normalizedLines: KasBankRincianBaris[] = [];
    let totalNominal = 0;

    if (jenis === 'TRANSFER') {
      if (!input.akun_tujuan_coa_id || Number.isNaN(Number(input.akun_tujuan_coa_id))) {
        throw new KasBankValidationError('Akun Kas/Bank Tujuan wajib dipilih untuk Transfer');
      }
      akunTujuanId = Number(input.akun_tujuan_coa_id);
      if (akunTujuanId === akunKas.id) {
        throw new KasBankValidationError('Akun Kas/Bank Asal dan Tujuan tidak boleh sama');
      }
      akunTujuan = await this.getValidatedCoa(client, akunTujuanId, true, 'Akun Kas/Bank Tujuan');

      const rawNominal = Number(input.total_nominal ?? 0);
      if (!Number.isFinite(rawNominal) || rawNominal <= 0) {
        throw new KasBankValidationError('Nominal transfer harus lebih dari 0');
      }
      const nominal = roundCurrency(rawNominal);
      if (nominal <= 0) {
        throw new KasBankValidationError('Nominal transfer harus lebih dari 0');
      }
      totalNominal = nominal;
    } else {
      const rawLines = Array.isArray(input.rincian_baris) ? input.rincian_baris : [];
      if (rawLines.length === 0) {
        throw new KasBankValidationError('Minimal harus ada 1 baris rincian akun');
      }

      for (let i = 0; i < rawLines.length; i++) {
        const line = rawLines[i];
        const lineCoaId = Number(line.coa_id);
        if (!lineCoaId || Number.isNaN(lineCoaId)) {
          throw new KasBankValidationError(`Baris rincian ke-${i + 1}: Akun COA wajib dipilih`);
        }
        if (lineCoaId === akunKas.id) {
          throw new KasBankValidationError(
            `Baris rincian ke-${i + 1}: Akun rincian tidak boleh sama dengan akun Kas/Bank`
          );
        }
        const lineCoa = await this.getValidatedCoa(
          client,
          lineCoaId,
          false,
          `Baris rincian ke-${i + 1}`
        );
        const rawNominal = Number(line.nominal);
        if (!Number.isFinite(rawNominal) || rawNominal <= 0) {
          throw new KasBankValidationError(`Baris rincian ke-${i + 1}: Nominal harus lebih dari 0`);
        }
        const nominal = roundCurrency(rawNominal);
        if (nominal <= 0) {
          throw new KasBankValidationError(`Baris rincian ke-${i + 1}: Nominal harus lebih dari 0`);
        }

        normalizedLines.push({
          coa_id: lineCoa.id,
          kode_akun: lineCoa.kode_akun,
          nama_akun: lineCoa.nama_akun,
          satelit_id: line.satelit_id ? Number(line.satelit_id) : satelitId,
          departemen_id: line.departemen_id ? Number(line.departemen_id) : null,
          komisi_id: line.komisi_id ? Number(line.komisi_id) : null,
          kegiatan_id: line.kegiatan_id ? Number(line.kegiatan_id) : null,
          nominal,
          keterangan_baris: line.keterangan_baris ? String(line.keterangan_baris).trim() : null,
        });
        totalNominal = roundCurrency(totalNominal + nominal);
      }
    }

    return {
      jenis,
      tanggal_transaksi: tanggal_transaksi.slice(0, 10),
      akun_kas_coa_id: akunKas.id,
      akun_kas: akunKas,
      akun_tujuan_coa_id: akunTujuanId,
      akun_tujuan: akunTujuan,
      satelit_id: satelitId,
      pihak_terkait: input.pihak_terkait ? String(input.pihak_terkait).trim() : null,
      keterangan: input.keterangan ? String(input.keterangan).trim() : null,
      rincian_baris: normalizedLines,
      total_nominal: totalNominal,
    };
  }

  private buildJournalLinesForTransaction(
    tx: KasBankTransaksiRow,
    akunKasLabel: string,
    akunTujuanLabel: string | null
  ): { deskripsi: string; lines: JournalLineSpec[] } {
    const baseNote = [tx.nomor_dokumen, tx.pihak_terkait, tx.keterangan].filter(Boolean).join(' - ');
    const lines: JournalLineSpec[] = [];

    if (tx.jenis === 'PEMBAYARAN') {
      if (!tx.rincian_baris || tx.rincian_baris.length === 0) {
        throw new KasBankValidationError('Rincian baris pembayaran tidak boleh kosong saat posting');
      }
      for (const row of tx.rincian_baris) {
        const nom = roundCurrency(Number(row.nominal));
        if (nom <= 0) {
          throw new KasBankValidationError('Nominal baris rincian harus lebih dari 0');
        }
        lines.push({
          coa_id: Number(row.coa_id),
          satelit_id: row.satelit_id ?? tx.satelit_id ?? null,
          departemen_id: row.departemen_id ?? null,
          komisi_id: row.komisi_id ?? null,
          kegiatan_id: row.kegiatan_id ?? null,
          posisi: 'Debit',
          nominal: nom,
          keterangan_baris: row.keterangan_baris || baseNote || null,
        });
      }
      lines.push({
        coa_id: tx.akun_kas_coa_id,
        satelit_id: tx.satelit_id ?? null,
        departemen_id: null,
        komisi_id: null,
        kegiatan_id: null,
        posisi: 'Kredit',
        nominal: roundCurrency(Number(tx.total_nominal)),
        keterangan_baris: baseNote || `Pembayaran via ${akunKasLabel}`,
      });
      return {
        deskripsi: `[Pembayaran Kas/Bank] ${baseNote || akunKasLabel}`,
        lines,
      };
    }

    if (tx.jenis === 'PENERIMAAN') {
      if (!tx.rincian_baris || tx.rincian_baris.length === 0) {
        throw new KasBankValidationError('Rincian baris penerimaan tidak boleh kosong saat posting');
      }
      lines.push({
        coa_id: tx.akun_kas_coa_id,
        satelit_id: tx.satelit_id ?? null,
        departemen_id: null,
        komisi_id: null,
        kegiatan_id: null,
        posisi: 'Debit',
        nominal: roundCurrency(Number(tx.total_nominal)),
        keterangan_baris: baseNote || `Penerimaan ke ${akunKasLabel}`,
      });
      for (const row of tx.rincian_baris) {
        const nom = roundCurrency(Number(row.nominal));
        if (nom <= 0) {
          throw new KasBankValidationError('Nominal baris rincian harus lebih dari 0');
        }
        lines.push({
          coa_id: Number(row.coa_id),
          satelit_id: row.satelit_id ?? tx.satelit_id ?? null,
          departemen_id: row.departemen_id ?? null,
          komisi_id: row.komisi_id ?? null,
          kegiatan_id: row.kegiatan_id ?? null,
          posisi: 'Kredit',
          nominal: nom,
          keterangan_baris: row.keterangan_baris || baseNote || null,
        });
      }
      return {
        deskripsi: `[Penerimaan Kas/Bank] ${baseNote || akunKasLabel}`,
        lines,
      };
    }

    // TRANSFER
    if (!tx.akun_tujuan_coa_id || tx.akun_tujuan_coa_id === tx.akun_kas_coa_id) {
      throw new KasBankValidationError('Transfer harus memiliki akun tujuan yang berbeda dengan akun asal');
    }
    const nominal = roundCurrency(Number(tx.total_nominal));
    lines.push({
      coa_id: tx.akun_tujuan_coa_id,
      satelit_id: tx.satelit_id ?? null,
      departemen_id: null,
      komisi_id: null,
      kegiatan_id: null,
      posisi: 'Debit',
      nominal,
      keterangan_baris: `Transfer masuk dari ${akunKasLabel}${tx.keterangan ? ` - ${tx.keterangan}` : ''}`,
    });
    lines.push({
      coa_id: tx.akun_kas_coa_id,
      satelit_id: tx.satelit_id ?? null,
      departemen_id: null,
      komisi_id: null,
      kegiatan_id: null,
      posisi: 'Kredit',
      nominal,
      keterangan_baris: `Transfer keluar ke ${akunTujuanLabel || tx.akun_tujuan_coa_id}${tx.keterangan ? ` - ${tx.keterangan}` : ''}`,
    });
    return {
      deskripsi: `[Transfer Kas/Bank] ${tx.nomor_dokumen}: ${akunKasLabel} -> ${akunTujuanLabel || tx.akun_tujuan_coa_id}${tx.keterangan ? ` (${tx.keterangan})` : ''}`,
      lines,
    };
  }

  private async insertPostedJournal(
    client: PoolClient,
    params: {
      tanggal_transaksi: string;
      satelit_id: number | null;
      deskripsi: string;
      lines: JournalLineSpec[];
      userId: number;
    }
  ): Promise<{ jurnalId: number; nomorReferensi: string }> {
    let totalDebit = 0;
    let totalKredit = 0;

    for (const line of params.lines) {
      const nom = roundCurrency(line.nominal);
      if (nom <= 0) {
        throw new KasBankValidationError('Nominal baris jurnal harus lebih dari 0');
      }
      if (line.posisi === 'Debit') totalDebit = roundCurrency(totalDebit + nom);
      else totalKredit = roundCurrency(totalKredit + nom);
    }

    if (Math.round(totalDebit * 100) !== Math.round(totalKredit * 100) || totalDebit <= 0) {
      throw new KasBankValidationError(
        `Jurnal tidak seimbang (Debit: ${totalDebit}, Kredit: ${totalKredit})`
      );
    }

    const satelitKode = await this.getSatelitCode(client, params.satelit_id);
    const { yy, mm } = parseDateParts(params.tanggal_transaksi);
    const prefix = `JU-${satelitKode}-${yy}${mm}-`;
    const nomorReferensi = await this.generateSequentialNumber(
      client,
      'buku_besar_jurnal',
      'nomor_referensi',
      prefix
    );

    const headerRes = await client.query<{ id: number }>(
      `INSERT INTO public.buku_besar_jurnal
         (nomor_referensi, tanggal_transaksi, deskripsi, total_debit, total_kredit, status, created_by, posted_by, posted_at)
       VALUES ($1, $2, $3, $4, $5, 'Posted', $6, $6, CURRENT_TIMESTAMP)
       RETURNING id`,
      [nomorReferensi, params.tanggal_transaksi, params.deskripsi, totalDebit, totalKredit, params.userId]
    );
    const jurnalId = headerRes.rows[0].id;

    for (const line of params.lines) {
      await client.query(
        `INSERT INTO public.buku_besar_jurnal_detail
           (jurnal_id, coa_id, satelit_id, departemen_id, komisi_id, kegiatan_id, posisi, nominal, keterangan_baris)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          jurnalId,
          line.coa_id,
          line.satelit_id,
          line.departemen_id,
          line.komisi_id,
          line.kegiatan_id,
          line.posisi,
          roundCurrency(line.nominal),
          line.keterangan_baris,
        ]
      );
    }

    return { jurnalId, nomorReferensi };
  }

  private async postExistingRowInTx(
    client: PoolClient,
    tx: KasBankTransaksiRow,
    userId: number
  ): Promise<{ jurnalId: number; nomorReferensi: string }> {
    const kasCoa = await this.getValidatedCoa(client, tx.akun_kas_coa_id, true, 'Akun Kas/Bank');
    let tujuanLabel: string | null = null;
    if (tx.jenis === 'TRANSFER' && tx.akun_tujuan_coa_id) {
      const tujuanCoa = await this.getValidatedCoa(client, tx.akun_tujuan_coa_id, true, 'Akun Kas/Bank Tujuan');
      tujuanLabel = `${tujuanCoa.kode_akun} - ${tujuanCoa.nama_akun}`;
    }

    const { deskripsi, lines } = this.buildJournalLinesForTransaction(
      tx,
      `${kasCoa.kode_akun} - ${kasCoa.nama_akun}`,
      tujuanLabel
    );

    const { jurnalId, nomorReferensi } = await this.insertPostedJournal(client, {
      tanggal_transaksi: tx.tanggal_transaksi,
      satelit_id: tx.satelit_id,
      deskripsi,
      lines,
      userId,
    });

    await client.query(
      `UPDATE public.kas_bank_transaksi
       SET status = 'Posted', jurnal_id = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [jurnalId, tx.id]
    );

    return { jurnalId, nomorReferensi };
  }

  async getById(id: number, client?: PoolClient): Promise<KasBankTransaksiRow | null> {
    const db = client || pool;
    const res = await db.query(
      `SELECT
         t.*,
         ck.kode_akun AS akun_kas_kode,
         ck.nama_akun AS akun_kas_nama,
         ct.kode_akun AS akun_tujuan_kode,
         ct.nama_akun AS akun_tujuan_nama,
         s.nama_satelit,
         s.kode_satelit,
         bj.nomor_referensi AS jurnal_nomor_referensi,
         bj.status AS jurnal_status,
         COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
         COALESCE(NULLIF(jr.nama_lengkap, ''), NULLIF(ur.username, ''), NULLIF(ur.email, ''), ur.no_hp) AS reconciled_by_name
       FROM public.kas_bank_transaksi t
       JOIN public.buku_besar_coa ck ON ck.id = t.akun_kas_coa_id
       LEFT JOIN public.buku_besar_coa ct ON ct.id = t.akun_tujuan_coa_id
       LEFT JOIN public.satelit s ON s.id = t.satelit_id
       LEFT JOIN public.buku_besar_jurnal bj ON bj.id = t.jurnal_id
       LEFT JOIN public.pengguna uc ON uc.id = t.created_by
       LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
       LEFT JOIN public.pengguna ur ON ur.id = t.reconciled_by
       LEFT JOIN public.jemaat jr ON jr.id = ur.jemaat_id
       WHERE t.id = $1`,
      [id]
    );
    if (res.rows.length === 0) return null;
    return normalizeRow(res.rows[0]);
  }

  async listTransaksi(params: KasBankFilterParams): Promise<{
    data: KasBankTransaksiRow[];
    total: number;
  }> {
    const {
      jenis,
      status,
      akun_kas_coa_id,
      satelit_id,
      start_date,
      end_date,
      search,
      limit = 20,
      offset = 0,
    } = params;

    const conditions: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (jenis) {
      conditions.push(`t.jenis = $${idx++}`);
      values.push(jenis);
    }
    if (status) {
      conditions.push(`t.status = $${idx++}`);
      values.push(status);
    }
    if (akun_kas_coa_id) {
      conditions.push(`(t.akun_kas_coa_id = $${idx} OR t.akun_tujuan_coa_id = $${idx})`);
      values.push(akun_kas_coa_id);
      idx++;
    }
    if (satelit_id) {
      conditions.push(`t.satelit_id = $${idx++}`);
      values.push(satelit_id);
    }
    if (start_date) {
      conditions.push(`t.tanggal_transaksi >= $${idx++}`);
      values.push(start_date);
    }
    if (end_date) {
      conditions.push(`t.tanggal_transaksi <= $${idx++}`);
      values.push(end_date);
    }
    if (search) {
      conditions.push(
        `(t.nomor_dokumen ILIKE $${idx} OR COALESCE(t.pihak_terkait, '') ILIKE $${idx} OR COALESCE(t.keterangan, '') ILIKE $${idx})`
      );
      values.push(`%${search}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const countRes = await pool.query<{ count: string }>(
      `SELECT COUNT(*) FROM public.kas_bank_transaksi t ${where}`,
      values
    );
    const total = parseInt(countRes.rows[0].count, 10);

    const safeLimit = Math.min(Math.max(1, limit), 200);
    const safeOffset = Math.max(0, offset);

    const dataRes = await pool.query(
      `SELECT
         t.*,
         ck.kode_akun AS akun_kas_kode,
         ck.nama_akun AS akun_kas_nama,
         ct.kode_akun AS akun_tujuan_kode,
         ct.nama_akun AS akun_tujuan_nama,
         s.nama_satelit,
         s.kode_satelit,
         bj.nomor_referensi AS jurnal_nomor_referensi,
         bj.status AS jurnal_status,
         COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name
       FROM public.kas_bank_transaksi t
       JOIN public.buku_besar_coa ck ON ck.id = t.akun_kas_coa_id
       LEFT JOIN public.buku_besar_coa ct ON ct.id = t.akun_tujuan_coa_id
       LEFT JOIN public.satelit s ON s.id = t.satelit_id
       LEFT JOIN public.buku_besar_jurnal bj ON bj.id = t.jurnal_id
       LEFT JOIN public.pengguna uc ON uc.id = t.created_by
       LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
       ${where}
       ORDER BY t.tanggal_transaksi DESC, t.id DESC
       LIMIT $${idx++} OFFSET $${idx++}`,
      [...values, safeLimit, safeOffset]
    );

    return {
      data: dataRes.rows.map((r) => normalizeRow(r)),
      total,
    };
  }

  async createTransaksi(input: CreateKasBankInput, userId: number): Promise<KasBankTransaksiRow> {
    const targetStatus: 'Draft' | 'Posted' = input.status === 'Posted' ? 'Posted' : 'Draft';

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const v = await this.validateAndNormalizePayload(client, input);
      const satelitKode = await this.getSatelitCode(client, v.satelit_id);
      const { yy, mm } = parseDateParts(v.tanggal_transaksi);
      const docPrefix = `${DOC_PREFIX_BY_JENIS[v.jenis]}-${satelitKode}-${yy}${mm}-`;
      const nomorDokumen = await this.generateSequentialNumber(
        client,
        'kas_bank_transaksi',
        'nomor_dokumen',
        docPrefix
      );

      const insertRes = await client.query<{ id: number }>(
        `INSERT INTO public.kas_bank_transaksi
           (nomor_dokumen, jenis, tanggal_transaksi, akun_kas_coa_id, akun_tujuan_coa_id,
            satelit_id, pihak_terkait, keterangan, rincian_baris, total_nominal, status, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12)
         RETURNING id`,
        [
          nomorDokumen,
          v.jenis,
          v.tanggal_transaksi,
          v.akun_kas_coa_id,
          v.akun_tujuan_coa_id,
          v.satelit_id,
          v.pihak_terkait,
          v.keterangan,
          JSON.stringify(v.rincian_baris),
          v.total_nominal,
          targetStatus,
          userId,
        ]
      );
      const newId = insertRes.rows[0].id;

      if (targetStatus === 'Posted') {
        const created = await this.getById(newId, client);
        if (!created) {
          throw new KasBankValidationError('Gagal membaca transaksi yang baru dibuat', 500);
        }
        await this.postExistingRowInTx(client, created, userId);
      }

      const finalRow = await this.getById(newId, client);
      await client.query('COMMIT');

      if (!finalRow) {
        throw new KasBankValidationError('Transaksi tidak ditemukan setelah simpan', 500);
      }
      return finalRow;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async updateDraftTransaksi(input: UpdateKasBankInput, userId: number): Promise<KasBankTransaksiRow> {
    const targetStatus: 'Draft' | 'Posted' = input.status === 'Posted' ? 'Posted' : 'Draft';

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const existingRes = await client.query<{ id: number; status: KasBankStatus; jenis: KasBankJenis }>(
        `SELECT id, status, jenis FROM public.kas_bank_transaksi WHERE id = $1 FOR UPDATE`,
        [input.id]
      );
      if (existingRes.rows.length === 0) {
        throw new KasBankValidationError('Transaksi tidak ditemukan', 404);
      }
      const existing = existingRes.rows[0];
      if (existing.status !== 'Draft') {
        throw new KasBankValidationError('Hanya transaksi berstatus Draft yang dapat diubah', 403);
      }
      if (input.jenis && input.jenis !== existing.jenis) {
        throw new KasBankValidationError(
          `Jenis transaksi tidak dapat diubah dari ${existing.jenis}`
        );
      }

      const v = await this.validateAndNormalizePayload(client, {
        ...input,
        jenis: existing.jenis,
      });

      await client.query(
        `UPDATE public.kas_bank_transaksi
         SET tanggal_transaksi = $1,
             akun_kas_coa_id = $2,
             akun_tujuan_coa_id = $3,
             satelit_id = $4,
             pihak_terkait = $5,
             keterangan = $6,
             rincian_baris = $7::jsonb,
             total_nominal = $8,
             status = $9,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $10`,
        [
          v.tanggal_transaksi,
          v.akun_kas_coa_id,
          v.akun_tujuan_coa_id,
          v.satelit_id,
          v.pihak_terkait,
          v.keterangan,
          JSON.stringify(v.rincian_baris),
          v.total_nominal,
          targetStatus,
          input.id,
        ]
      );

      if (targetStatus === 'Posted') {
        const updated = await this.getById(input.id, client);
        if (!updated) {
          throw new KasBankValidationError('Transaksi tidak ditemukan', 404);
        }
        await this.postExistingRowInTx(client, updated, userId);
      }

      const finalRow = await this.getById(input.id, client);
      await client.query('COMMIT');

      if (!finalRow) {
        throw new KasBankValidationError('Transaksi tidak ditemukan setelah update', 500);
      }
      return finalRow;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async deleteDraftTransaksi(id: number): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const checkRes = await client.query<{ id: number; status: KasBankStatus }>(
        `SELECT id, status FROM public.kas_bank_transaksi WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (checkRes.rows.length === 0) {
        throw new KasBankValidationError('Transaksi tidak ditemukan', 404);
      }
      if (checkRes.rows[0].status !== 'Draft') {
        throw new KasBankValidationError('Hanya transaksi berstatus Draft yang dapat dihapus. Gunakan Void untuk transaksi Posted.', 403);
      }

      await client.query(`DELETE FROM public.kas_bank_transaksi WHERE id = $1`, [id]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async postOrVoidTransaksi(
    id: number,
    action: 'post' | 'void',
    userId: number,
    reason?: string | null
  ): Promise<{
    transaksi: KasBankTransaksiRow;
    reversal_jurnal_id?: number;
    reversal_nomor_referensi?: string;
  }> {
    if (action !== 'post' && action !== 'void') {
      throw new KasBankValidationError('Action harus berupa post atau void');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const lockRes = await client.query<{ id: number }>(
        `SELECT id FROM public.kas_bank_transaksi WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new KasBankValidationError('Transaksi tidak ditemukan', 404);
      }

      const tx = await this.getById(id, client);
      if (!tx) {
        throw new KasBankValidationError('Transaksi tidak ditemukan', 404);
      }

      if (action === 'post') {
        if (tx.status === 'Posted') {
          throw new KasBankValidationError('Transaksi sudah berstatus Posted');
        }
        if (tx.status === 'Void') {
          throw new KasBankValidationError('Transaksi yang sudah Void tidak dapat diposting');
        }

        await this.postExistingRowInTx(client, tx, userId);
        const updated = await this.getById(id, client);
        await client.query('COMMIT');
        return { transaksi: updated! };
      }

      // action === 'void'
      if (tx.status === 'Void') {
        throw new KasBankValidationError('Transaksi sudah berstatus Void');
      }
      if (tx.status !== 'Posted') {
        throw new KasBankValidationError(
          'Hanya transaksi berstatus Posted yang dapat di-Void. Untuk Draft, gunakan Hapus Draft.'
        );
      }
      if (tx.is_reconciled) {
        throw new KasBankValidationError(
          'Transaksi yang sudah direkonsiliasi tidak dapat di-Void. Batalkan rekonsiliasi terlebih dahulu.'
        );
      }

      let reversalJurnalId: number | undefined;
      let reversalRef: string | undefined;

      if (tx.status === 'Posted' && tx.jurnal_id) {
        const origDetailsRes = await client.query<{
          coa_id: number;
          satelit_id: number | null;
          departemen_id: number | null;
          komisi_id: number | null;
          kegiatan_id: number | null;
          posisi: 'Debit' | 'Kredit';
          nominal: string;
          keterangan_baris: string | null;
        }>(
          `SELECT coa_id, satelit_id, departemen_id, komisi_id, kegiatan_id, posisi, nominal, keterangan_baris
           FROM public.buku_besar_jurnal_detail
           WHERE jurnal_id = $1
           ORDER BY id ASC`,
          [tx.jurnal_id]
        );

        if (origDetailsRes.rows.length === 0) {
          throw new KasBankValidationError('Detail jurnal terkait tidak ditemukan untuk dibalik', 500);
        }

        const reversedLines: JournalLineSpec[] = origDetailsRes.rows.map((d) => ({
          coa_id: d.coa_id,
          satelit_id: d.satelit_id,
          departemen_id: d.departemen_id,
          komisi_id: d.komisi_id,
          kegiatan_id: d.kegiatan_id,
          posisi: d.posisi === 'Debit' ? 'Kredit' : 'Debit',
          nominal: roundCurrency(parseFloat(d.nominal)),
          keterangan_baris: d.keterangan_baris
            ? `[VOID] ${d.keterangan_baris}`
            : `[VOID] ${tx.nomor_dokumen}`,
        }));

        const today = new Date().toISOString().slice(0, 10);
        const reversalDesc = `[VOID] Pembatalan ${tx.nomor_dokumen} (Ref: ${tx.jurnal_nomor_referensi || tx.jurnal_id})${
          reason ? ` - Alasan: ${reason.trim()}` : ''
        }`;

        const rev = await this.insertPostedJournal(client, {
          tanggal_transaksi: tx.tanggal_transaksi || today,
          satelit_id: tx.satelit_id,
          deskripsi: reversalDesc,
          lines: reversedLines,
          userId,
        });

        reversalJurnalId = rev.jurnalId;
        reversalRef = rev.nomorReferensi;
      }

      const voidNote = reason ? ` [VOID: ${reason.trim()}]` : '';
      await client.query(
        `UPDATE public.kas_bank_transaksi
         SET status = 'Void',
             keterangan = CASE
               WHEN $1 = '' THEN keterangan
               ELSE CONCAT(COALESCE(keterangan, ''), $1)
             END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [voidNote, id]
      );

      const updated = await this.getById(id, client);
      await client.query('COMMIT');

      return {
        transaksi: updated!,
        reversal_jurnal_id: reversalJurnalId,
        reversal_nomor_referensi: reversalRef,
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async getRekonsiliasi(params: RekonsiliasiFilterParams): Promise<{
    items: RekonsiliasiItem[];
    summary: RekonsiliasiSummary;
  }> {
    const { akun_kas_coa_id, start_date, end_date, satelit_id, reconcile_status } = params;

    const coaRes = await pool.query<CoaRecord>(
      `SELECT id, kode_akun, nama_akun, grup_laporan, tipe_akun, saldo_normal, is_active
       FROM public.buku_besar_coa
       WHERE id = $1`,
      [akun_kas_coa_id]
    );
    if (coaRes.rows.length === 0) {
      throw new KasBankValidationError('Akun Kas/Bank tidak ditemukan', 404);
    }
    const akun = coaRes.rows[0];
    if (!isKasBankCoaRecord(akun)) {
      throw new KasBankValidationError(
        `Akun ${akun.kode_akun} - ${akun.nama_akun} bukan akun Kas/Bank aktif (Detail Neraca Debit kode 111xx/112xx)`
      );
    }

    // 1. Saldo Buku GL (dari seluruh buku_besar_jurnal Posted sampai end_date jika ada)
    const glConditions: string[] = [`d.coa_id = $1`, `j.status = 'Posted'`];
    const glValues: unknown[] = [akun_kas_coa_id];
    let glIdx = 2;
    if (end_date) {
      glConditions.push(`j.tanggal_transaksi <= $${glIdx++}`);
      glValues.push(end_date);
    }
    if (satelit_id) {
      glConditions.push(`d.satelit_id = $${glIdx++}`);
      glValues.push(satelit_id);
    }

    const glRes = await pool.query<{ saldo_gl: string }>(
      `SELECT COALESCE(SUM(CASE WHEN d.posisi = 'Debit' THEN d.nominal ELSE -d.nominal END), 0) AS saldo_gl
       FROM public.buku_besar_jurnal_detail d
       JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
       WHERE ${glConditions.join(' AND ')}`,
      glValues
    );
    const saldoBukuGl = roundCurrency(parseFloat(glRes.rows[0].saldo_gl || '0'));

    // 2. Daftar transaksi kas_bank_transaksi Posted yang menyentuh akun ini (baik asal maupun tujuan transfer)
    const conditions: string[] = [
      `t.status = 'Posted'`,
      `(t.akun_kas_coa_id = $1 OR t.akun_tujuan_coa_id = $1)`,
    ];
    const values: unknown[] = [akun_kas_coa_id];
    let idx = 2;

    if (start_date) {
      conditions.push(`t.tanggal_transaksi >= $${idx++}`);
      values.push(start_date);
    }
    if (end_date) {
      conditions.push(`t.tanggal_transaksi <= $${idx++}`);
      values.push(end_date);
    }
    if (satelit_id) {
      conditions.push(`t.satelit_id = $${idx++}`);
      values.push(satelit_id);
    }
    if (reconcile_status === 'reconciled') {
      conditions.push(`t.is_reconciled = true`);
    } else if (reconcile_status === 'unreconciled') {
      conditions.push(`t.is_reconciled = false`);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;

    const rowsRes = await pool.query(
      `SELECT
         t.*,
         ck.kode_akun AS akun_kas_kode,
         ck.nama_akun AS akun_kas_nama,
         ct.kode_akun AS akun_tujuan_kode,
         ct.nama_akun AS akun_tujuan_nama,
         s.nama_satelit,
         s.kode_satelit,
         bj.nomor_referensi AS jurnal_nomor_referensi,
         bj.status AS jurnal_status,
         COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
         COALESCE(NULLIF(jr.nama_lengkap, ''), NULLIF(ur.username, ''), NULLIF(ur.email, ''), ur.no_hp) AS reconciled_by_name
       FROM public.kas_bank_transaksi t
       JOIN public.buku_besar_coa ck ON ck.id = t.akun_kas_coa_id
       LEFT JOIN public.buku_besar_coa ct ON ct.id = t.akun_tujuan_coa_id
       LEFT JOIN public.satelit s ON s.id = t.satelit_id
       LEFT JOIN public.buku_besar_jurnal bj ON bj.id = t.jurnal_id
       LEFT JOIN public.pengguna uc ON uc.id = t.created_by
       LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
       LEFT JOIN public.pengguna ur ON ur.id = t.reconciled_by
       LEFT JOIN public.jemaat jr ON jr.id = ur.jemaat_id
       ${where}
       ORDER BY t.tanggal_transaksi ASC, t.id ASC`,
      values
    );

    const items: RekonsiliasiItem[] = rowsRes.rows.map((raw) => {
      const row = normalizeRow(raw);
      const isIncoming =
        row.jenis === 'PENERIMAAN' ||
        (row.jenis === 'TRANSFER' && row.akun_tujuan_coa_id === akun_kas_coa_id);
      const mutasiPosisi: 'Masuk' | 'Keluar' = isIncoming ? 'Masuk' : 'Keluar';
      const mutasiNominal = isIncoming ? row.total_nominal : -row.total_nominal;
      return {
        ...row,
        mutasi_posisi: mutasiPosisi,
        mutasi_nominal: roundCurrency(mutasiNominal),
      };
    });

    // 3a. Period totals (matching start_date..end_date)
    const periodConditions: string[] = [
      `t.status = 'Posted'`,
      `(t.akun_kas_coa_id = $1 OR t.akun_tujuan_coa_id = $1)`,
    ];
    const periodValues: unknown[] = [akun_kas_coa_id];
    let pIdx = 2;
    if (start_date) {
      periodConditions.push(`t.tanggal_transaksi >= $${pIdx++}`);
      periodValues.push(start_date);
    }
    if (end_date) {
      periodConditions.push(`t.tanggal_transaksi <= $${pIdx++}`);
      periodValues.push(end_date);
    }
    if (satelit_id) {
      periodConditions.push(`t.satelit_id = $${pIdx++}`);
      periodValues.push(satelit_id);
    }

    const periodRes = await pool.query<{
      total_masuk: string;
      total_keluar: string;
      cnt_all: string;
      cnt_rec: string;
    }>(
      `SELECT
         COALESCE(SUM(CASE WHEN t.jenis = 'PENERIMAAN' OR (t.jenis = 'TRANSFER' AND t.akun_tujuan_coa_id = $1) THEN t.total_nominal ELSE 0 END), 0) AS total_masuk,
         COALESCE(SUM(CASE WHEN t.jenis = 'PEMBAYARAN' OR (t.jenis = 'TRANSFER' AND t.akun_kas_coa_id = $1) THEN t.total_nominal ELSE 0 END), 0) AS total_keluar,
         COUNT(*) AS cnt_all,
         COUNT(*) FILTER (WHERE t.is_reconciled) AS cnt_rec
       FROM public.kas_bank_transaksi t
       WHERE ${periodConditions.join(' AND ')}`,
      periodValues
    );

    // 3b. Cumulative Kas/Bank & Reconciled balances up to end_date (ignores start_date, matching GL saldo_buku)
    const cumConditions: string[] = [
      `t.status = 'Posted'`,
      `(t.akun_kas_coa_id = $1 OR t.akun_tujuan_coa_id = $1)`,
    ];
    const cumValues: unknown[] = [akun_kas_coa_id];
    let cIdx = 2;
    if (end_date) {
      cumConditions.push(`t.tanggal_transaksi <= $${cIdx++}`);
      cumValues.push(end_date);
    }
    if (satelit_id) {
      cumConditions.push(`t.satelit_id = $${cIdx++}`);
      cumValues.push(satelit_id);
    }

    const cumRes = await pool.query<{
      cum_masuk: string;
      cum_keluar: string;
      cum_masuk_rec: string;
      cum_keluar_rec: string;
    }>(
      `SELECT
         COALESCE(SUM(CASE WHEN t.jenis = 'PENERIMAAN' OR (t.jenis = 'TRANSFER' AND t.akun_tujuan_coa_id = $1) THEN t.total_nominal ELSE 0 END), 0) AS cum_masuk,
         COALESCE(SUM(CASE WHEN t.jenis = 'PEMBAYARAN' OR (t.jenis = 'TRANSFER' AND t.akun_kas_coa_id = $1) THEN t.total_nominal ELSE 0 END), 0) AS cum_keluar,
         COALESCE(SUM(CASE WHEN t.is_reconciled AND (t.jenis = 'PENERIMAAN' OR (t.jenis = 'TRANSFER' AND t.akun_tujuan_coa_id = $1)) THEN t.total_nominal ELSE 0 END), 0) AS cum_masuk_rec,
         COALESCE(SUM(CASE WHEN t.is_reconciled AND (t.jenis = 'PEMBAYARAN' OR (t.jenis = 'TRANSFER' AND t.akun_kas_coa_id = $1)) THEN t.total_nominal ELSE 0 END), 0) AS cum_keluar_rec
       FROM public.kas_bank_transaksi t
       WHERE ${cumConditions.join(' AND ')}`,
      cumValues
    );

    const pr = periodRes.rows[0];
    const cr = cumRes.rows[0];
    const totalMasuk = roundCurrency(parseFloat(pr.total_masuk || '0'));
    const totalKeluar = roundCurrency(parseFloat(pr.total_keluar || '0'));
    const cumMasuk = roundCurrency(parseFloat(cr.cum_masuk || '0'));
    const cumKeluar = roundCurrency(parseFloat(cr.cum_keluar || '0'));
    const totalMasukRec = roundCurrency(parseFloat(cr.cum_masuk_rec || '0'));
    const totalKeluarRec = roundCurrency(parseFloat(cr.cum_keluar_rec || '0'));
    const saldoKasBank = roundCurrency(cumMasuk - cumKeluar);
    const saldoRekonsiliasi = roundCurrency(totalMasukRec - totalKeluarRec);
    const jumlahTransaksi = parseInt(pr.cnt_all || '0', 10);
    const jumlahReconciled = parseInt(pr.cnt_rec || '0', 10);

    return {
      items,
      summary: {
        akun: {
          id: akun.id,
          kode_akun: akun.kode_akun,
          nama_akun: akun.nama_akun,
          grup_laporan: akun.grup_laporan,
          saldo_normal: akun.saldo_normal,
        },
        saldo_buku: saldoBukuGl,
        saldo_buku_kas_bank: saldoKasBank,
        saldo_rekonsiliasi: saldoRekonsiliasi,
        total_masuk: totalMasuk,
        total_keluar: totalKeluar,
        total_masuk_reconciled: totalMasukRec,
        total_keluar_reconciled: totalKeluarRec,
        jumlah_transaksi: jumlahTransaksi,
        jumlah_reconciled: jumlahReconciled,
        jumlah_unreconciled: Math.max(0, jumlahTransaksi - jumlahReconciled),
        selisih_belum_rekonsiliasi: roundCurrency(saldoKasBank - saldoRekonsiliasi),
      },
    };
  }

  async toggleRekonsiliasi(
    ids: number[],
    userId: number,
    isReconciled?: boolean
  ): Promise<{ updated_ids: number[]; is_reconciled_mode: 'set' | 'toggle' }> {
    const cleanIds = Array.from(
      new Set(ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
    );
    if (cleanIds.length === 0) {
      throw new KasBankValidationError('Pilih minimal 1 transaksi untuk direkonsiliasi');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const checkRes = await client.query<{ id: number; status: KasBankStatus }>(
        `SELECT id, status FROM public.kas_bank_transaksi WHERE id = ANY($1::int[]) FOR UPDATE`,
        [cleanIds]
      );
      if (checkRes.rows.length !== cleanIds.length) {
        throw new KasBankValidationError(
          'Sebagian atau seluruh transaksi yang dipilih tidak ditemukan',
          404
        );
      }
      const nonPosted = checkRes.rows.filter((r) => r.status !== 'Posted');
      if (nonPosted.length > 0) {
        throw new KasBankValidationError('Hanya transaksi berstatus Posted yang dapat direkonsiliasi');
      }

      let updatedRes;
      if (typeof isReconciled === 'boolean') {
        updatedRes = await client.query<{ id: number }>(
          `UPDATE public.kas_bank_transaksi
           SET is_reconciled = $1::boolean,
               reconciled_at = CASE WHEN $1::boolean THEN CURRENT_TIMESTAMP ELSE NULL END,
               reconciled_by = CASE WHEN $1::boolean THEN $2::integer ELSE NULL END,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ANY($3::int[]) AND status = 'Posted'
           RETURNING id`,
          [isReconciled, userId, cleanIds]
        );
      } else {
        updatedRes = await client.query<{ id: number }>(
          `UPDATE public.kas_bank_transaksi
           SET is_reconciled = NOT is_reconciled,
               reconciled_at = CASE WHEN NOT is_reconciled THEN CURRENT_TIMESTAMP ELSE NULL END,
               reconciled_by = CASE WHEN NOT is_reconciled THEN $1::integer ELSE NULL END,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ANY($2::int[]) AND status = 'Posted'
           RETURNING id`,
          [userId, cleanIds]
        );
      }

      await client.query('COMMIT');
      return {
        updated_ids: updatedRes.rows.map((r) => r.id),
        is_reconciled_mode: typeof isReconciled === 'boolean' ? 'set' : 'toggle',
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}
