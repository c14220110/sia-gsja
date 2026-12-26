import type { PoolClient } from 'pg';
import pool from '@/lib/db';
import type { CallerInfo } from '@/server/utils/getCallerFromRequest';
import { InventarisRepository } from '@/server/repositories/inventaris.repository';
import {
  RETUR_ALASAN_OPTIONS,
  type DpRow,
  type DpUpsertInput,
  type FakturDetailRow,
  type FakturDpRow,
  type FakturHeaderRow,
  type FakturUpsertInput,
  type GrnDetailRow,
  type GrnHeaderRow,
  type GrnKondisi,
  type GrnUpsertInput,
  type PembayaranDetailRow,
  type PembayaranHeaderRow,
  type PembayaranUpsertInput,
  type PembelianAuditLogRow,
  type PembelianDefaults,
  type PoDetailRow,
  type PoHeaderRow,
  type PoUpsertInput,
  type PphJenis,
  type PrDetailRow,
  type PrHeaderRow,
  type PrUpsertInput,
  type ReturDetailRow,
  type ReturHeaderRow,
  type ReturResolusi,
  type ReturUpsertInput,
} from '@/components/pembelian/pembelianTypes';

export class PembelianValidationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'PembelianValidationError';
    this.statusCode = statusCode;
  }
}

export interface ListFilterParams {
  search?: string;
  status?: string;
  satelit_id?: number;
  vendor_id?: number;
  po_id?: number;
  grn_id?: number;
  resolusi?: string;
  start_date?: string;
  end_date?: string;
  limit?: number;
  offset?: number;
}

type SqlParam = string | number | boolean | null | number[] | string[];

interface CoaRecord {
  id: number;
  kode_akun: string;
  nama_akun: string;
  grup_laporan: string;
  tipe_akun: string;
  saldo_normal: string;
  is_active: boolean;
}

interface JournalLineSpec {
  coa_id: number;
  posisi: 'Debit' | 'Kredit';
  nominal: number;
  keterangan_baris: string | null;
  komisi_id?: number | null;
  kegiatan_id?: number | null;
}

interface AuditActionOptions {
  modul: 'PR' | 'PO' | 'GRN' | 'DP' | 'FAKTUR' | 'PEMBAYARAN' | 'RETUR';
  refId: number;
  nomorDokumen?: string | null;
  aksi: string;
  userId: number;
  satelitId: number | null;
  keterangan?: string | null;
}

export const DEFAULT_COA_CODES = {
  dp: '11601',
  persediaan: '11501',
  ap: '21201',
  pph_21: '21401',
  pph_23: '21402',
  pph_4_2: '21403',
  pph_final: '21404',
  admin_bank: '81106',
} as const;

const PPH_COA_CODE_MAP: Record<Exclude<PphJenis, 'NONE'>, string> = {
  PPH_21: DEFAULT_COA_CODES.pph_21,
  PPH_23: DEFAULT_COA_CODES.pph_23,
  PPH_4_2: DEFAULT_COA_CODES.pph_4_2,
  PPH_FINAL: DEFAULT_COA_CODES.pph_final,
};

const VALID_GRN_KONDISI: ReadonlySet<string> = new Set<GrnKondisi>([
  'Baik',
  'Tidak Sesuai PO',
  'Rusak Ringan',
  'Rusak Berat',
]);

const VALID_RETUR_ALASAN: ReadonlySet<string> = new Set<string>(RETUR_ALASAN_OPTIONS);
const VALID_RETUR_RESOLUSI: ReadonlySet<string> = new Set<ReturResolusi>([
  'POTONG_HUTANG',
  'REFUND',
  'TUKAR_BARANG',
]);

export function canMultiSatelit(caller: CallerInfo): boolean {
  return Boolean(caller.is_super_admin || caller.permissions.includes('multi_satelit_view'));
}

export function hasPembelianPerm(caller: CallerInfo, ...perms: string[]): boolean {
  if (caller.is_super_admin) return true;
  return perms.some((p) => caller.permissions.includes(p));
}

export function resolveSatelitScope(caller: CallerInfo, requestedSatelitId?: number | null): number | undefined {
  if (canMultiSatelit(caller)) {
    return requestedSatelitId && requestedSatelitId > 0 ? requestedSatelitId : undefined;
  }
  return caller.satelit_id;
}

export function enforceRecordSatelitAccess(caller: CallerInfo, recordSatelitId: number): void {
  if (!canMultiSatelit(caller) && Number(recordSatelitId) !== Number(caller.satelit_id)) {
    throw new PembelianValidationError('Akses ditolak: dokumen milik satelit lain', 403);
  }
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function parsePositiveInt(raw: string | null | undefined, label = 'ID'): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new PembelianValidationError(`${label} tidak valid`);
  }
  return num;
}

export function getPgErrorStatus(error: unknown): { status: number; message: string } {
  if (error instanceof PembelianValidationError) {
    return { status: error.statusCode, message: error.message };
  }
  if (error && typeof error === 'object' && 'code' in error) {
    const pgCode = String((error as { code?: unknown }).code || '');
    if (pgCode === '23505') {
      return { status: 409, message: 'Data duplikat terdeteksi (nomor/referensi sudah digunakan)' };
    }
    if (pgCode === '23503') {
      return { status: 400, message: 'Referensi data terkait tidak ditemukan atau masih digunakan' };
    }
    if (pgCode === '22P02') {
      return { status: 400, message: 'Format input tidak valid' };
    }
  }
  return { status: 500, message: 'Internal Server Error' };
}

function isValidDateStr(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value.trim());
}

function parseDateParts(dateStr: string): { yyyy: string; yy: string; mm: string } {
  const clean = isValidDateStr(dateStr) ? dateStr.trim().slice(0, 10) : new Date().toISOString().slice(0, 10);
  const [yyyy, mm] = clean.split('-');
  return { yyyy, yy: yyyy.slice(-2), mm };
}

function toNum(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function isCashBankCoa(coa: CoaRecord): boolean {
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

function isUuid(val: string | null | undefined): val is string {
  if (!val) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}

function sanitizeOptionalUuid(val: string | null | undefined, label: string): string | null {
  if (!val || !val.trim()) return null;
  if (!isUuid(val)) {
    throw new PembelianValidationError(`${label} bukan format UUID yang valid`);
  }
  return val.trim();
}

function sanitizeOptionalInt(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function sanitizeText(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizePagination(limit?: number, offset?: number): { limit: number; offset: number } {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 200);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  return { limit: safeLimit, offset: safeOffset };
}

function normalizeAuditRows(rows: Record<string, unknown>[]): PembelianAuditLogRow[] {
  return rows.map((r) => ({
    id: toNum(r.id),
    modul: String(r.modul || ''),
    ref_id: toNum(r.ref_id),
    nomor_dokumen: r.nomor_dokumen ? String(r.nomor_dokumen) : null,
    aksi: String(r.aksi || ''),
    user_id: r.user_id ? toNum(r.user_id) : null,
    user_name: r.user_name ? String(r.user_name) : null,
    satelit_id: r.satelit_id ? toNum(r.satelit_id) : null,
    keterangan: r.keterangan ? String(r.keterangan) : null,
    created_at: String(r.created_at || ''),
  }));
}

export class PembelianRepository {
  // ── Internal helpers (number generation, COA, journal, kas_bank, audit) ──

  private async getSatelitCode(client: PoolClient, satelitId: number | null): Promise<string> {
    if (!satelitId) return 'PST';
    const res = await client.query<{ kode_satelit: string | null }>(
      `SELECT kode_satelit FROM public.satelit WHERE id = $1`,
      [satelitId]
    );
    if (res.rows.length === 0) {
      throw new PembelianValidationError(`Satelit ID ${satelitId} tidak ditemukan`);
    }
    const raw = (res.rows[0].kode_satelit || '').trim();
    if (!raw || raw === '00') return 'PST';
    return raw.toUpperCase();
  }

  private async getVendorName(client: PoolClient, vendorId: number): Promise<string> {
    const res = await client.query<{ nama_vendor: string }>(
      `SELECT nama_vendor FROM public.master_vendor WHERE id = $1`,
      [vendorId]
    );
    if (res.rows.length === 0) {
      throw new PembelianValidationError(`Vendor ID ${vendorId} tidak ditemukan`);
    }
    return res.rows[0].nama_vendor;
  }

  private async generateSequentialRef(
    client: PoolClient,
    tableName: string,
    columnName: string,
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
      if (!Number.isNaN(parsed)) nextNum = parsed + 1;
    }
    return `${prefix}${String(nextNum).padStart(4, '0')}`;
  }

  private async generateDocNumber(
    client: PoolClient,
    tableName:
      | 'pembelian_pr'
      | 'pembelian_po'
      | 'pembelian_grn'
      | 'pembelian_dp'
      | 'pembelian_faktur'
      | 'pembelian_pembayaran'
      | 'pembelian_retur',
    columnName: string,
    docPrefix: 'PR' | 'PO' | 'GRN' | 'DP' | 'PI' | 'PAY' | 'RT',
    dateStr: string
  ): Promise<string> {
    const { yyyy, mm } = parseDateParts(dateStr);
    const prefix = `${docPrefix}-${yyyy}${mm}-`;
    return this.generateSequentialRef(client, tableName, columnName, prefix);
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
      throw new PembelianValidationError(`${label} (COA ID ${coaId}) tidak ditemukan`);
    }
    const coa = res.rows[0];
    if (!coa.is_active) {
      throw new PembelianValidationError(`Akun ${coa.kode_akun} - ${coa.nama_akun} sedang nonaktif`);
    }
    if (coa.tipe_akun !== 'Detail') {
      throw new PembelianValidationError(`Akun ${coa.kode_akun} - ${coa.nama_akun} harus bertipe Detail`);
    }
    if (requireCashBank && !isCashBankCoa(coa)) {
      throw new PembelianValidationError(
        `${label} (${coa.kode_akun} - ${coa.nama_akun}) harus berupa akun Kas/Bank aktif (Detail Neraca Debit kode 111xx/112xx)`
      );
    }
    return coa;
  }

  private async resolveCoaByCode(client: PoolClient, kodeAkun: string): Promise<CoaRecord | null> {
    const res = await client.query<CoaRecord>(
      `SELECT id, kode_akun, nama_akun, grup_laporan, tipe_akun, saldo_normal, is_active
       FROM public.buku_besar_coa
       WHERE kode_akun = $1 AND tipe_akun = 'Detail' AND is_active = true
       LIMIT 1`,
      [kodeAkun]
    );
    return res.rows[0] || null;
  }

  private async resolveDefaultCoaRequired(client: PoolClient, kodeAkun: string, label: string): Promise<CoaRecord> {
    const coa = await this.resolveCoaByCode(client, kodeAkun);
    if (!coa) {
      throw new PembelianValidationError(
        `COA default ${label} (${kodeAkun}) tidak ditemukan atau tidak aktif di Buku Besar`
      );
    }
    return coa;
  }

  private async resolveApCoa(
    client: PoolClient,
    vendorId: number,
    overrideCoaId?: number | null
  ): Promise<CoaRecord> {
    if (overrideCoaId && overrideCoaId > 0) {
      return this.getValidatedCoa(client, overrideCoaId, false, 'Akun Hutang Usaha (AP)');
    }
    const vendorRes = await client.query<{ akun_hutang_id: number | null }>(
      `SELECT akun_hutang_id FROM public.master_vendor WHERE id = $1`,
      [vendorId]
    );
    if (vendorRes.rows[0]?.akun_hutang_id) {
      return this.getValidatedCoa(client, vendorRes.rows[0].akun_hutang_id, false, 'Akun Hutang Vendor');
    }
    return this.resolveDefaultCoaRequired(client, DEFAULT_COA_CODES.ap, 'Hutang Usaha');
  }

  private async resolvePphCoa(
    client: PoolClient,
    pphJenis: PphJenis,
    overrideCoaId?: number | null
  ): Promise<CoaRecord> {
    if (overrideCoaId && overrideCoaId > 0) {
      return this.getValidatedCoa(client, overrideCoaId, false, 'Akun Hutang PPh');
    }
    if (pphJenis === 'NONE') {
      throw new PembelianValidationError('Jenis PPh wajib dipilih');
    }
    const code = PPH_COA_CODE_MAP[pphJenis];
    return this.resolveDefaultCoaRequired(client, code, `Hutang ${pphJenis}`);
  }

  private async logAudit(client: PoolClient, opts: AuditActionOptions): Promise<void> {
    await client.query(
      `INSERT INTO public.pembelian_audit_log
         (modul, ref_id, nomor_dokumen, aksi, user_id, satelit_id, keterangan)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        opts.modul,
        opts.refId,
        opts.nomorDokumen || null,
        opts.aksi,
        opts.userId,
        opts.satelitId,
        opts.keterangan || null,
      ]
    );
  }

  private async getAuditLogs(modul: string, refId: number): Promise<PembelianAuditLogRow[]> {
    const res = await pool.query<Record<string, unknown>>(
      `SELECT a.*,
              COALESCE(NULLIF(j.nama_lengkap, ''), NULLIF(u.username, ''), NULLIF(u.email, ''), u.no_hp) AS user_name
       FROM public.pembelian_audit_log a
       LEFT JOIN public.pengguna u ON u.id = a.user_id
       LEFT JOIN public.jemaat j ON j.id = u.jemaat_id
       WHERE a.modul = $1 AND a.ref_id = $2
       ORDER BY a.created_at DESC, a.id DESC`,
      [modul, refId]
    );
    return normalizeAuditRows(res.rows);
  }

  /**
   * Inserts a strictly balanced Posted journal into buku_besar_jurnal & buku_besar_jurnal_detail
   * WITH satelit_id AND vendor_id on BOTH header and every detail line.
   */
  private async postPembelianJournal(
    client: PoolClient,
    params: {
      tanggal_transaksi: string;
      satelit_id: number;
      vendor_id: number;
      deskripsi: string;
      lines: JournalLineSpec[];
      userId: number;
    }
  ): Promise<{ jurnalId: number; nomorReferensi: string }> {
    let totalDebit = 0;
    let totalKredit = 0;

    for (const line of params.lines) {
      const nom = roundMoney(line.nominal);
      if (!Number.isFinite(nom) || nom <= 0) {
        throw new PembelianValidationError('Nominal baris jurnal harus lebih dari 0');
      }
      await this.getValidatedCoa(client, line.coa_id, false, `COA Jurnal (${line.coa_id})`);
      if (line.posisi === 'Debit') totalDebit = roundMoney(totalDebit + nom);
      else totalKredit = roundMoney(totalKredit + nom);
    }

    if (Math.round(totalDebit * 100) !== Math.round(totalKredit * 100) || totalDebit <= 0) {
      throw new PembelianValidationError(
        `Jurnal tidak seimbang (Debit: ${totalDebit}, Kredit: ${totalKredit})`
      );
    }

    const satelitKode = await this.getSatelitCode(client, params.satelit_id);
    const { yy, mm } = parseDateParts(params.tanggal_transaksi);
    const prefix = `JU-${satelitKode}-${yy}${mm}-`;
    const nomorReferensi = await this.generateSequentialRef(
      client,
      'buku_besar_jurnal',
      'nomor_referensi',
      prefix
    );

    const headerRes = await client.query<{ id: number }>(
      `INSERT INTO public.buku_besar_jurnal
         (nomor_referensi, tanggal_transaksi, deskripsi, total_debit, total_kredit, status,
          satelit_id, vendor_id, created_by, posted_by, posted_at)
       VALUES ($1, $2, $3, $4, $5, 'Posted', $6, $7, $8, $8, CURRENT_TIMESTAMP)
       RETURNING id`,
      [
        nomorReferensi,
        params.tanggal_transaksi.slice(0, 10),
        params.deskripsi,
        totalDebit,
        totalKredit,
        params.satelit_id,
        params.vendor_id,
        params.userId,
      ]
    );
    const jurnalId = headerRes.rows[0].id;

    for (const line of params.lines) {
      await client.query(
        `INSERT INTO public.buku_besar_jurnal_detail
           (jurnal_id, coa_id, satelit_id, departemen_id, komisi_id, kegiatan_id, vendor_id,
            posisi, nominal, keterangan_baris)
         VALUES ($1, $2, $3, NULL, $4, $5, $6, $7, $8, $9)`,
        [
          jurnalId,
          line.coa_id,
          params.satelit_id,
          line.komisi_id || null,
          line.kegiatan_id || null,
          params.vendor_id,
          line.posisi,
          roundMoney(line.nominal),
          line.keterangan_baris ? line.keterangan_baris.slice(0, 250) : null,
        ]
      );
    }

    return { jurnalId, nomorReferensi };
  }

  private async insertKasBankTx(
    client: PoolClient,
    params: {
      jenis: 'PEMBAYARAN' | 'PENERIMAAN';
      tanggal_transaksi: string;
      akun_kas_coa_id: number;
      satelit_id: number;
      pihak_terkait: string;
      keterangan: string;
      rincian_baris: Array<{
        coa_id: number;
        kode_akun: string;
        nama_akun: string;
        satelit_id: number;
        nominal: number;
        keterangan_baris: string;
      }>;
      total_nominal: number;
      jurnal_id: number;
      userId: number;
    }
  ): Promise<{ kasBankTxId: number; nomorDokumen: string }> {
    const satelitKode = await this.getSatelitCode(client, params.satelit_id);
    const { yy, mm } = parseDateParts(params.tanggal_transaksi);
    const docCode = params.jenis === 'PEMBAYARAN' ? 'KK' : 'KM';
    const prefix = `${docCode}-${satelitKode}-${yy}${mm}-`;
    const nomorDokumen = await this.generateSequentialRef(
      client,
      'kas_bank_transaksi',
      'nomor_dokumen',
      prefix
    );

    const res = await client.query<{ id: number }>(
      `INSERT INTO public.kas_bank_transaksi
         (nomor_dokumen, jenis, tanggal_transaksi, akun_kas_coa_id, akun_tujuan_coa_id,
          satelit_id, pihak_terkait, keterangan, rincian_baris, total_nominal,
          status, jurnal_id, created_by)
       VALUES ($1, $2, $3, $4, NULL, $5, $6, $7, $8::jsonb, $9, 'Posted', $10, $11)
       RETURNING id`,
      [
        nomorDokumen,
        params.jenis,
        params.tanggal_transaksi.slice(0, 10),
        params.akun_kas_coa_id,
        params.satelit_id,
        params.pihak_terkait,
        params.keterangan,
        JSON.stringify(params.rincian_baris),
        roundMoney(params.total_nominal),
        params.jurnal_id,
        params.userId,
      ]
    );
    return { kasBankTxId: res.rows[0].id, nomorDokumen };
  }

  // ═══════════════════════════════════════════════════════════
  // 0. OPTIONS & DEFAULTS
  // ═══════════════════════════════════════════════════════════

  async getOptions(params: {
    type: string;
    satelit_id?: number;
    vendor_id?: number;
    po_id?: number;
    grn_id?: number;
  }): Promise<unknown> {
    const { type, satelit_id, vendor_id, po_id, grn_id } = params;

    switch (type) {
      case 'defaults':
        return this.getDefaults();

      case 'vendors': {
        const res = await pool.query(
          `SELECT v.id, v.kode_vendor, v.nama_vendor, v.kategori, v.syarat_pembayaran,
                  v.tipe_ppn, v.default_pph, v.akun_hutang_id, v.alamat, v.no_hp,
                  c.kode_akun AS akun_hutang_kode, c.nama_akun AS akun_hutang_nama
           FROM public.master_vendor v
           LEFT JOIN public.buku_besar_coa c ON c.id = v.akun_hutang_id
           WHERE v.is_active = true
           ORDER BY v.nama_vendor ASC`
        );
        return res.rows;
      }

      case 'coa':
      case 'coa_detail': {
        const res = await pool.query(
          `SELECT id, kode_akun, nama_akun, grup_laporan, tipe_akun, saldo_normal
           FROM public.buku_besar_coa
           WHERE is_active = true AND tipe_akun = 'Detail'
           ORDER BY kode_akun ASC`
        );
        return res.rows;
      }

      case 'coa_kas': {
        const res = await pool.query(
          `SELECT id, kode_akun, nama_akun, grup_laporan, tipe_akun, saldo_normal
           FROM public.buku_besar_coa
           WHERE is_active = true
             AND tipe_akun = 'Detail'
             AND grup_laporan = 'Neraca'
             AND saldo_normal = 'Debit'
             AND (kode_akun LIKE '111%' OR kode_akun LIKE '112%')
             AND kode_akun NOT IN ('11198', '11199')
             AND nama_akun NOT ILIKE '%ayat silang%'
           ORDER BY kode_akun ASC`
        );
        return res.rows;
      }

      case 'satelit': {
        const conditions: string[] = ['is_active = true'];
        const values: SqlParam[] = [];
        if (satelit_id) {
          conditions.push(`id = $1`);
          values.push(satelit_id);
        }
        const res = await pool.query(
          `SELECT id, kode_satelit, nama_satelit, alamat, kota
           FROM public.satelit
           WHERE ${conditions.join(' AND ')}
           ORDER BY id ASC`,
          values
        );
        return res.rows;
      }

      case 'komisi': {
        const conditions: string[] = ['k.is_active = true'];
        const values: SqlParam[] = [];
        let idx = 1;
        if (satelit_id) {
          conditions.push(`k.satelit_id = $${idx++}`);
          values.push(satelit_id);
        }
        const res = await pool.query(
          `SELECT k.id, k.nama_komisi, k.satelit_id, s.nama_satelit
           FROM public.komisi k
           LEFT JOIN public.satelit s ON s.id = k.satelit_id
           WHERE ${conditions.join(' AND ')}
           ORDER BY k.nama_komisi ASC`,
          values
        );
        return res.rows;
      }

      case 'sublokasi': {
        const conditions: string[] = ['is_active = true'];
        const values: SqlParam[] = [];
        let idx = 1;
        if (satelit_id) {
          conditions.push(`satelit_id = $${idx++}`);
          values.push(satelit_id);
        }
        const res = await pool.query(
          `SELECT id, satelit_id, kode, nama
           FROM public.master_sublokasi
           WHERE ${conditions.join(' AND ')}
           ORDER BY nama ASC`,
          values
        );
        return res.rows;
      }

      case 'anggaran': {
        const conditions: string[] = [`a.status NOT IN ('Dibatalkan', 'Ditolak')`];
        const values: SqlParam[] = [];
        let idx = 1;
        if (satelit_id) {
          conditions.push(`a.satelit_id = $${idx++}`);
          values.push(satelit_id);
        }
        const res = await pool.query(
          `SELECT a.id, a.kode_dokumen, a.nama_rancangan, a.tahun, a.satelit_id, a.komisi_id,
                  a.total_anggaran::numeric AS total_anggaran,
                  a.total_disetujui::numeric AS total_disetujui,
                  a.status
           FROM public.anggaran_tahunan a
           WHERE ${conditions.join(' AND ')}
           ORDER BY a.tahun DESC, a.kode_dokumen DESC
           LIMIT 200`,
          values
        );
        return res.rows;
      }

      case 'kegiatan': {
        const conditions: string[] = [];
        const values: SqlParam[] = [];
        let idx = 1;
        if (satelit_id) {
          conditions.push(`k.satelit_id = $${idx++}`);
          values.push(satelit_id);
        }
        const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const res = await pool.query(
          `SELECT k.id, k.kode_kegiatan, k.nama_kegiatan, k.satelit_id, k.komisi_id,
                  k.anggaran_tahunan_id, k.tanggal_mulai
           FROM public.kegiatan k
           ${where}
           ORDER BY k.tanggal_mulai DESC, k.id DESC
           LIMIT 200`,
          values
        );
        return res.rows;
      }

      case 'barang': {
        const conditions: string[] = ['b.is_deleted = false'];
        const values: SqlParam[] = [];
        let idx = 1;
        if (satelit_id) {
          conditions.push(`(b.lokasi_satelit_id = $${idx} OR b.pemilik_satelit_id = $${idx})`);
          values.push(satelit_id);
          idx++;
        }
        const res = await pool.query(
          `SELECT b.id, b.kode_barang, b.nama, b.kategori_id, mk.nama AS nama_kategori,
                  b.jumlah, b.nilai_perolehan::numeric AS nilai_perolehan, b.tipe_barang,
                  b.lokasi_satelit_id, b.lokasi_sublokasi_id
           FROM public.barang b
           LEFT JOIN public.master_kategori_barang mk ON mk.id = b.kategori_id
           WHERE ${conditions.join(' AND ')}
           ORDER BY b.nama ASC
           LIMIT 300`,
          values
        );
        return res.rows;
      }

      case 'kategori_barang': {
        const res = await pool.query(
          `SELECT id, kode, nama, keterangan
           FROM public.master_kategori_barang
           WHERE is_active = true
           ORDER BY kode ASC`
        );
        return res.rows;
      }

      case 'open_pr_lines': {
        const conditions: string[] = [
          `pr.status IN ('DISETUJUI_SEBAGIAN', 'DISETUJUI_PENUH')`,
          `d.is_approved = true`,
          `d.qty > d.qty_dipesan`,
        ];
        const values: SqlParam[] = [];
        let idx = 1;
        if (satelit_id) {
          conditions.push(`pr.satelit_id = $${idx++}`);
          values.push(satelit_id);
        }
        if (vendor_id) {
          conditions.push(`(d.preferred_vendor_id = $${idx++} OR d.preferred_vendor_id IS NULL)`);
          values.push(vendor_id);
        }
        const res = await pool.query(
          `SELECT d.id, d.pr_id, pr.nomor_pr, pr.satelit_id, pr.komisi_id, pr.anggaran_id,
                  pr.tanggal_request, d.barang_id, b.kode_barang AS barang_kode,
                  d.coa_id, c.kode_akun AS coa_kode, c.nama_akun AS coa_nama,
                  d.preferred_vendor_id, v.nama_vendor AS preferred_vendor_nama,
                  d.nama_barang, d.qty::numeric AS qty, d.qty_dipesan::numeric AS qty_dipesan,
                  (d.qty - d.qty_dipesan)::numeric AS qty_sisa,
                  d.satuan, d.estimasi_harga::numeric AS estimasi_harga, d.alasan
           FROM public.pembelian_pr_detail d
           JOIN public.pembelian_pr pr ON pr.id = d.pr_id
           LEFT JOIN public.barang b ON b.id = d.barang_id
           LEFT JOIN public.buku_besar_coa c ON c.id = d.coa_id
           LEFT JOIN public.master_vendor v ON v.id = d.preferred_vendor_id
           WHERE ${conditions.join(' AND ')}
           ORDER BY pr.tanggal_request DESC, d.id ASC`,
          values
        );
        return res.rows;
      }

      case 'open_po': {
        const conditions: string[] = [`po.status IN ('DIPESAN', 'DITERIMA_SEBAGIAN', 'DITERIMA')`];
        const values: SqlParam[] = [];
        let idx = 1;
        if (satelit_id) {
          conditions.push(`po.satelit_id = $${idx++}`);
          values.push(satelit_id);
        }
        if (vendor_id) {
          conditions.push(`po.vendor_id = $${idx++}`);
          values.push(vendor_id);
        }
        if (po_id) {
          conditions.push(`po.id = $${idx++}`);
          values.push(po_id);
        }
        const poRes = await pool.query(
          `SELECT po.id, po.nomor_po, po.vendor_id, v.nama_vendor, v.syarat_pembayaran AS vendor_syarat_pembayaran,
                  v.tipe_ppn AS vendor_tipe_ppn, v.default_pph AS vendor_default_pph,
                  po.satelit_id, s.nama_satelit, po.komisi_id, po.anggaran_id,
                  po.tanggal_po, po.syarat_pembayaran, po.status,
                  po.total_po::numeric AS total_po, po.total_dp::numeric AS total_dp,
                  po.ppn_persen::numeric AS ppn_persen, po.diskon_nominal::numeric AS diskon_nominal
           FROM public.pembelian_po po
           JOIN public.master_vendor v ON v.id = po.vendor_id
           LEFT JOIN public.satelit s ON s.id = po.satelit_id
           WHERE ${conditions.join(' AND ')}
           ORDER BY po.tanggal_po DESC, po.id DESC`,
          values
        );
        if (poRes.rows.length === 0) return [];
        const poIds = poRes.rows.map((r) => Number(r.id));
        const detailRes = await pool.query(
          `SELECT d.*, b.kode_barang AS barang_kode, c.kode_akun AS coa_kode, c.nama_akun AS coa_nama
           FROM public.pembelian_po_detail d
           LEFT JOIN public.barang b ON b.id = d.barang_id
           LEFT JOIN public.buku_besar_coa c ON c.id = d.coa_id
           WHERE d.po_id = ANY($1::int[])
           ORDER BY d.id ASC`,
          [poIds]
        );
        const byPo = new Map<number, Record<string, unknown>[]>();
        for (const d of detailRes.rows) {
          const list = byPo.get(Number(d.po_id)) || [];
          list.push(d);
          byPo.set(Number(d.po_id), list);
        }
        return poRes.rows.map((po) => ({
          ...po,
          details: byPo.get(Number(po.id)) || [],
        }));
      }

      case 'open_grn': {
        const conditions: string[] = [`g.status IN ('DITERIMA_SEBAGIAN', 'DITERIMA')`];
        const values: SqlParam[] = [];
        let idx = 1;
        if (satelit_id) {
          conditions.push(`g.satelit_id = $${idx++}`);
          values.push(satelit_id);
        }
        if (vendor_id) {
          conditions.push(`g.vendor_id = $${idx++}`);
          values.push(vendor_id);
        }
        if (po_id) {
          conditions.push(`g.po_id = $${idx++}`);
          values.push(po_id);
        }
        if (grn_id) {
          conditions.push(`g.id = $${idx++}`);
          values.push(grn_id);
        }
        const grnRes = await pool.query(
          `SELECT g.id, g.nomor_grn, g.po_id, po.nomor_po, g.vendor_id, v.nama_vendor,
                  g.satelit_id, s.nama_satelit, g.sublokasi_id, g.tanggal_terima,
                  g.no_surat_jalan, g.status, po.komisi_id, po.anggaran_id
           FROM public.pembelian_grn g
           JOIN public.pembelian_po po ON po.id = g.po_id
           JOIN public.master_vendor v ON v.id = g.vendor_id
           LEFT JOIN public.satelit s ON s.id = g.satelit_id
           WHERE ${conditions.join(' AND ')}
           ORDER BY g.tanggal_terima DESC, g.id DESC`,
          values
        );
        if (grnRes.rows.length === 0) return [];
        const grnIds = grnRes.rows.map((r) => Number(r.id));
        const detailRes = await pool.query(
          `SELECT d.*, pod.coa_id, pod.harga_satuan::numeric AS harga_satuan,
                  c.kode_akun AS coa_kode, c.nama_akun AS coa_nama,
                  b.kode_barang AS barang_kode,
                  COALESCE((
                    SELECT SUM(rd.qty_retur)
                    FROM public.pembelian_retur_detail rd
                    JOIN public.pembelian_retur r ON r.id = rd.retur_id
                    WHERE rd.grn_detail_id = d.id AND r.status <> 'BATAL'
                  ), 0)::numeric AS qty_sudah_retur
           FROM public.pembelian_grn_detail d
           JOIN public.pembelian_po_detail pod ON pod.id = d.po_detail_id
           LEFT JOIN public.buku_besar_coa c ON c.id = pod.coa_id
           LEFT JOIN public.barang b ON b.id = d.barang_id
           WHERE d.grn_id = ANY($1::int[])
           ORDER BY d.id ASC`,
          [grnIds]
        );
        const byGrn = new Map<number, Record<string, unknown>[]>();
        for (const d of detailRes.rows) {
          const list = byGrn.get(Number(d.grn_id)) || [];
          list.push(d);
          byGrn.set(Number(d.grn_id), list);
        }
        return grnRes.rows.map((g) => ({
          ...g,
          details: byGrn.get(Number(g.id)) || [],
        }));
      }

      case 'available_dp': {
        const conditions: string[] = [
          `dp.status IN ('DIKONFIRMASI', 'SEBAGIAN_DIPERHITUNGKAN')`,
          `dp.nominal_dp > dp.nominal_teralokasi`,
        ];
        const values: SqlParam[] = [];
        let idx = 1;
        if (satelit_id) {
          conditions.push(`dp.satelit_id = $${idx++}`);
          values.push(satelit_id);
        }
        if (vendor_id) {
          conditions.push(`dp.vendor_id = $${idx++}`);
          values.push(vendor_id);
        }
        if (po_id) {
          conditions.push(`dp.po_id = $${idx++}`);
          values.push(po_id);
        }
        const res = await pool.query(
          `SELECT dp.id, dp.nomor_dp, dp.po_id, po.nomor_po, dp.vendor_id, v.nama_vendor,
                  dp.satelit_id, dp.tanggal_dokumen, dp.tanggal_bayar, dp.dp_coa_id,
                  c.kode_akun AS dp_coa_kode, c.nama_akun AS dp_coa_nama,
                  dp.nominal_dp::numeric AS nominal_dp,
                  dp.nominal_teralokasi::numeric AS nominal_teralokasi,
                  (dp.nominal_dp - dp.nominal_teralokasi)::numeric AS sisa_dp,
                  dp.status
           FROM public.pembelian_dp dp
           JOIN public.pembelian_po po ON po.id = dp.po_id
           JOIN public.master_vendor v ON v.id = dp.vendor_id
           JOIN public.buku_besar_coa c ON c.id = dp.dp_coa_id
           WHERE ${conditions.join(' AND ')}
           ORDER BY dp.tanggal_dokumen DESC, dp.id DESC`,
          values
        );
        return res.rows;
      }

      case 'unpaid_faktur': {
        const conditions: string[] = [
          `f.status IN ('BELUM_LUNAS', 'DIBAYAR_SEBAGIAN')`,
          `f.sisa_hutang > 0`,
        ];
        const values: SqlParam[] = [];
        let idx = 1;
        if (satelit_id) {
          conditions.push(`f.satelit_id = $${idx++}`);
          values.push(satelit_id);
        }
        if (vendor_id) {
          conditions.push(`f.vendor_id = $${idx++}`);
          values.push(vendor_id);
        }
        if (grn_id) {
          conditions.push(`f.grn_id = $${idx++}`);
          values.push(grn_id);
        }
        const res = await pool.query(
          `SELECT f.id, f.nomor_faktur, f.no_faktur_vendor, f.po_id, f.grn_id,
                  f.vendor_id, v.nama_vendor, f.satelit_id, f.tanggal_faktur, f.jatuh_tempo,
                  f.ap_coa_id, c.kode_akun AS ap_coa_kode, c.nama_akun AS ap_coa_nama,
                  f.total_faktur::numeric AS total_faktur,
                  f.total_net_hutang::numeric AS total_net_hutang,
                  f.total_terbayar::numeric AS total_terbayar,
                  f.total_retur_potong::numeric AS total_retur_potong,
                  f.sisa_hutang::numeric AS sisa_hutang,
                  f.status
           FROM public.pembelian_faktur f
           JOIN public.master_vendor v ON v.id = f.vendor_id
           JOIN public.buku_besar_coa c ON c.id = f.ap_coa_id
           WHERE ${conditions.join(' AND ')}
           ORDER BY f.jatuh_tempo ASC NULLS LAST, f.tanggal_faktur ASC, f.id ASC`,
          values
        );
        return res.rows;
      }

      default:
        throw new PembelianValidationError(`Tipe opsi "${type}" tidak dikenali`);
    }
  }

  private async getDefaults(): Promise<PembelianDefaults> {
    const codes = Object.values(DEFAULT_COA_CODES);
    const res = await pool.query<{ id: number; kode_akun: string; nama_akun: string }>(
      `SELECT id, kode_akun, nama_akun
       FROM public.buku_besar_coa
       WHERE kode_akun = ANY($1::text[]) AND tipe_akun = 'Detail' AND is_active = true`,
      [codes]
    );
    const coaMap: Record<string, { id: number; kode_akun: string; nama_akun: string }> = {};
    for (const row of res.rows) {
      coaMap[row.kode_akun] = row;
    }
    return {
      dp_coa_id: coaMap[DEFAULT_COA_CODES.dp]?.id ?? null,
      persediaan_coa_id: coaMap[DEFAULT_COA_CODES.persediaan]?.id ?? null,
      ap_coa_id: coaMap[DEFAULT_COA_CODES.ap]?.id ?? null,
      pph_21_coa_id: coaMap[DEFAULT_COA_CODES.pph_21]?.id ?? null,
      pph_23_coa_id: coaMap[DEFAULT_COA_CODES.pph_23]?.id ?? null,
      pph_4_2_coa_id: coaMap[DEFAULT_COA_CODES.pph_4_2]?.id ?? null,
      pph_final_coa_id: coaMap[DEFAULT_COA_CODES.pph_final]?.id ?? null,
      admin_bank_coa_id: coaMap[DEFAULT_COA_CODES.admin_bank]?.id ?? null,
      coa_map: coaMap,
    };
  }

  // ═══════════════════════════════════════════════════════════
  // 1. PURCHASE REQUEST (PR)
  // ═══════════════════════════════════════════════════════════

  async listPr(params: ListFilterParams): Promise<{ data: PrHeaderRow[]; total: number; summary: Record<string, number> }> {
    const { limit, offset } = normalizePagination(params.limit, params.offset);
    const conditions: string[] = [];
    const values: SqlParam[] = [];
    let idx = 1;

    if (params.satelit_id) {
      conditions.push(`pr.satelit_id = $${idx++}`);
      values.push(params.satelit_id);
    }
    if (params.status && params.status !== 'ALL') {
      conditions.push(`pr.status = $${idx++}`);
      values.push(params.status);
    }
    if (params.start_date) {
      conditions.push(`pr.tanggal_request >= $${idx++}`);
      values.push(params.start_date);
    }
    if (params.end_date) {
      conditions.push(`pr.tanggal_request <= $${idx++}`);
      values.push(params.end_date);
    }
    if (params.search?.trim()) {
      conditions.push(
        `(pr.nomor_pr ILIKE $${idx} OR COALESCE(pr.keterangan, '') ILIKE $${idx} OR COALESCE(k.nama_komisi, '') ILIKE $${idx})`
      );
      values.push(`%${params.search.trim()}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const baseJoins = `
      FROM public.pembelian_pr pr
      LEFT JOIN public.satelit s ON s.id = pr.satelit_id
      LEFT JOIN public.komisi k ON k.id = pr.komisi_id
      LEFT JOIN public.anggaran_tahunan a ON a.id = pr.anggaran_id
      LEFT JOIN public.pengguna up ON up.id = pr.pemohon_id
      LEFT JOIN public.jemaat jp ON jp.id = up.jemaat_id
      LEFT JOIN public.pengguna ua ON ua.id = pr.disetujui_oleh
      LEFT JOIN public.jemaat ja ON ja.id = ua.jemaat_id
    `;

    const [countRes, dataRes, summaryRes] = await Promise.all([
      pool.query<{ total: string }>(`SELECT COUNT(*) AS total ${baseJoins} ${where}`, values),
      pool.query<Record<string, unknown>>(
        `SELECT pr.*,
                s.nama_satelit,
                k.nama_komisi,
                a.kode_dokumen AS kode_anggaran,
                a.nama_rancangan AS nama_anggaran,
                COALESCE(NULLIF(jp.nama_lengkap, ''), NULLIF(up.username, ''), NULLIF(up.email, ''), up.no_hp) AS pemohon_name,
                COALESCE(NULLIF(ja.nama_lengkap, ''), NULLIF(ua.username, ''), NULLIF(ua.email, ''), ua.no_hp) AS disetujui_name,
                (SELECT COUNT(*)::int FROM public.pembelian_pr_detail d WHERE d.pr_id = pr.id) AS jumlah_item
         ${baseJoins}
         ${where}
         ORDER BY pr.tanggal_request DESC, pr.id DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
      pool.query<Record<string, string>>(
        `SELECT
           COUNT(*) AS total_count,
           COUNT(*) FILTER (WHERE pr.status IN ('DIAJUKAN', 'MENUNGGU_REVIEW')) AS pending_count,
           COUNT(*) FILTER (WHERE pr.status IN ('DISETUJUI_SEBAGIAN', 'DISETUJUI_PENUH')) AS approved_count,
           COALESCE(SUM(pr.total_estimasi) FILTER (WHERE pr.status <> 'BATAL'), 0) AS total_estimasi
         ${baseJoins} ${where}`,
        values
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    return {
      data: dataRes.rows.map((r) => ({
        ...(r as unknown as PrHeaderRow),
        total_estimasi: toNum(r.total_estimasi),
        jumlah_item: toNum(r.jumlah_item),
      })),
      total: toNum(countRes.rows[0]?.total),
      summary: {
        total_count: toNum(s.total_count),
        pending_count: toNum(s.pending_count),
        approved_count: toNum(s.approved_count),
        total_estimasi: toNum(s.total_estimasi),
      },
    };
  }

  async getPrById(id: number): Promise<PrHeaderRow | null> {
    const headerRes = await pool.query<Record<string, unknown>>(
      `SELECT pr.*,
              s.nama_satelit,
              k.nama_komisi,
              a.kode_dokumen AS kode_anggaran,
              a.nama_rancangan AS nama_anggaran,
              COALESCE(NULLIF(jp.nama_lengkap, ''), NULLIF(up.username, ''), NULLIF(up.email, ''), up.no_hp) AS pemohon_name,
              COALESCE(NULLIF(ja.nama_lengkap, ''), NULLIF(ua.username, ''), NULLIF(ua.email, ''), ua.no_hp) AS disetujui_name
       FROM public.pembelian_pr pr
       LEFT JOIN public.satelit s ON s.id = pr.satelit_id
       LEFT JOIN public.komisi k ON k.id = pr.komisi_id
       LEFT JOIN public.anggaran_tahunan a ON a.id = pr.anggaran_id
       LEFT JOIN public.pengguna up ON up.id = pr.pemohon_id
       LEFT JOIN public.jemaat jp ON jp.id = up.jemaat_id
       LEFT JOIN public.pengguna ua ON ua.id = pr.disetujui_oleh
       LEFT JOIN public.jemaat ja ON ja.id = ua.jemaat_id
       WHERE pr.id = $1`,
      [id]
    );
    if (headerRes.rows.length === 0) return null;

    const [detailRes, auditLogs] = await Promise.all([
      pool.query<Record<string, unknown>>(
        `SELECT d.*,
                b.kode_barang AS barang_kode, b.nama AS barang_nama_master,
                c.kode_akun AS coa_kode, c.nama_akun AS coa_nama,
                v.nama_vendor AS preferred_vendor_nama
         FROM public.pembelian_pr_detail d
         LEFT JOIN public.barang b ON b.id = d.barang_id
         LEFT JOIN public.buku_besar_coa c ON c.id = d.coa_id
         LEFT JOIN public.master_vendor v ON v.id = d.preferred_vendor_id
         WHERE d.pr_id = $1
         ORDER BY d.id ASC`,
        [id]
      ),
      this.getAuditLogs('PR', id),
    ]);

    const h = headerRes.rows[0];
    return {
      ...(h as unknown as PrHeaderRow),
      total_estimasi: toNum(h.total_estimasi),
      details: detailRes.rows.map((d) => ({
        ...(d as unknown as PrDetailRow),
        qty: toNum(d.qty),
        qty_dipesan: toNum(d.qty_dipesan),
        estimasi_harga: toNum(d.estimasi_harga),
        subtotal: toNum(d.subtotal),
      })),
      audit_logs: auditLogs,
    };
  }

  private normalizePrLines(details: PrUpsertInput['details']): {
    lines: Array<{
      barang_id: number | null;
      coa_id: number | null;
      preferred_vendor_id: number | null;
      nama_barang: string;
      qty: number;
      satuan: string;
      estimasi_harga: number;
      subtotal: number;
      alasan: string | null;
      lampiran_url: string | null;
    }>;
    totalEstimasi: number;
  } {
    if (!Array.isArray(details) || details.length === 0) {
      throw new PembelianValidationError('Minimal harus ada 1 item pada Purchase Request');
    }
    let totalEstimasi = 0;
    const lines = details.map((d, i) => {
      const namaBarang = sanitizeText(d.nama_barang);
      if (!namaBarang) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Nama barang wajib diisi`);
      }
      const qty = toNum(d.qty);
      if (qty <= 0) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Qty harus lebih dari 0`);
      }
      const estimasiHarga = toNum(d.estimasi_harga);
      if (estimasiHarga < 0) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Estimasi harga tidak boleh negatif`);
      }
      const subtotal = roundMoney(qty * estimasiHarga);
      totalEstimasi = roundMoney(totalEstimasi + subtotal);
      return {
        barang_id: sanitizeOptionalInt(d.barang_id),
        coa_id: sanitizeOptionalInt(d.coa_id),
        preferred_vendor_id: sanitizeOptionalInt(d.preferred_vendor_id),
        nama_barang: namaBarang,
        qty,
        satuan: sanitizeText(d.satuan) || 'Pcs',
        estimasi_harga: estimasiHarga,
        subtotal,
        alasan: sanitizeText(d.alasan),
        lampiran_url: sanitizeText(d.lampiran_url),
      };
    });
    return { lines, totalEstimasi };
  }

  async createPr(input: PrUpsertInput, userId: number): Promise<PrHeaderRow> {
    if (!isValidDateStr(input.tanggal_request)) {
      throw new PembelianValidationError('Tanggal request wajib diisi (YYYY-MM-DD)');
    }
    const satelitId = parsePositiveInt(String(input.satelit_id), 'Satelit');
    const anggaranId = sanitizeOptionalUuid(input.anggaran_id, 'Anggaran ID');
    const { lines, totalEstimasi } = this.normalizePrLines(input.details);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await this.getSatelitCode(client, satelitId);
      const nomorPr = await this.generateDocNumber(client, 'pembelian_pr', 'nomor_pr', 'PR', input.tanggal_request);

      const headerRes = await client.query<{ id: number }>(
        `INSERT INTO public.pembelian_pr
           (nomor_pr, satelit_id, komisi_id, anggaran_id, tanggal_request, tanggal_dibutuhkan,
            keterangan, total_estimasi, status, pemohon_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'DRAFT', $9)
         RETURNING id`,
        [
          nomorPr,
          satelitId,
          sanitizeOptionalInt(input.komisi_id),
          anggaranId,
          input.tanggal_request.slice(0, 10),
          isValidDateStr(input.tanggal_dibutuhkan) ? input.tanggal_dibutuhkan.slice(0, 10) : null,
          sanitizeText(input.keterangan),
          totalEstimasi,
          userId,
        ]
      );
      const prId = headerRes.rows[0].id;

      for (const line of lines) {
        await client.query(
          `INSERT INTO public.pembelian_pr_detail
             (pr_id, barang_id, coa_id, preferred_vendor_id, nama_barang, qty, satuan,
              estimasi_harga, subtotal, alasan, lampiran_url)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            prId,
            line.barang_id,
            line.coa_id,
            line.preferred_vendor_id,
            line.nama_barang,
            line.qty,
            line.satuan,
            line.estimasi_harga,
            line.subtotal,
            line.alasan,
            line.lampiran_url,
          ]
        );
      }

      await this.logAudit(client, {
        modul: 'PR',
        refId: prId,
        nomorDokumen: nomorPr,
        aksi: 'CREATE',
        userId,
        satelitId,
        keterangan: `Membuat draft PR ${nomorPr} (${lines.length} item, total Rp ${totalEstimasi})`,
      });

      await client.query('COMMIT');
      const created = await this.getPrById(prId);
      if (!created) throw new PembelianValidationError('Gagal memuat PR yang dibuat', 500);
      return created;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async updatePr(id: number, input: PrUpsertInput, caller: CallerInfo): Promise<PrHeaderRow> {
    if (!isValidDateStr(input.tanggal_request)) {
      throw new PembelianValidationError('Tanggal request wajib diisi (YYYY-MM-DD)');
    }
    const anggaranId = sanitizeOptionalUuid(input.anggaran_id, 'Anggaran ID');
    const { lines, totalEstimasi } = this.normalizePrLines(input.details);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{ id: number; nomor_pr: string; status: string; satelit_id: number }>(
        `SELECT id, nomor_pr, status, satelit_id FROM public.pembelian_pr WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Purchase Request tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError(`PR berstatus ${existing.status} tidak dapat diubah`, 400);
      }

      const targetSatelitId = canMultiSatelit(caller) && input.satelit_id
        ? parsePositiveInt(String(input.satelit_id), 'Satelit')
        : existing.satelit_id;

      await client.query(
        `UPDATE public.pembelian_pr
         SET satelit_id = $1, komisi_id = $2, anggaran_id = $3, tanggal_request = $4,
             tanggal_dibutuhkan = $5, keterangan = $6, total_estimasi = $7, updated_at = NOW()
         WHERE id = $8`,
        [
          targetSatelitId,
          sanitizeOptionalInt(input.komisi_id),
          anggaranId,
          input.tanggal_request.slice(0, 10),
          isValidDateStr(input.tanggal_dibutuhkan) ? input.tanggal_dibutuhkan.slice(0, 10) : null,
          sanitizeText(input.keterangan),
          totalEstimasi,
          id,
        ]
      );

      await client.query(`DELETE FROM public.pembelian_pr_detail WHERE pr_id = $1`, [id]);
      for (const line of lines) {
        await client.query(
          `INSERT INTO public.pembelian_pr_detail
             (pr_id, barang_id, coa_id, preferred_vendor_id, nama_barang, qty, satuan,
              estimasi_harga, subtotal, alasan, lampiran_url)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            id,
            line.barang_id,
            line.coa_id,
            line.preferred_vendor_id,
            line.nama_barang,
            line.qty,
            line.satuan,
            line.estimasi_harga,
            line.subtotal,
            line.alasan,
            line.lampiran_url,
          ]
        );
      }

      await this.logAudit(client, {
        modul: 'PR',
        refId: id,
        nomorDokumen: existing.nomor_pr,
        aksi: 'UPDATE',
        userId: caller.user_id,
        satelitId: targetSatelitId,
        keterangan: `Memperbarui draft PR ${existing.nomor_pr}`,
      });

      await client.query('COMMIT');
      const updated = await this.getPrById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat PR setelah update', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async deletePr(id: number, caller: CallerInfo): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{ id: number; nomor_pr: string; status: string; satelit_id: number }>(
        `SELECT id, nomor_pr, status, satelit_id FROM public.pembelian_pr WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Purchase Request tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError(`Hanya PR berstatus DRAFT yang dapat dihapus`, 400);
      }

      await client.query(`DELETE FROM public.pembelian_pr WHERE id = $1`, [id]);
      await this.logAudit(client, {
        modul: 'PR',
        refId: id,
        nomorDokumen: existing.nomor_pr,
        aksi: 'DELETE',
        userId: caller.user_id,
        satelitId: existing.satelit_id,
        keterangan: `Menghapus draft PR ${existing.nomor_pr}`,
      });
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async actOnPr(
    id: number,
    action: 'submit' | 'approve' | 'approve_partial' | 'reject' | 'cancel',
    opts: { catatan?: string | null; approved_detail_ids?: number[] },
    caller: CallerInfo
  ): Promise<PrHeaderRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{ id: number; nomor_pr: string; status: string; satelit_id: number }>(
        `SELECT id, nomor_pr, status, satelit_id FROM public.pembelian_pr WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Purchase Request tidak ditemukan', 404);
      }
      const pr = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, pr.satelit_id);
      const catatan = sanitizeText(opts.catatan);

      if (action === 'submit') {
        if (pr.status !== 'DRAFT') {
          throw new PembelianValidationError(`PR berstatus ${pr.status} tidak dapat diajukan`);
        }
        await client.query(
          `UPDATE public.pembelian_pr SET status = 'DIAJUKAN', updated_at = NOW() WHERE id = $1`,
          [id]
        );
      } else if (action === 'approve') {
        if (!['DRAFT', 'DIAJUKAN', 'MENUNGGU_REVIEW'].includes(pr.status)) {
          throw new PembelianValidationError(`PR berstatus ${pr.status} tidak dapat disetujui`);
        }
        await client.query(`UPDATE public.pembelian_pr_detail SET is_approved = true WHERE pr_id = $1`, [id]);
        await client.query(
          `UPDATE public.pembelian_pr
           SET status = 'DISETUJUI_PENUH', disetujui_oleh = $1, disetujui_at = NOW(),
               catatan_approval = $2, updated_at = NOW()
           WHERE id = $3`,
          [caller.user_id, catatan, id]
        );
      } else if (action === 'approve_partial') {
        if (!['DIAJUKAN', 'MENUNGGU_REVIEW', 'DISETUJUI_SEBAGIAN'].includes(pr.status)) {
          throw new PembelianValidationError(`PR berstatus ${pr.status} tidak dapat disetujui sebagian`);
        }
        const detailRes = await client.query<{ id: number }>(
          `SELECT id FROM public.pembelian_pr_detail WHERE pr_id = $1`,
          [id]
        );
        const approvedSet = new Set((opts.approved_detail_ids || []).map(Number));
        let approvedCount = 0;
        for (const d of detailRes.rows) {
          const isOk = approvedSet.has(d.id);
          if (isOk) approvedCount++;
          await client.query(`UPDATE public.pembelian_pr_detail SET is_approved = $1 WHERE id = $2`, [isOk, d.id]);
        }
        const nextStatus =
          approvedCount === 0
            ? 'DITOLAK'
            : approvedCount === detailRes.rows.length
              ? 'DISETUJUI_PENUH'
              : 'DISETUJUI_SEBAGIAN';
        await client.query(
          `UPDATE public.pembelian_pr
           SET status = $1, disetujui_oleh = $2, disetujui_at = NOW(),
               catatan_approval = $3, updated_at = NOW()
           WHERE id = $4`,
          [nextStatus, caller.user_id, catatan, id]
        );
      } else if (action === 'reject') {
        if (!['DIAJUKAN', 'MENUNGGU_REVIEW'].includes(pr.status)) {
          throw new PembelianValidationError(`PR berstatus ${pr.status} tidak dapat ditolak`);
        }
        await client.query(`UPDATE public.pembelian_pr_detail SET is_approved = false WHERE pr_id = $1`, [id]);
        await client.query(
          `UPDATE public.pembelian_pr
           SET status = 'DITOLAK', disetujui_oleh = $1, disetujui_at = NOW(),
               catatan_approval = $2, updated_at = NOW()
           WHERE id = $3`,
          [caller.user_id, catatan, id]
        );
      } else if (action === 'cancel') {
        if (['BATAL', 'DITOLAK'].includes(pr.status)) {
          throw new PembelianValidationError(`PR sudah berstatus ${pr.status}`);
        }
        const usedRes = await client.query<{ cnt: string }>(
          `SELECT COUNT(*) AS cnt FROM public.pembelian_pr_detail WHERE pr_id = $1 AND qty_dipesan > 0`,
          [id]
        );
        if (toNum(usedRes.rows[0]?.cnt) > 0) {
          throw new PembelianValidationError('PR tidak dapat dibatalkan karena sudah ditarik ke PO aktif');
        }
        await client.query(
          `UPDATE public.pembelian_pr SET status = 'BATAL', catatan_approval = COALESCE($1, catatan_approval), updated_at = NOW() WHERE id = $2`,
          [catatan, id]
        );
      } else {
        throw new PembelianValidationError(`Aksi PR "${String(action)}" tidak valid`);
      }

      await this.logAudit(client, {
        modul: 'PR',
        refId: id,
        nomorDokumen: pr.nomor_pr,
        aksi: action.toUpperCase(),
        userId: caller.user_id,
        satelitId: pr.satelit_id,
        keterangan: catatan || `Aksi ${action} pada PR ${pr.nomor_pr}`,
      });

      await client.query('COMMIT');
      const updated = await this.getPrById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat PR', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 2. PURCHASE ORDER (PO)
  // ═══════════════════════════════════════════════════════════

  async listPo(params: ListFilterParams): Promise<{ data: PoHeaderRow[]; total: number; summary: Record<string, number> }> {
    const { limit, offset } = normalizePagination(params.limit, params.offset);
    const conditions: string[] = [];
    const values: SqlParam[] = [];
    let idx = 1;

    if (params.satelit_id) {
      conditions.push(`po.satelit_id = $${idx++}`);
      values.push(params.satelit_id);
    }
    if (params.vendor_id) {
      conditions.push(`po.vendor_id = $${idx++}`);
      values.push(params.vendor_id);
    }
    if (params.status && params.status !== 'ALL') {
      conditions.push(`po.status = $${idx++}`);
      values.push(params.status);
    }
    if (params.start_date) {
      conditions.push(`po.tanggal_po >= $${idx++}`);
      values.push(params.start_date);
    }
    if (params.end_date) {
      conditions.push(`po.tanggal_po <= $${idx++}`);
      values.push(params.end_date);
    }
    if (params.search?.trim()) {
      conditions.push(
        `(po.nomor_po ILIKE $${idx} OR v.nama_vendor ILIKE $${idx} OR COALESCE(po.keterangan, '') ILIKE $${idx})`
      );
      values.push(`%${params.search.trim()}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const baseJoins = `
      FROM public.pembelian_po po
      JOIN public.master_vendor v ON v.id = po.vendor_id
      LEFT JOIN public.satelit s ON s.id = po.satelit_id
      LEFT JOIN public.komisi k ON k.id = po.komisi_id
      LEFT JOIN public.anggaran_tahunan a ON a.id = po.anggaran_id
      LEFT JOIN public.pengguna uc ON uc.id = po.created_by
      LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
      LEFT JOIN public.pengguna ua ON ua.id = po.approved_by
      LEFT JOIN public.jemaat ja ON ja.id = ua.jemaat_id
    `;

    const [countRes, dataRes, summaryRes] = await Promise.all([
      pool.query<{ total: string }>(`SELECT COUNT(*) AS total ${baseJoins} ${where}`, values),
      pool.query<Record<string, unknown>>(
        `SELECT po.*,
                v.nama_vendor, v.kode_vendor,
                s.nama_satelit,
                k.nama_komisi,
                a.kode_dokumen AS kode_anggaran,
                a.nama_rancangan AS nama_anggaran,
                COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
                COALESCE(NULLIF(ja.nama_lengkap, ''), NULLIF(ua.username, ''), NULLIF(ua.email, ''), ua.no_hp) AS approved_by_name,
                (SELECT COUNT(*)::int FROM public.pembelian_po_detail d WHERE d.po_id = po.id) AS jumlah_item,
                (SELECT COALESCE(SUM(d.qty), 0)::numeric FROM public.pembelian_po_detail d WHERE d.po_id = po.id) AS total_qty,
                (SELECT COALESCE(SUM(d.qty_diterima), 0)::numeric FROM public.pembelian_po_detail d WHERE d.po_id = po.id) AS total_qty_diterima
         ${baseJoins}
         ${where}
         ORDER BY po.tanggal_po DESC, po.id DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
      pool.query<Record<string, string>>(
        `SELECT
           COUNT(*) AS total_count,
           COUNT(*) FILTER (WHERE po.status = 'DIPESAN') AS ordered_count,
           COUNT(*) FILTER (WHERE po.status = 'DITERIMA_SEBAGIAN') AS partial_count,
           COALESCE(SUM(po.total_po) FILTER (WHERE po.status <> 'BATAL'), 0) AS total_po,
           COALESCE(SUM(po.total_dp) FILTER (WHERE po.status <> 'BATAL'), 0) AS total_dp
         ${baseJoins} ${where}`,
        values
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    return {
      data: dataRes.rows.map((r) => ({
        ...(r as unknown as PoHeaderRow),
        subtotal: toNum(r.subtotal),
        diskon_nominal: toNum(r.diskon_nominal),
        ppn_persen: toNum(r.ppn_persen),
        ppn_nominal: toNum(r.ppn_nominal),
        ongkos_kirim: toNum(r.ongkos_kirim),
        total_po: toNum(r.total_po),
        total_dp: toNum(r.total_dp),
        jumlah_item: toNum(r.jumlah_item),
        total_qty: toNum(r.total_qty),
        total_qty_diterima: toNum(r.total_qty_diterima),
      })),
      total: toNum(countRes.rows[0]?.total),
      summary: {
        total_count: toNum(s.total_count),
        ordered_count: toNum(s.ordered_count),
        partial_count: toNum(s.partial_count),
        total_po: toNum(s.total_po),
        total_dp: toNum(s.total_dp),
      },
    };
  }

  async getPoById(id: number): Promise<PoHeaderRow | null> {
    const headerRes = await pool.query<Record<string, unknown>>(
      `SELECT po.*,
              v.nama_vendor, v.kode_vendor,
              s.nama_satelit,
              k.nama_komisi,
              a.kode_dokumen AS kode_anggaran,
              a.nama_rancangan AS nama_anggaran,
              COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
              COALESCE(NULLIF(ja.nama_lengkap, ''), NULLIF(ua.username, ''), NULLIF(ua.email, ''), ua.no_hp) AS approved_by_name
       FROM public.pembelian_po po
       JOIN public.master_vendor v ON v.id = po.vendor_id
       LEFT JOIN public.satelit s ON s.id = po.satelit_id
       LEFT JOIN public.komisi k ON k.id = po.komisi_id
       LEFT JOIN public.anggaran_tahunan a ON a.id = po.anggaran_id
       LEFT JOIN public.pengguna uc ON uc.id = po.created_by
       LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
       LEFT JOIN public.pengguna ua ON ua.id = po.approved_by
       LEFT JOIN public.jemaat ja ON ja.id = ua.jemaat_id
       WHERE po.id = $1`,
      [id]
    );
    if (headerRes.rows.length === 0) return null;

    const [detailRes, auditLogs] = await Promise.all([
      pool.query<Record<string, unknown>>(
        `SELECT d.*,
                pr.nomor_pr,
                b.kode_barang AS barang_kode,
                c.kode_akun AS coa_kode, c.nama_akun AS coa_nama
         FROM public.pembelian_po_detail d
         LEFT JOIN public.pembelian_pr_detail prd ON prd.id = d.pr_detail_id
         LEFT JOIN public.pembelian_pr pr ON pr.id = prd.pr_id
         LEFT JOIN public.barang b ON b.id = d.barang_id
         LEFT JOIN public.buku_besar_coa c ON c.id = d.coa_id
         WHERE d.po_id = $1
         ORDER BY d.id ASC`,
        [id]
      ),
      this.getAuditLogs('PO', id),
    ]);

    const h = headerRes.rows[0];
    return {
      ...(h as unknown as PoHeaderRow),
      subtotal: toNum(h.subtotal),
      diskon_nominal: toNum(h.diskon_nominal),
      ppn_persen: toNum(h.ppn_persen),
      ppn_nominal: toNum(h.ppn_nominal),
      ongkos_kirim: toNum(h.ongkos_kirim),
      total_po: toNum(h.total_po),
      total_dp: toNum(h.total_dp),
      details: detailRes.rows.map((d) => ({
        ...(d as unknown as PoDetailRow),
        qty: toNum(d.qty),
        qty_diterima: toNum(d.qty_diterima),
        qty_ditagih: toNum(d.qty_ditagih),
        harga_satuan: toNum(d.harga_satuan),
        diskon_persen: toNum(d.diskon_persen),
        ppn_persen: toNum(d.ppn_persen),
        subtotal: toNum(d.subtotal),
      })),
      audit_logs: auditLogs,
    };
  }

  private normalizePoPayload(input: PoUpsertInput) {
    if (!isValidDateStr(input.tanggal_po)) {
      throw new PembelianValidationError('Tanggal PO wajib diisi (YYYY-MM-DD)');
    }
    const vendorId = parsePositiveInt(String(input.vendor_id), 'Vendor');
    const satelitId = parsePositiveInt(String(input.satelit_id), 'Satelit');
    const anggaranId = sanitizeOptionalUuid(input.anggaran_id, 'Anggaran ID');

    if (!Array.isArray(input.details) || input.details.length === 0) {
      throw new PembelianValidationError('Minimal harus ada 1 item pada Purchase Order');
    }

    let subtotal = 0;
    let linePpnTotal = 0;
    const lines = input.details.map((d, i) => {
      const namaBarang = sanitizeText(d.nama_barang);
      if (!namaBarang) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Nama barang wajib diisi`);
      }
      const qty = toNum(d.qty);
      if (qty <= 0) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Qty harus lebih dari 0`);
      }
      const hargaSatuan = toNum(d.harga_satuan);
      if (hargaSatuan < 0) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Harga satuan tidak boleh negatif`);
      }
      const diskonPersen = Math.min(Math.max(toNum(d.diskon_persen), 0), 100);
      const linePpnPersen = Math.min(Math.max(toNum(d.ppn_persen), 0), 100);
      const lineSubtotal = roundMoney(qty * hargaSatuan * (1 - diskonPersen / 100));
      subtotal = roundMoney(subtotal + lineSubtotal);
      linePpnTotal = roundMoney(linePpnTotal + roundMoney((lineSubtotal * linePpnPersen) / 100));

      return {
        pr_detail_id: sanitizeOptionalInt(d.pr_detail_id),
        barang_id: sanitizeOptionalInt(d.barang_id),
        coa_id: sanitizeOptionalInt(d.coa_id),
        nama_barang: namaBarang,
        qty,
        satuan: sanitizeText(d.satuan) || 'Pcs',
        harga_satuan: hargaSatuan,
        diskon_persen: diskonPersen,
        ppn_persen: linePpnPersen,
        subtotal: lineSubtotal,
        keterangan: sanitizeText(d.keterangan),
      };
    });

    const diskonNominal = Math.max(0, roundMoney(toNum(input.diskon_nominal)));
    const headerPpnPersen = Math.min(Math.max(toNum(input.ppn_persen), 0), 100);
    const dpp = Math.max(0, roundMoney(subtotal - diskonNominal));
    const ppnNominal = headerPpnPersen > 0 ? roundMoney((dpp * headerPpnPersen) / 100) : linePpnTotal;
    const ongkosKirim = Math.max(0, roundMoney(toNum(input.ongkos_kirim)));
    const totalPo = roundMoney(dpp + ppnNominal + ongkosKirim);

    return {
      vendorId,
      satelitId,
      anggaranId,
      lines,
      subtotal,
      diskonNominal,
      headerPpnPersen,
      ppnNominal,
      ongkosKirim,
      totalPo,
    };
  }

  async createPo(input: PoUpsertInput, userId: number): Promise<PoHeaderRow> {
    const n = this.normalizePoPayload(input);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await this.getSatelitCode(client, n.satelitId);
      await this.getVendorName(client, n.vendorId);
      const nomorPo = await this.generateDocNumber(client, 'pembelian_po', 'nomor_po', 'PO', input.tanggal_po);

      const headerRes = await client.query<{ id: number }>(
        `INSERT INTO public.pembelian_po
           (nomor_po, vendor_id, satelit_id, komisi_id, anggaran_id, tanggal_po,
            tanggal_kirim_diharapkan, syarat_pembayaran, alamat_pengiriman, keterangan,
            catatan_vendor, subtotal, diskon_nominal, ppn_persen, ppn_nominal, ongkos_kirim,
            total_po, status, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'DRAFT',$18)
         RETURNING id`,
        [
          nomorPo,
          n.vendorId,
          n.satelitId,
          sanitizeOptionalInt(input.komisi_id),
          n.anggaranId,
          input.tanggal_po.slice(0, 10),
          isValidDateStr(input.tanggal_kirim_diharapkan) ? input.tanggal_kirim_diharapkan.slice(0, 10) : null,
          sanitizeText(input.syarat_pembayaran),
          sanitizeText(input.alamat_pengiriman),
          sanitizeText(input.keterangan),
          sanitizeText(input.catatan_vendor),
          n.subtotal,
          n.diskonNominal,
          n.headerPpnPersen,
          n.ppnNominal,
          n.ongkosKirim,
          n.totalPo,
          userId,
        ]
      );
      const poId = headerRes.rows[0].id;

      for (const line of n.lines) {
        await client.query(
          `INSERT INTO public.pembelian_po_detail
             (po_id, pr_detail_id, barang_id, coa_id, nama_barang, qty, satuan,
              harga_satuan, diskon_persen, ppn_persen, subtotal, keterangan)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [
            poId,
            line.pr_detail_id,
            line.barang_id,
            line.coa_id,
            line.nama_barang,
            line.qty,
            line.satuan,
            line.harga_satuan,
            line.diskon_persen,
            line.ppn_persen,
            line.subtotal,
            line.keterangan,
          ]
        );
      }

      await this.logAudit(client, {
        modul: 'PO',
        refId: poId,
        nomorDokumen: nomorPo,
        aksi: 'CREATE',
        userId,
        satelitId: n.satelitId,
        keterangan: `Membuat draft PO ${nomorPo} (total Rp ${n.totalPo})`,
      });

      await client.query('COMMIT');
      const created = await this.getPoById(poId);
      if (!created) throw new PembelianValidationError('Gagal memuat PO', 500);
      return created;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async updatePo(id: number, input: PoUpsertInput, caller: CallerInfo): Promise<PoHeaderRow> {
    const n = this.normalizePoPayload(input);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{ id: number; nomor_po: string; status: string; satelit_id: number }>(
        `SELECT id, nomor_po, status, satelit_id FROM public.pembelian_po WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Purchase Order tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError(`PO berstatus ${existing.status} tidak dapat diubah`);
      }

      const targetSatelitId = canMultiSatelit(caller) ? n.satelitId : existing.satelit_id;
      await this.getVendorName(client, n.vendorId);

      await client.query(
        `UPDATE public.pembelian_po
         SET vendor_id = $1, satelit_id = $2, komisi_id = $3, anggaran_id = $4,
             tanggal_po = $5, tanggal_kirim_diharapkan = $6, syarat_pembayaran = $7,
             alamat_pengiriman = $8, keterangan = $9, catatan_vendor = $10,
             subtotal = $11, diskon_nominal = $12, ppn_persen = $13, ppn_nominal = $14,
             ongkos_kirim = $15, total_po = $16, updated_at = NOW()
         WHERE id = $17`,
        [
          n.vendorId,
          targetSatelitId,
          sanitizeOptionalInt(input.komisi_id),
          n.anggaranId,
          input.tanggal_po.slice(0, 10),
          isValidDateStr(input.tanggal_kirim_diharapkan) ? input.tanggal_kirim_diharapkan.slice(0, 10) : null,
          sanitizeText(input.syarat_pembayaran),
          sanitizeText(input.alamat_pengiriman),
          sanitizeText(input.keterangan),
          sanitizeText(input.catatan_vendor),
          n.subtotal,
          n.diskonNominal,
          n.headerPpnPersen,
          n.ppnNominal,
          n.ongkosKirim,
          n.totalPo,
          id,
        ]
      );

      await client.query(`DELETE FROM public.pembelian_po_detail WHERE po_id = $1`, [id]);
      for (const line of n.lines) {
        await client.query(
          `INSERT INTO public.pembelian_po_detail
             (po_id, pr_detail_id, barang_id, coa_id, nama_barang, qty, satuan,
              harga_satuan, diskon_persen, ppn_persen, subtotal, keterangan)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [
            id,
            line.pr_detail_id,
            line.barang_id,
            line.coa_id,
            line.nama_barang,
            line.qty,
            line.satuan,
            line.harga_satuan,
            line.diskon_persen,
            line.ppn_persen,
            line.subtotal,
            line.keterangan,
          ]
        );
      }

      await this.logAudit(client, {
        modul: 'PO',
        refId: id,
        nomorDokumen: existing.nomor_po,
        aksi: 'UPDATE',
        userId: caller.user_id,
        satelitId: targetSatelitId,
        keterangan: `Memperbarui draft PO ${existing.nomor_po}`,
      });

      await client.query('COMMIT');
      const updated = await this.getPoById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat PO', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async deletePo(id: number, caller: CallerInfo): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{ id: number; nomor_po: string; status: string; satelit_id: number }>(
        `SELECT id, nomor_po, status, satelit_id FROM public.pembelian_po WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Purchase Order tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError('Hanya PO berstatus DRAFT yang dapat dihapus');
      }

      await client.query(`DELETE FROM public.pembelian_po WHERE id = $1`, [id]);
      await this.logAudit(client, {
        modul: 'PO',
        refId: id,
        nomorDokumen: existing.nomor_po,
        aksi: 'DELETE',
        userId: caller.user_id,
        satelitId: existing.satelit_id,
        keterangan: `Menghapus draft PO ${existing.nomor_po}`,
      });
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async actOnPo(
    id: number,
    action: 'order' | 'close' | 'cancel',
    catatan: string | null,
    caller: CallerInfo
  ): Promise<PoHeaderRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_po: string;
        status: string;
        satelit_id: number;
        vendor_id: number;
      }>(
        `SELECT id, nomor_po, status, satelit_id, vendor_id FROM public.pembelian_po WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Purchase Order tidak ditemukan', 404);
      }
      const po = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, po.satelit_id);

      if (action === 'order') {
        if (po.status !== 'DRAFT') {
          throw new PembelianValidationError(`PO berstatus ${po.status} tidak dapat dipesan`);
        }
        if (!po.vendor_id) {
          throw new PembelianValidationError('Vendor wajib dipilih sebelum PO dipesan');
        }
        await this.getVendorName(client, po.vendor_id);

        const detailRes = await client.query<{ pr_detail_id: number | null; qty: string; nama_barang: string }>(
          `SELECT pr_detail_id, qty, nama_barang FROM public.pembelian_po_detail WHERE po_id = $1`,
          [id]
        );
        if (detailRes.rows.length === 0) {
          throw new PembelianValidationError('PO tidak memiliki item');
        }

        // Update linked PR details atomically with over-ordering guard
        for (const d of detailRes.rows) {
          if (!d.pr_detail_id) continue;
          const prdRes = await client.query<{
            id: number;
            qty: string;
            qty_dipesan: string;
            is_approved: boolean;
            pr_status: string;
          }>(
            `SELECT prd.id, prd.qty, prd.qty_dipesan, prd.is_approved, pr.status AS pr_status
             FROM public.pembelian_pr_detail prd
             JOIN public.pembelian_pr pr ON pr.id = prd.pr_id
             WHERE prd.id = $1
             FOR UPDATE OF prd`,
            [d.pr_detail_id]
          );
          if (prdRes.rows.length === 0) {
            throw new PembelianValidationError(`Item PR referensi untuk "${d.nama_barang}" tidak ditemukan`);
          }
          const prd = prdRes.rows[0];
          if (!prd.is_approved || !['DISETUJUI_SEBAGIAN', 'DISETUJUI_PENUH'].includes(prd.pr_status)) {
            throw new PembelianValidationError(`Item PR untuk "${d.nama_barang}" belum disetujui`);
          }
          const nextOrdered = roundMoney(toNum(prd.qty_dipesan) + toNum(d.qty));
          if (nextOrdered > toNum(prd.qty) + 0.0001) {
            throw new PembelianValidationError(
              `Qty pesanan untuk "${d.nama_barang}" melebihi sisa qty PR (sisa: ${roundMoney(toNum(prd.qty) - toNum(prd.qty_dipesan))})`
            );
          }
          await client.query(
            `UPDATE public.pembelian_pr_detail SET qty_dipesan = $1 WHERE id = $2`,
            [nextOrdered, prd.id]
          );
        }

        await client.query(
          `UPDATE public.pembelian_po
           SET status = 'DIPESAN', approved_by = $1, approved_at = NOW(), updated_at = NOW()
           WHERE id = $2`,
          [caller.user_id, id]
        );
      } else if (action === 'close') {
        if (!['DIPESAN', 'DITERIMA_SEBAGIAN', 'DITERIMA'].includes(po.status)) {
          throw new PembelianValidationError(`PO berstatus ${po.status} tidak dapat ditutup`);
        }
        await client.query(
          `UPDATE public.pembelian_po SET status = 'DITUTUP', updated_at = NOW() WHERE id = $1`,
          [id]
        );
      } else if (action === 'cancel') {
        if (!['DRAFT', 'DIPESAN'].includes(po.status)) {
          throw new PembelianValidationError(`PO berstatus ${po.status} tidak dapat dibatalkan`);
        }
        const [grnRes, dpRes] = await Promise.all([
          client.query<{ cnt: string }>(
            `SELECT COUNT(*) AS cnt FROM public.pembelian_grn WHERE po_id = $1 AND status <> 'BATAL'`,
            [id]
          ),
          client.query<{ cnt: string }>(
            `SELECT COUNT(*) AS cnt FROM public.pembelian_dp WHERE po_id = $1 AND status <> 'BATAL'`,
            [id]
          ),
        ]);
        if (toNum(grnRes.rows[0]?.cnt) > 0) {
          throw new PembelianValidationError('PO tidak dapat dibatalkan karena sudah memiliki GRN aktif');
        }
        if (toNum(dpRes.rows[0]?.cnt) > 0) {
          throw new PembelianValidationError('PO tidak dapat dibatalkan karena sudah memiliki DP aktif');
        }

        if (po.status === 'DIPESAN') {
          const detailRes = await client.query<{ pr_detail_id: number | null; qty: string }>(
            `SELECT pr_detail_id, qty FROM public.pembelian_po_detail WHERE po_id = $1`,
            [id]
          );
          for (const d of detailRes.rows) {
            if (!d.pr_detail_id) continue;
            await client.query(
              `UPDATE public.pembelian_pr_detail
               SET qty_dipesan = GREATEST(0, qty_dipesan - $1)
               WHERE id = $2`,
              [toNum(d.qty), d.pr_detail_id]
            );
          }
        }

        await client.query(
          `UPDATE public.pembelian_po SET status = 'BATAL', updated_at = NOW() WHERE id = $1`,
          [id]
        );
      } else {
        throw new PembelianValidationError(`Aksi PO "${String(action)}" tidak valid`);
      }

      await this.logAudit(client, {
        modul: 'PO',
        refId: id,
        nomorDokumen: po.nomor_po,
        aksi: action.toUpperCase(),
        userId: caller.user_id,
        satelitId: po.satelit_id,
        keterangan: sanitizeText(catatan) || `Aksi ${action} pada PO ${po.nomor_po}`,
      });

      await client.query('COMMIT');
      const updated = await this.getPoById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat PO', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 3. GOODS RECEIPT NOTE (GRN)
  // ═══════════════════════════════════════════════════════════

  async listGrn(params: ListFilterParams): Promise<{ data: GrnHeaderRow[]; total: number; summary: Record<string, number> }> {
    const { limit, offset } = normalizePagination(params.limit, params.offset);
    const conditions: string[] = [];
    const values: SqlParam[] = [];
    let idx = 1;

    if (params.satelit_id) {
      conditions.push(`g.satelit_id = $${idx++}`);
      values.push(params.satelit_id);
    }
    if (params.vendor_id) {
      conditions.push(`g.vendor_id = $${idx++}`);
      values.push(params.vendor_id);
    }
    if (params.po_id) {
      conditions.push(`g.po_id = $${idx++}`);
      values.push(params.po_id);
    }
    if (params.status && params.status !== 'ALL') {
      conditions.push(`g.status = $${idx++}`);
      values.push(params.status);
    }
    if (params.start_date) {
      conditions.push(`g.tanggal_terima >= $${idx++}`);
      values.push(params.start_date);
    }
    if (params.end_date) {
      conditions.push(`g.tanggal_terima <= $${idx++}`);
      values.push(params.end_date);
    }
    if (params.search?.trim()) {
      conditions.push(
        `(g.nomor_grn ILIKE $${idx} OR po.nomor_po ILIKE $${idx} OR v.nama_vendor ILIKE $${idx} OR COALESCE(g.no_surat_jalan, '') ILIKE $${idx})`
      );
      values.push(`%${params.search.trim()}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const baseJoins = `
      FROM public.pembelian_grn g
      JOIN public.pembelian_po po ON po.id = g.po_id
      JOIN public.master_vendor v ON v.id = g.vendor_id
      LEFT JOIN public.satelit s ON s.id = g.satelit_id
      LEFT JOIN public.master_sublokasi sub ON sub.id = g.sublokasi_id
      LEFT JOIN public.pengguna up ON up.id = g.penerima_id
      LEFT JOIN public.jemaat jp ON jp.id = up.jemaat_id
    `;

    const [countRes, dataRes, summaryRes] = await Promise.all([
      pool.query<{ total: string }>(`SELECT COUNT(*) AS total ${baseJoins} ${where}`, values),
      pool.query<Record<string, unknown>>(
        `SELECT g.*,
                po.nomor_po,
                v.nama_vendor,
                s.nama_satelit,
                sub.nama AS nama_sublokasi,
                COALESCE(NULLIF(jp.nama_lengkap, ''), NULLIF(up.username, ''), NULLIF(up.email, ''), up.no_hp) AS penerima_name,
                (SELECT COUNT(*)::int FROM public.pembelian_grn_detail d WHERE d.grn_id = g.id) AS jumlah_item,
                (SELECT COALESCE(SUM(d.qty_diterima_baik), 0)::numeric FROM public.pembelian_grn_detail d WHERE d.grn_id = g.id) AS total_qty_baik,
                (SELECT COALESCE(SUM(d.qty_bermasalah), 0)::numeric FROM public.pembelian_grn_detail d WHERE d.grn_id = g.id) AS total_qty_bermasalah
         ${baseJoins}
         ${where}
         ORDER BY g.tanggal_terima DESC, g.id DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
      pool.query<Record<string, string>>(
        `SELECT
           COUNT(*) AS total_count,
           COUNT(*) FILTER (WHERE g.status = 'DRAFT') AS draft_count,
           COUNT(*) FILTER (WHERE g.status = 'DITERIMA') AS received_count,
           COUNT(*) FILTER (WHERE g.status = 'DITERIMA_SEBAGIAN') AS partial_count
         ${baseJoins} ${where}`,
        values
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    return {
      data: dataRes.rows.map((r) => ({
        ...(r as unknown as GrnHeaderRow),
        jumlah_item: toNum(r.jumlah_item),
        total_qty_baik: toNum(r.total_qty_baik),
        total_qty_bermasalah: toNum(r.total_qty_bermasalah),
      })),
      total: toNum(countRes.rows[0]?.total),
      summary: {
        total_count: toNum(s.total_count),
        draft_count: toNum(s.draft_count),
        received_count: toNum(s.received_count),
        partial_count: toNum(s.partial_count),
      },
    };
  }

  async getGrnById(id: number): Promise<GrnHeaderRow | null> {
    const headerRes = await pool.query<Record<string, unknown>>(
      `SELECT g.*,
              po.nomor_po,
              v.nama_vendor,
              s.nama_satelit,
              sub.nama AS nama_sublokasi,
              COALESCE(NULLIF(jp.nama_lengkap, ''), NULLIF(up.username, ''), NULLIF(up.email, ''), up.no_hp) AS penerima_name
       FROM public.pembelian_grn g
       JOIN public.pembelian_po po ON po.id = g.po_id
       JOIN public.master_vendor v ON v.id = g.vendor_id
       LEFT JOIN public.satelit s ON s.id = g.satelit_id
       LEFT JOIN public.master_sublokasi sub ON sub.id = g.sublokasi_id
       LEFT JOIN public.pengguna up ON up.id = g.penerima_id
       LEFT JOIN public.jemaat jp ON jp.id = up.jemaat_id
       WHERE g.id = $1`,
      [id]
    );
    if (headerRes.rows.length === 0) return null;

    const [detailRes, auditLogs] = await Promise.all([
      pool.query<Record<string, unknown>>(
        `SELECT d.*,
                b.kode_barang AS barang_kode,
                sb.kode_barang AS synced_barang_kode,
                pod.coa_id,
                pod.harga_satuan::numeric AS harga_satuan
         FROM public.pembelian_grn_detail d
         JOIN public.pembelian_po_detail pod ON pod.id = d.po_detail_id
         LEFT JOIN public.barang b ON b.id = d.barang_id
         LEFT JOIN public.barang sb ON sb.id = d.synced_barang_id
         WHERE d.grn_id = $1
         ORDER BY d.id ASC`,
        [id]
      ),
      this.getAuditLogs('GRN', id),
    ]);

    const h = headerRes.rows[0];
    return {
      ...(h as unknown as GrnHeaderRow),
      details: detailRes.rows.map((d) => ({
        ...(d as unknown as GrnDetailRow),
        harga_satuan: toNum(d.harga_satuan),
        qty_dipesan: toNum(d.qty_dipesan),
        qty_sebelumnya: toNum(d.qty_sebelumnya),
        qty_diterima_baik: toNum(d.qty_diterima_baik),
        qty_bermasalah: toNum(d.qty_bermasalah),
        sync_inventaris: Boolean(d.sync_inventaris),
      })),
      audit_logs: auditLogs,
    };
  }

  private async loadAndValidateGrnLines(
    client: PoolClient,
    poId: number,
    details: GrnUpsertInput['details']
  ) {
    if (!Array.isArray(details) || details.length === 0) {
      throw new PembelianValidationError('Minimal harus ada 1 baris penerimaan barang');
    }
    const result = [];
    for (let i = 0; i < details.length; i++) {
      const d = details[i];
      const poDetailId = parsePositiveInt(String(d.po_detail_id), `PO Detail baris ke-${i + 1}`);
      const podRes = await client.query<{
        id: number;
        po_id: number;
        barang_id: number | null;
        nama_barang: string;
        satuan: string;
        qty: string;
        qty_diterima: string;
      }>(
        `SELECT id, po_id, barang_id, nama_barang, satuan, qty, qty_diterima
         FROM public.pembelian_po_detail
         WHERE id = $1 AND po_id = $2`,
        [poDetailId, poId]
      );
      if (podRes.rows.length === 0) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Item PO tidak sesuai dengan PO yang dipilih`);
      }
      const pod = podRes.rows[0];
      const qtyBaik = Math.max(0, toNum(d.qty_diterima_baik));
      const qtyBermasalah = Math.max(0, toNum(d.qty_bermasalah));
      if (qtyBaik <= 0 && qtyBermasalah <= 0) {
        throw new PembelianValidationError(
          `Baris ke-${i + 1} (${pod.nama_barang}): Qty diterima baik atau bermasalah harus > 0`
        );
      }
      const qtyDipesan = toNum(pod.qty);
      const qtySebelumnya = toNum(pod.qty_diterima);
      if (qtySebelumnya + qtyBaik > qtyDipesan + 0.0001) {
        throw new PembelianValidationError(
          `Baris ke-${i + 1} (${pod.nama_barang}): Qty baik melebihi sisa PO (sisa: ${roundMoney(qtyDipesan - qtySebelumnya)})`
        );
      }
      const kondisiRaw = d.kondisi || 'Baik';
      const kondisi: GrnKondisi = VALID_GRN_KONDISI.has(kondisiRaw) ? (kondisiRaw as GrnKondisi) : 'Baik';

      result.push({
        po_detail_id: pod.id,
        barang_id: sanitizeOptionalInt(d.barang_id) ?? pod.barang_id,
        nama_barang: sanitizeText(d.nama_barang) || pod.nama_barang,
        satuan: sanitizeText(d.satuan) || pod.satuan,
        qty_dipesan: qtyDipesan,
        qty_sebelumnya: qtySebelumnya,
        qty_diterima_baik: qtyBaik,
        qty_bermasalah: qtyBermasalah,
        kondisi,
        catatan_kondisi: sanitizeText(d.catatan_kondisi),
        foto_bukti_url: sanitizeText(d.foto_bukti_url),
        sync_inventaris: Boolean(d.sync_inventaris),
      });
    }
    return result;
  }

  async createGrn(input: GrnUpsertInput, caller: CallerInfo): Promise<GrnHeaderRow> {
    if (!isValidDateStr(input.tanggal_terima)) {
      throw new PembelianValidationError('Tanggal terima wajib diisi (YYYY-MM-DD)');
    }
    const poId = parsePositiveInt(String(input.po_id), 'PO');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const poRes = await client.query<{ id: number; vendor_id: number; satelit_id: number; status: string }>(
        `SELECT id, vendor_id, satelit_id, status FROM public.pembelian_po WHERE id = $1`,
        [poId]
      );
      if (poRes.rows.length === 0) {
        throw new PembelianValidationError('Purchase Order tidak ditemukan', 404);
      }
      const po = poRes.rows[0];
      enforceRecordSatelitAccess(caller, po.satelit_id);
      if (!['DIPESAN', 'DITERIMA_SEBAGIAN'].includes(po.status)) {
        throw new PembelianValidationError(`PO berstatus ${po.status} tidak dapat menerima barang`);
      }

      const lines = await this.loadAndValidateGrnLines(client, poId, input.details);
      const nomorGrn = await this.generateDocNumber(client, 'pembelian_grn', 'nomor_grn', 'GRN', input.tanggal_terima);

      const headerRes = await client.query<{ id: number }>(
        `INSERT INTO public.pembelian_grn
           (nomor_grn, po_id, vendor_id, satelit_id, sublokasi_id, tanggal_terima,
            no_surat_jalan, lampiran_url, catatan_umum, status, penerima_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'DRAFT',$10)
         RETURNING id`,
        [
          nomorGrn,
          poId,
          po.vendor_id,
          po.satelit_id,
          sanitizeOptionalInt(input.sublokasi_id),
          input.tanggal_terima.slice(0, 10),
          sanitizeText(input.no_surat_jalan),
          sanitizeText(input.lampiran_url),
          sanitizeText(input.catatan_umum),
          caller.user_id,
        ]
      );
      const grnId = headerRes.rows[0].id;

      for (const line of lines) {
        await client.query(
          `INSERT INTO public.pembelian_grn_detail
             (grn_id, po_detail_id, barang_id, nama_barang, satuan, qty_dipesan, qty_sebelumnya,
              qty_diterima_baik, qty_bermasalah, kondisi, catatan_kondisi, foto_bukti_url, sync_inventaris)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            grnId,
            line.po_detail_id,
            line.barang_id,
            line.nama_barang,
            line.satuan,
            line.qty_dipesan,
            line.qty_sebelumnya,
            line.qty_diterima_baik,
            line.qty_bermasalah,
            line.kondisi,
            line.catatan_kondisi,
            line.foto_bukti_url,
            line.sync_inventaris,
          ]
        );
      }

      await this.logAudit(client, {
        modul: 'GRN',
        refId: grnId,
        nomorDokumen: nomorGrn,
        aksi: 'CREATE',
        userId: caller.user_id,
        satelitId: po.satelit_id,
        keterangan: `Membuat draft GRN ${nomorGrn}`,
      });

      await client.query('COMMIT');
      const created = await this.getGrnById(grnId);
      if (!created) throw new PembelianValidationError('Gagal memuat GRN', 500);
      return created;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async updateGrn(id: number, input: GrnUpsertInput, caller: CallerInfo): Promise<GrnHeaderRow> {
    if (!isValidDateStr(input.tanggal_terima)) {
      throw new PembelianValidationError('Tanggal terima wajib diisi (YYYY-MM-DD)');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_grn: string;
        po_id: number;
        satelit_id: number;
        status: string;
      }>(
        `SELECT id, nomor_grn, po_id, satelit_id, status FROM public.pembelian_grn WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('GRN tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError(`GRN berstatus ${existing.status} tidak dapat diubah`);
      }

      const lines = await this.loadAndValidateGrnLines(client, existing.po_id, input.details);

      await client.query(
        `UPDATE public.pembelian_grn
         SET sublokasi_id = $1, tanggal_terima = $2, no_surat_jalan = $3,
             lampiran_url = $4, catatan_umum = $5, updated_at = NOW()
         WHERE id = $6`,
        [
          sanitizeOptionalInt(input.sublokasi_id),
          input.tanggal_terima.slice(0, 10),
          sanitizeText(input.no_surat_jalan),
          sanitizeText(input.lampiran_url),
          sanitizeText(input.catatan_umum),
          id,
        ]
      );

      await client.query(`DELETE FROM public.pembelian_grn_detail WHERE grn_id = $1`, [id]);
      for (const line of lines) {
        await client.query(
          `INSERT INTO public.pembelian_grn_detail
             (grn_id, po_detail_id, barang_id, nama_barang, satuan, qty_dipesan, qty_sebelumnya,
              qty_diterima_baik, qty_bermasalah, kondisi, catatan_kondisi, foto_bukti_url, sync_inventaris)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            id,
            line.po_detail_id,
            line.barang_id,
            line.nama_barang,
            line.satuan,
            line.qty_dipesan,
            line.qty_sebelumnya,
            line.qty_diterima_baik,
            line.qty_bermasalah,
            line.kondisi,
            line.catatan_kondisi,
            line.foto_bukti_url,
            line.sync_inventaris,
          ]
        );
      }

      await this.logAudit(client, {
        modul: 'GRN',
        refId: id,
        nomorDokumen: existing.nomor_grn,
        aksi: 'UPDATE',
        userId: caller.user_id,
        satelitId: existing.satelit_id,
        keterangan: `Memperbarui draft GRN ${existing.nomor_grn}`,
      });

      await client.query('COMMIT');
      const updated = await this.getGrnById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat GRN', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async deleteGrn(id: number, caller: CallerInfo): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{ id: number; nomor_grn: string; satelit_id: number; status: string }>(
        `SELECT id, nomor_grn, satelit_id, status FROM public.pembelian_grn WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('GRN tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError('Hanya GRN berstatus DRAFT yang dapat dihapus');
      }

      await client.query(`DELETE FROM public.pembelian_grn WHERE id = $1`, [id]);
      await this.logAudit(client, {
        modul: 'GRN',
        refId: id,
        nomorDokumen: existing.nomor_grn,
        aksi: 'DELETE',
        userId: caller.user_id,
        satelitId: existing.satelit_id,
        keterangan: `Menghapus draft GRN ${existing.nomor_grn}`,
      });
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async actOnGrn(
    id: number,
    action: 'post' | 'cancel',
    opts: { kategori_barang_map?: Record<string, number> },
    caller: CallerInfo
  ): Promise<GrnHeaderRow> {
    const invRepo = new InventarisRepository();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_grn: string;
        po_id: number;
        vendor_id: number;
        satelit_id: number;
        sublokasi_id: number | null;
        tanggal_terima: string;
        status: string;
      }>(
        `SELECT id, nomor_grn, po_id, vendor_id, satelit_id, sublokasi_id, tanggal_terima, status
         FROM public.pembelian_grn WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('GRN tidak ditemukan', 404);
      }
      const grn = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, grn.satelit_id);

      if (action === 'cancel') {
        if (grn.status !== 'DRAFT') {
          throw new PembelianValidationError(`GRN berstatus ${grn.status} tidak dapat dibatalkan`);
        }
        await client.query(`UPDATE public.pembelian_grn SET status = 'BATAL', updated_at = NOW() WHERE id = $1`, [id]);
        await this.logAudit(client, {
          modul: 'GRN',
          refId: id,
          nomorDokumen: grn.nomor_grn,
          aksi: 'CANCEL',
          userId: caller.user_id,
          satelitId: grn.satelit_id,
          keterangan: `Membatalkan GRN ${grn.nomor_grn}`,
        });
        await client.query('COMMIT');
        const cancelled = await this.getGrnById(id);
        if (!cancelled) throw new PembelianValidationError('Gagal memuat GRN', 500);
        return cancelled;
      }

      if (action !== 'post') {
        throw new PembelianValidationError(`Aksi GRN "${String(action)}" tidak valid`);
      }
      if (grn.status !== 'DRAFT') {
        throw new PembelianValidationError(`GRN berstatus ${grn.status} sudah diposting`);
      }

      const detailRes = await client.query<{
        id: number;
        po_detail_id: number;
        barang_id: number | null;
        nama_barang: string;
        qty_diterima_baik: string;
        sync_inventaris: boolean;
      }>(
        `SELECT id, po_detail_id, barang_id, nama_barang, qty_diterima_baik, sync_inventaris
         FROM public.pembelian_grn_detail WHERE grn_id = $1`,
        [id]
      );
      if (detailRes.rows.length === 0) {
        throw new PembelianValidationError('GRN tidak memiliki item');
      }

      // Lock fallback category once if needed
      let fallbackKategoriId: number | null = null;
      const tahunPerolehan = Number(parseDateParts(grn.tanggal_terima).yyyy);

      for (const d of detailRes.rows) {
        const qtyBaik = toNum(d.qty_diterima_baik);
        const podRes = await client.query<{
          id: number;
          qty: string;
          qty_diterima: string;
          harga_satuan: string;
        }>(
          `SELECT id, qty, qty_diterima, harga_satuan
           FROM public.pembelian_po_detail WHERE id = $1 FOR UPDATE`,
          [d.po_detail_id]
        );
        if (podRes.rows.length === 0) {
          throw new PembelianValidationError(`Item PO referensi untuk "${d.nama_barang}" tidak ditemukan`);
        }
        const pod = podRes.rows[0];
        const nextReceived = roundMoney(toNum(pod.qty_diterima) + qtyBaik);
        if (nextReceived > toNum(pod.qty) + 0.0001) {
          throw new PembelianValidationError(
            `Penerimaan "${d.nama_barang}" melebihi sisa PO (sisa: ${roundMoney(toNum(pod.qty) - toNum(pod.qty_diterima))})`
          );
        }

        await client.query(
          `UPDATE public.pembelian_po_detail SET qty_diterima = $1 WHERE id = $2`,
          [nextReceived, pod.id]
        );

        // Optional sync to Inventaris (barang + inventaris_audit_log)
        if (d.sync_inventaris && qtyBaik > 0) {
          const intQty = Math.max(1, Math.round(qtyBaik));
          let syncedBarangId: number | null = d.barang_id;
          if (syncedBarangId) {
            await client.query(
              `UPDATE public.barang
               SET jumlah = jumlah + $1, updated_by = $2, updated_at = CURRENT_TIMESTAMP
               WHERE id = $3 AND is_deleted = false`,
              [intQty, caller.user_id, syncedBarangId]
            );
            await client.query(
              `INSERT INTO public.inventaris_audit_log
                 (barang_id, aksi, user_id, role_id, satelit_id, keterangan)
               VALUES ($1, 'UPDATE'::audit_action, $2, $3, $4, $5)`,
              [
                syncedBarangId,
                caller.user_id,
                caller.role_id || null,
                grn.satelit_id,
                `Penambahan stok +${intQty} dari penerimaan GRN ${grn.nomor_grn}`,
              ]
            );
          } else {
            const requestedKat = opts.kategori_barang_map?.[String(d.id)];
            let kategoriId = requestedKat && requestedKat > 0 ? requestedKat : fallbackKategoriId;
            if (!kategoriId) {
              const katRes = await client.query<{ id: number }>(
                `SELECT id FROM public.master_kategori_barang WHERE is_active = true ORDER BY id ASC LIMIT 1`
              );
              if (katRes.rows.length === 0) {
                throw new PembelianValidationError('Master kategori barang kosong, tidak dapat membuat aset baru');
              }
              fallbackKategoriId = katRes.rows[0].id;
              kategoriId = fallbackKategoriId;
            }
            const kodeBarang = await invRepo.generateKodeBarang(client, kategoriId, tahunPerolehan);
            const nilaiPerolehan = toNum(pod.harga_satuan);
            const isAktivaTetap = nilaiPerolehan >= 3000000;
            const insertBarang = await client.query<{ id: number }>(
              `INSERT INTO public.barang
                 (kode_barang, nama, kategori_id, deskripsi, jumlah, kondisi, tahun_perolehan,
                  nilai_perolehan, is_aktiva_tetap, pemilik_tipe, pemilik_satelit_id,
                  lokasi_satelit_id, lokasi_sublokasi_id, tipe_barang, created_by, updated_by)
               VALUES ($1,$2,$3,$4,$5,'Baik',$6,$7,$8,'Satelit',$9,$9,$10,'massal',$11,$11)
               RETURNING id`,
              [
                kodeBarang,
                d.nama_barang,
                kategoriId,
                `Dibuat otomatis dari GRN ${grn.nomor_grn}`,
                intQty,
                tahunPerolehan,
                nilaiPerolehan,
                isAktivaTetap,
                grn.satelit_id,
                grn.sublokasi_id,
                caller.user_id,
              ]
            );
            syncedBarangId = insertBarang.rows[0].id;
            await client.query(
              `INSERT INTO public.inventaris_audit_log
                 (barang_id, aksi, user_id, role_id, satelit_id, keterangan)
               VALUES ($1, 'CREATE'::audit_action, $2, $3, $4, $5)`,
              [
                syncedBarangId,
                caller.user_id,
                caller.role_id || null,
                grn.satelit_id,
                `Aset/stok baru (${kodeBarang}, qty ${intQty}) dari penerimaan GRN ${grn.nomor_grn}`,
              ]
            );
          }

          await client.query(
            `UPDATE public.pembelian_grn_detail SET synced_barang_id = $1, barang_id = COALESCE(barang_id, $1) WHERE id = $2`,
            [syncedBarangId, d.id]
          );
        }
      }

      // Compute PO overall receipt status
      const poTotals = await client.query<{ unfulfilled: string }>(
        `SELECT COUNT(*) FILTER (WHERE qty_diterima + 0.0001 < qty) AS unfulfilled
         FROM public.pembelian_po_detail WHERE po_id = $1`,
        [grn.po_id]
      );
      const isFull = toNum(poTotals.rows[0]?.unfulfilled) === 0;
      const nextStatus = isFull ? 'DITERIMA' : 'DITERIMA_SEBAGIAN';

      await client.query(
        `UPDATE public.pembelian_grn SET status = $1, posted_at = NOW(), updated_at = NOW() WHERE id = $2`,
        [nextStatus, id]
      );
      await client.query(
        `UPDATE public.pembelian_po SET status = $1, updated_at = NOW() WHERE id = $2 AND status IN ('DIPESAN', 'DITERIMA_SEBAGIAN')`,
        [nextStatus, grn.po_id]
      );

      await this.logAudit(client, {
        modul: 'GRN',
        refId: id,
        nomorDokumen: grn.nomor_grn,
        aksi: 'POST',
        userId: caller.user_id,
        satelitId: grn.satelit_id,
        keterangan: `Posting GRN ${grn.nomor_grn} -> status ${nextStatus}`,
      });

      await client.query('COMMIT');
      const posted = await this.getGrnById(id);
      if (!posted) throw new PembelianValidationError('Gagal memuat GRN', 500);
      return posted;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 4. UANG MUKA PEMBELIAN (DP)
  // ═══════════════════════════════════════════════════════════

  async listDp(params: ListFilterParams): Promise<{ data: DpRow[]; total: number; summary: Record<string, number> }> {
    const { limit, offset } = normalizePagination(params.limit, params.offset);
    const conditions: string[] = [];
    const values: SqlParam[] = [];
    let idx = 1;

    if (params.satelit_id) {
      conditions.push(`dp.satelit_id = $${idx++}`);
      values.push(params.satelit_id);
    }
    if (params.vendor_id) {
      conditions.push(`dp.vendor_id = $${idx++}`);
      values.push(params.vendor_id);
    }
    if (params.po_id) {
      conditions.push(`dp.po_id = $${idx++}`);
      values.push(params.po_id);
    }
    if (params.status && params.status !== 'ALL') {
      conditions.push(`dp.status = $${idx++}`);
      values.push(params.status);
    }
    if (params.start_date) {
      conditions.push(`dp.tanggal_dokumen >= $${idx++}`);
      values.push(params.start_date);
    }
    if (params.end_date) {
      conditions.push(`dp.tanggal_dokumen <= $${idx++}`);
      values.push(params.end_date);
    }
    if (params.search?.trim()) {
      conditions.push(
        `(dp.nomor_dp ILIKE $${idx} OR po.nomor_po ILIKE $${idx} OR v.nama_vendor ILIKE $${idx})`
      );
      values.push(`%${params.search.trim()}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const baseJoins = `
      FROM public.pembelian_dp dp
      JOIN public.pembelian_po po ON po.id = dp.po_id
      JOIN public.master_vendor v ON v.id = dp.vendor_id
      LEFT JOIN public.satelit s ON s.id = dp.satelit_id
      JOIN public.buku_besar_coa ck ON ck.id = dp.kas_bank_coa_id
      JOIN public.buku_besar_coa cd ON cd.id = dp.dp_coa_id
      LEFT JOIN public.buku_besar_jurnal bj ON bj.id = dp.jurnal_id
      LEFT JOIN public.pengguna uc ON uc.id = dp.created_by
      LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
      LEFT JOIN public.pengguna ucf ON ucf.id = dp.confirmed_by
      LEFT JOIN public.jemaat jcf ON jcf.id = ucf.jemaat_id
    `;

    const [countRes, dataRes, summaryRes] = await Promise.all([
      pool.query<{ total: string }>(`SELECT COUNT(*) AS total ${baseJoins} ${where}`, values),
      pool.query<Record<string, unknown>>(
        `SELECT dp.*,
                po.nomor_po, po.total_po::numeric AS total_po, po.total_dp::numeric AS po_total_dp,
                v.nama_vendor, s.nama_satelit,
                ck.kode_akun AS kas_bank_kode, ck.nama_akun AS kas_bank_nama,
                cd.kode_akun AS dp_coa_kode, cd.nama_akun AS dp_coa_nama,
                bj.nomor_referensi AS jurnal_nomor_referensi,
                COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
                COALESCE(NULLIF(jcf.nama_lengkap, ''), NULLIF(ucf.username, ''), NULLIF(ucf.email, ''), ucf.no_hp) AS confirmed_by_name
         ${baseJoins}
         ${where}
         ORDER BY dp.tanggal_dokumen DESC, dp.id DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
      pool.query<Record<string, string>>(
        `SELECT
           COUNT(*) AS total_count,
           COUNT(*) FILTER (WHERE dp.status = 'MENUNGGU_KONFIRMASI') AS waiting_count,
           COUNT(*) FILTER (WHERE dp.status = 'DIKONFIRMASI') AS confirmed_count,
           COUNT(*) FILTER (WHERE dp.status IN ('SEBAGIAN_DIPERHITUNGKAN', 'DIPERHITUNGKAN')) AS allocated_count,
           COALESCE(SUM(dp.nominal_dp) FILTER (WHERE dp.status <> 'BATAL'), 0) AS total_nominal_dp
         ${baseJoins} ${where}`,
        values
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    return {
      data: dataRes.rows.map((r) => ({
        ...(r as unknown as DpRow),
        total_po: toNum(r.total_po),
        po_total_dp: toNum(r.po_total_dp),
        nominal_dp: toNum(r.nominal_dp),
        nominal_teralokasi: toNum(r.nominal_teralokasi),
        sisa_dp: roundMoney(toNum(r.nominal_dp) - toNum(r.nominal_teralokasi)),
      })),
      total: toNum(countRes.rows[0]?.total),
      summary: {
        total_count: toNum(s.total_count),
        waiting_count: toNum(s.waiting_count),
        confirmed_count: toNum(s.confirmed_count),
        allocated_count: toNum(s.allocated_count),
        total_nominal_dp: toNum(s.total_nominal_dp),
      },
    };
  }

  async getDpById(id: number): Promise<DpRow | null> {
    const res = await pool.query<Record<string, unknown>>(
      `SELECT dp.*,
              po.nomor_po, po.total_po::numeric AS total_po, po.total_dp::numeric AS po_total_dp,
              v.nama_vendor, s.nama_satelit,
              ck.kode_akun AS kas_bank_kode, ck.nama_akun AS kas_bank_nama,
              cd.kode_akun AS dp_coa_kode, cd.nama_akun AS dp_coa_nama,
              bj.nomor_referensi AS jurnal_nomor_referensi,
              COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
              COALESCE(NULLIF(jcf.nama_lengkap, ''), NULLIF(ucf.username, ''), NULLIF(ucf.email, ''), ucf.no_hp) AS confirmed_by_name
       FROM public.pembelian_dp dp
       JOIN public.pembelian_po po ON po.id = dp.po_id
       JOIN public.master_vendor v ON v.id = dp.vendor_id
       LEFT JOIN public.satelit s ON s.id = dp.satelit_id
       JOIN public.buku_besar_coa ck ON ck.id = dp.kas_bank_coa_id
       JOIN public.buku_besar_coa cd ON cd.id = dp.dp_coa_id
       LEFT JOIN public.buku_besar_jurnal bj ON bj.id = dp.jurnal_id
       LEFT JOIN public.pengguna uc ON uc.id = dp.created_by
       LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
       LEFT JOIN public.pengguna ucf ON ucf.id = dp.confirmed_by
       LEFT JOIN public.jemaat jcf ON jcf.id = ucf.jemaat_id
       WHERE dp.id = $1`,
      [id]
    );
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    const auditLogs = await this.getAuditLogs('DP', id);
    return {
      ...(r as unknown as DpRow),
      total_po: toNum(r.total_po),
      po_total_dp: toNum(r.po_total_dp),
      nominal_dp: toNum(r.nominal_dp),
      nominal_teralokasi: toNum(r.nominal_teralokasi),
      sisa_dp: roundMoney(toNum(r.nominal_dp) - toNum(r.nominal_teralokasi)),
      audit_logs: auditLogs,
    };
  }

  private async validateCumulativeDp(
    client: PoolClient,
    poId: number,
    poTotal: number,
    newNominal: number,
    excludeDpId?: number
  ): Promise<void> {
    const cond = excludeDpId ? `AND id <> $2` : '';
    const params: SqlParam[] = excludeDpId ? [poId, excludeDpId] : [poId];
    const sumRes = await client.query<{ used: string }>(
      `SELECT COALESCE(SUM(nominal_dp), 0) AS used
       FROM public.pembelian_dp
       WHERE po_id = $1 AND status <> 'BATAL' ${cond}`,
      params
    );
    const used = toNum(sumRes.rows[0]?.used);
    if (roundMoney(used + newNominal) > roundMoney(poTotal) + 0.01) {
      throw new PembelianValidationError(
        `Total kumulatif DP (${roundMoney(used + newNominal)}) melebihi Total PO (${roundMoney(poTotal)}). Sisa kuota DP: ${roundMoney(poTotal - used)}`
      );
    }
  }

  async createDp(input: DpUpsertInput, caller: CallerInfo): Promise<DpRow> {
    if (!isValidDateStr(input.tanggal_dokumen)) {
      throw new PembelianValidationError('Tanggal dokumen wajib diisi (YYYY-MM-DD)');
    }
    const poId = parsePositiveInt(String(input.po_id), 'PO');
    const kasBankCoaId = parsePositiveInt(String(input.kas_bank_coa_id), 'Akun Kas/Bank');
    const nominalDp = roundMoney(toNum(input.nominal_dp));
    if (nominalDp <= 0) {
      throw new PembelianValidationError('Nominal DP harus lebih dari 0');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const poRes = await client.query<{
        id: number;
        vendor_id: number;
        satelit_id: number;
        total_po: string;
        status: string;
      }>(
        `SELECT id, vendor_id, satelit_id, total_po, status FROM public.pembelian_po WHERE id = $1 FOR UPDATE`,
        [poId]
      );
      if (poRes.rows.length === 0) {
        throw new PembelianValidationError('Purchase Order tidak ditemukan', 404);
      }
      const po = poRes.rows[0];
      enforceRecordSatelitAccess(caller, po.satelit_id);
      if (['DRAFT', 'BATAL'].includes(po.status)) {
        throw new PembelianValidationError(`PO berstatus ${po.status} tidak dapat dibuatkan DP`);
      }

      await this.getValidatedCoa(client, kasBankCoaId, true, 'Akun Kas/Bank');
      const dpCoa = input.dp_coa_id
        ? await this.getValidatedCoa(client, Number(input.dp_coa_id), false, 'Akun Uang Muka Pembelian')
        : await this.resolveDefaultCoaRequired(client, DEFAULT_COA_CODES.dp, 'Uang Muka Pembelian');

      await this.validateCumulativeDp(client, poId, toNum(po.total_po), nominalDp);
      const nomorDp = await this.generateDocNumber(client, 'pembelian_dp', 'nomor_dp', 'DP', input.tanggal_dokumen);

      const res = await client.query<{ id: number }>(
        `INSERT INTO public.pembelian_dp
           (nomor_dp, po_id, vendor_id, satelit_id, tanggal_dokumen, tanggal_bayar,
            kas_bank_coa_id, dp_coa_id, metode_pembayaran, bank_ref_no, nominal_dp,
            bukti_transfer_url, catatan, status, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'DRAFT',$14)
         RETURNING id`,
        [
          nomorDp,
          poId,
          po.vendor_id,
          po.satelit_id,
          input.tanggal_dokumen.slice(0, 10),
          isValidDateStr(input.tanggal_bayar) ? input.tanggal_bayar.slice(0, 10) : input.tanggal_dokumen.slice(0, 10),
          kasBankCoaId,
          dpCoa.id,
          sanitizeText(input.metode_pembayaran) || 'Transfer Bank',
          sanitizeText(input.bank_ref_no),
          nominalDp,
          sanitizeText(input.bukti_transfer_url),
          sanitizeText(input.catatan),
          caller.user_id,
        ]
      );
      const dpId = res.rows[0].id;

      await this.logAudit(client, {
        modul: 'DP',
        refId: dpId,
        nomorDokumen: nomorDp,
        aksi: 'CREATE',
        userId: caller.user_id,
        satelitId: po.satelit_id,
        keterangan: `Membuat draft DP ${nomorDp} sebesar Rp ${nominalDp}`,
      });

      await client.query('COMMIT');
      const created = await this.getDpById(dpId);
      if (!created) throw new PembelianValidationError('Gagal memuat DP', 500);
      return created;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async updateDp(id: number, input: DpUpsertInput, caller: CallerInfo): Promise<DpRow> {
    if (!isValidDateStr(input.tanggal_dokumen)) {
      throw new PembelianValidationError('Tanggal dokumen wajib diisi (YYYY-MM-DD)');
    }
    const kasBankCoaId = parsePositiveInt(String(input.kas_bank_coa_id), 'Akun Kas/Bank');
    const nominalDp = roundMoney(toNum(input.nominal_dp));
    if (nominalDp <= 0) {
      throw new PembelianValidationError('Nominal DP harus lebih dari 0');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_dp: string;
        po_id: number;
        satelit_id: number;
        status: string;
      }>(`SELECT id, nomor_dp, po_id, satelit_id, status FROM public.pembelian_dp WHERE id = $1 FOR UPDATE`, [id]);
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Dokumen DP tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError(`DP berstatus ${existing.status} tidak dapat diubah`);
      }

      const poRes = await client.query<{ total_po: string }>(
        `SELECT total_po FROM public.pembelian_po WHERE id = $1 FOR UPDATE`,
        [existing.po_id]
      );
      await this.getValidatedCoa(client, kasBankCoaId, true, 'Akun Kas/Bank');
      const dpCoa = input.dp_coa_id
        ? await this.getValidatedCoa(client, Number(input.dp_coa_id), false, 'Akun Uang Muka Pembelian')
        : await this.resolveDefaultCoaRequired(client, DEFAULT_COA_CODES.dp, 'Uang Muka Pembelian');

      await this.validateCumulativeDp(client, existing.po_id, toNum(poRes.rows[0]?.total_po), nominalDp, id);

      await client.query(
        `UPDATE public.pembelian_dp
         SET tanggal_dokumen = $1, tanggal_bayar = $2, kas_bank_coa_id = $3, dp_coa_id = $4,
             metode_pembayaran = $5, bank_ref_no = $6, nominal_dp = $7,
             bukti_transfer_url = $8, catatan = $9, updated_at = NOW()
         WHERE id = $10`,
        [
          input.tanggal_dokumen.slice(0, 10),
          isValidDateStr(input.tanggal_bayar) ? input.tanggal_bayar.slice(0, 10) : input.tanggal_dokumen.slice(0, 10),
          kasBankCoaId,
          dpCoa.id,
          sanitizeText(input.metode_pembayaran) || 'Transfer Bank',
          sanitizeText(input.bank_ref_no),
          nominalDp,
          sanitizeText(input.bukti_transfer_url),
          sanitizeText(input.catatan),
          id,
        ]
      );

      await this.logAudit(client, {
        modul: 'DP',
        refId: id,
        nomorDokumen: existing.nomor_dp,
        aksi: 'UPDATE',
        userId: caller.user_id,
        satelitId: existing.satelit_id,
        keterangan: `Memperbarui draft DP ${existing.nomor_dp}`,
      });

      await client.query('COMMIT');
      const updated = await this.getDpById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat DP', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async deleteDp(id: number, caller: CallerInfo): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{ id: number; nomor_dp: string; satelit_id: number; status: string }>(
        `SELECT id, nomor_dp, satelit_id, status FROM public.pembelian_dp WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Dokumen DP tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError('Hanya DP berstatus DRAFT yang dapat dihapus');
      }

      await client.query(`DELETE FROM public.pembelian_dp WHERE id = $1`, [id]);
      await this.logAudit(client, {
        modul: 'DP',
        refId: id,
        nomorDokumen: existing.nomor_dp,
        aksi: 'DELETE',
        userId: caller.user_id,
        satelitId: existing.satelit_id,
        keterangan: `Menghapus draft DP ${existing.nomor_dp}`,
      });
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async actOnDp(
    id: number,
    action: 'submit' | 'confirm' | 'cancel',
    catatan: string | null,
    caller: CallerInfo
  ): Promise<DpRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_dp: string;
        po_id: number;
        vendor_id: number;
        satelit_id: number;
        tanggal_dokumen: string;
        tanggal_bayar: string | null;
        kas_bank_coa_id: number;
        dp_coa_id: number;
        nominal_dp: string;
        status: string;
      }>(`SELECT * FROM public.pembelian_dp WHERE id = $1 FOR UPDATE`, [id]);
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Dokumen DP tidak ditemukan', 404);
      }
      const dp = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, dp.satelit_id);

      if (action === 'submit') {
        if (dp.status !== 'DRAFT') {
          throw new PembelianValidationError(`DP berstatus ${dp.status} tidak dapat diajukan`);
        }
        await client.query(
          `UPDATE public.pembelian_dp SET status = 'MENUNGGU_KONFIRMASI', updated_at = NOW() WHERE id = $1`,
          [id]
        );
      } else if (action === 'cancel') {
        if (!['DRAFT', 'MENUNGGU_KONFIRMASI'].includes(dp.status)) {
          throw new PembelianValidationError(`DP berstatus ${dp.status} tidak dapat dibatalkan`);
        }
        await client.query(
          `UPDATE public.pembelian_dp SET status = 'BATAL', updated_at = NOW() WHERE id = $1`,
          [id]
        );
      } else if (action === 'confirm') {
        if (!['DRAFT', 'MENUNGGU_KONFIRMASI'].includes(dp.status)) {
          throw new PembelianValidationError(`DP berstatus ${dp.status} sudah dikonfirmasi atau dibatalkan`);
        }
        const poRes = await client.query<{ nomor_po: string; total_po: string; total_dp: string }>(
          `SELECT nomor_po, total_po, total_dp FROM public.pembelian_po WHERE id = $1 FOR UPDATE`,
          [dp.po_id]
        );
        const po = poRes.rows[0];
        const nominalDp = roundMoney(toNum(dp.nominal_dp));
        await this.validateCumulativeDp(client, dp.po_id, toNum(po.total_po), nominalDp, dp.id);

        const vendorName = await this.getVendorName(client, dp.vendor_id);
        const dpCoa = await this.getValidatedCoa(client, dp.dp_coa_id, false, 'Akun Uang Muka Pembelian');
        await this.getValidatedCoa(client, dp.kas_bank_coa_id, true, 'Akun Kas/Bank');

        const txDate = dp.tanggal_bayar || dp.tanggal_dokumen;
        const deskripsi = `[DP Pembelian] ${dp.nomor_dp} - ${po.nomor_po} - ${vendorName}`;

        const { jurnalId } = await this.postPembelianJournal(client, {
          tanggal_transaksi: txDate,
          satelit_id: dp.satelit_id,
          vendor_id: dp.vendor_id,
          deskripsi,
          lines: [
            { coa_id: dpCoa.id, posisi: 'Debit', nominal: nominalDp, keterangan_baris: deskripsi },
            { coa_id: dp.kas_bank_coa_id, posisi: 'Kredit', nominal: nominalDp, keterangan_baris: deskripsi },
          ],
          userId: caller.user_id,
        });

        const { kasBankTxId } = await this.insertKasBankTx(client, {
          jenis: 'PEMBAYARAN',
          tanggal_transaksi: txDate,
          akun_kas_coa_id: dp.kas_bank_coa_id,
          satelit_id: dp.satelit_id,
          pihak_terkait: vendorName,
          keterangan: deskripsi,
          rincian_baris: [
            {
              coa_id: dpCoa.id,
              kode_akun: dpCoa.kode_akun,
              nama_akun: dpCoa.nama_akun,
              satelit_id: dp.satelit_id,
              nominal: nominalDp,
              keterangan_baris: deskripsi,
            },
          ],
          total_nominal: nominalDp,
          jurnal_id: jurnalId,
          userId: caller.user_id,
        });

        await client.query(
          `UPDATE public.pembelian_dp
           SET status = 'DIKONFIRMASI', jurnal_id = $1, kas_bank_transaksi_id = $2,
               confirmed_by = $3, confirmed_at = NOW(), updated_at = NOW()
           WHERE id = $4`,
          [jurnalId, kasBankTxId, caller.user_id, id]
        );
        await client.query(
          `UPDATE public.pembelian_po
           SET total_dp = total_dp + $1, updated_at = NOW()
           WHERE id = $2`,
          [nominalDp, dp.po_id]
        );
      } else {
        throw new PembelianValidationError(`Aksi DP "${String(action)}" tidak valid`);
      }

      await this.logAudit(client, {
        modul: 'DP',
        refId: id,
        nomorDokumen: dp.nomor_dp,
        aksi: action.toUpperCase(),
        userId: caller.user_id,
        satelitId: dp.satelit_id,
        keterangan: sanitizeText(catatan) || `Aksi ${action} pada DP ${dp.nomor_dp}`,
      });

      await client.query('COMMIT');
      const updated = await this.getDpById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat DP', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 5. FAKTUR PEMBELIAN (VENDOR BILL / AP INVOICE)
  // ═══════════════════════════════════════════════════════════

  async listFaktur(params: ListFilterParams): Promise<{ data: FakturHeaderRow[]; total: number; summary: Record<string, number> }> {
    const { limit, offset } = normalizePagination(params.limit, params.offset);
    const conditions: string[] = [];
    const values: SqlParam[] = [];
    let idx = 1;

    if (params.satelit_id) {
      conditions.push(`f.satelit_id = $${idx++}`);
      values.push(params.satelit_id);
    }
    if (params.vendor_id) {
      conditions.push(`f.vendor_id = $${idx++}`);
      values.push(params.vendor_id);
    }
    if (params.po_id) {
      conditions.push(`f.po_id = $${idx++}`);
      values.push(params.po_id);
    }
    if (params.status && params.status !== 'ALL') {
      conditions.push(`f.status = $${idx++}`);
      values.push(params.status);
    }
    if (params.start_date) {
      conditions.push(`f.tanggal_faktur >= $${idx++}`);
      values.push(params.start_date);
    }
    if (params.end_date) {
      conditions.push(`f.tanggal_faktur <= $${idx++}`);
      values.push(params.end_date);
    }
    if (params.search?.trim()) {
      conditions.push(
        `(f.nomor_faktur ILIKE $${idx} OR COALESCE(f.no_faktur_vendor, '') ILIKE $${idx} OR v.nama_vendor ILIKE $${idx})`
      );
      values.push(`%${params.search.trim()}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const baseJoins = `
      FROM public.pembelian_faktur f
      JOIN public.master_vendor v ON v.id = f.vendor_id
      LEFT JOIN public.satelit s ON s.id = f.satelit_id
      LEFT JOIN public.pembelian_po po ON po.id = f.po_id
      LEFT JOIN public.pembelian_grn g ON g.id = f.grn_id
      LEFT JOIN public.komisi k ON k.id = f.komisi_id
      LEFT JOIN public.anggaran_tahunan a ON a.id = f.anggaran_id
      LEFT JOIN public.kegiatan keg ON keg.id = f.kegiatan_id
      JOIN public.buku_besar_coa cap ON cap.id = f.ap_coa_id
      LEFT JOIN public.buku_besar_coa cpph ON cpph.id = f.pph_coa_id
      LEFT JOIN public.buku_besar_jurnal bj ON bj.id = f.jurnal_id
      LEFT JOIN public.pengguna uc ON uc.id = f.created_by
      LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
      LEFT JOIN public.pengguna up ON up.id = f.posted_by
      LEFT JOIN public.jemaat jp ON jp.id = up.jemaat_id
    `;

    const [countRes, dataRes, summaryRes] = await Promise.all([
      pool.query<{ total: string }>(`SELECT COUNT(*) AS total ${baseJoins} ${where}`, values),
      pool.query<Record<string, unknown>>(
        `SELECT f.*,
                v.nama_vendor, s.nama_satelit,
                po.nomor_po, g.nomor_grn,
                k.nama_komisi, a.kode_dokumen AS kode_anggaran, keg.nama_kegiatan,
                cap.kode_akun AS ap_coa_kode, cap.nama_akun AS ap_coa_nama,
                cpph.kode_akun AS pph_coa_kode, cpph.nama_akun AS pph_coa_nama,
                bj.nomor_referensi AS jurnal_nomor_referensi,
                COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
                COALESCE(NULLIF(jp.nama_lengkap, ''), NULLIF(up.username, ''), NULLIF(up.email, ''), up.no_hp) AS posted_by_name,
                (SELECT COUNT(*)::int FROM public.pembelian_faktur_detail d WHERE d.faktur_id = f.id) AS jumlah_item
         ${baseJoins}
         ${where}
         ORDER BY f.tanggal_faktur DESC, f.id DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
      pool.query<Record<string, string>>(
        `SELECT
           COUNT(*) AS total_count,
           COALESCE(SUM(f.total_faktur) FILTER (WHERE f.status <> 'BATAL'), 0) AS total_faktur,
           COALESCE(SUM(f.total_terbayar) FILTER (WHERE f.status <> 'BATAL'), 0) AS total_terbayar,
           COALESCE(SUM(f.sisa_hutang) FILTER (WHERE f.status IN ('BELUM_LUNAS', 'DIBAYAR_SEBAGIAN')), 0) AS total_sisa
         ${baseJoins} ${where}`,
        values
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    return {
      data: dataRes.rows.map((r) => ({
        ...(r as unknown as FakturHeaderRow),
        subtotal: toNum(r.subtotal),
        diskon_nominal: toNum(r.diskon_nominal),
        ppn_persen: toNum(r.ppn_persen),
        ppn_nominal: toNum(r.ppn_nominal),
        pph_persen: toNum(r.pph_persen),
        pph_nominal: toNum(r.pph_nominal),
        total_dp_dialokasi: toNum(r.total_dp_dialokasi),
        total_faktur: toNum(r.total_faktur),
        total_net_hutang: toNum(r.total_net_hutang),
        total_terbayar: toNum(r.total_terbayar),
        total_retur_potong: toNum(r.total_retur_potong),
        sisa_hutang: toNum(r.sisa_hutang),
        jumlah_item: toNum(r.jumlah_item),
      })),
      total: toNum(countRes.rows[0]?.total),
      summary: {
        total_count: toNum(s.total_count),
        total_faktur: toNum(s.total_faktur),
        total_terbayar: toNum(s.total_terbayar),
        total_sisa: toNum(s.total_sisa),
      },
    };
  }

  async getFakturById(id: number): Promise<FakturHeaderRow | null> {
    const headerRes = await pool.query<Record<string, unknown>>(
      `SELECT f.*,
              v.nama_vendor, s.nama_satelit,
              po.nomor_po, g.nomor_grn,
              k.nama_komisi, a.kode_dokumen AS kode_anggaran, keg.nama_kegiatan,
              cap.kode_akun AS ap_coa_kode, cap.nama_akun AS ap_coa_nama,
              cpph.kode_akun AS pph_coa_kode, cpph.nama_akun AS pph_coa_nama,
              bj.nomor_referensi AS jurnal_nomor_referensi,
              COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
              COALESCE(NULLIF(jp.nama_lengkap, ''), NULLIF(up.username, ''), NULLIF(up.email, ''), up.no_hp) AS posted_by_name
       FROM public.pembelian_faktur f
       JOIN public.master_vendor v ON v.id = f.vendor_id
       LEFT JOIN public.satelit s ON s.id = f.satelit_id
       LEFT JOIN public.pembelian_po po ON po.id = f.po_id
       LEFT JOIN public.pembelian_grn g ON g.id = f.grn_id
       LEFT JOIN public.komisi k ON k.id = f.komisi_id
       LEFT JOIN public.anggaran_tahunan a ON a.id = f.anggaran_id
       LEFT JOIN public.kegiatan keg ON keg.id = f.kegiatan_id
       JOIN public.buku_besar_coa cap ON cap.id = f.ap_coa_id
       LEFT JOIN public.buku_besar_coa cpph ON cpph.id = f.pph_coa_id
       LEFT JOIN public.buku_besar_jurnal bj ON bj.id = f.jurnal_id
       LEFT JOIN public.pengguna uc ON uc.id = f.created_by
       LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
       LEFT JOIN public.pengguna up ON up.id = f.posted_by
       LEFT JOIN public.jemaat jp ON jp.id = up.jemaat_id
       WHERE f.id = $1`,
      [id]
    );
    if (headerRes.rows.length === 0) return null;

    const [detailRes, dpRes, auditLogs] = await Promise.all([
      pool.query<Record<string, unknown>>(
        `SELECT d.*, c.kode_akun AS coa_kode, c.nama_akun AS coa_nama
         FROM public.pembelian_faktur_detail d
         JOIN public.buku_besar_coa c ON c.id = d.coa_id
         WHERE d.faktur_id = $1
         ORDER BY d.id ASC`,
        [id]
      ),
      pool.query<Record<string, unknown>>(
        `SELECT fd.*, dp.nomor_dp, dp.dp_coa_id,
                dp.nominal_dp::numeric AS nominal_dp,
                dp.nominal_teralokasi::numeric AS nominal_teralokasi
         FROM public.pembelian_faktur_dp fd
         JOIN public.pembelian_dp dp ON dp.id = fd.dp_id
         WHERE fd.faktur_id = $1
         ORDER BY fd.id ASC`,
        [id]
      ),
      this.getAuditLogs('FAKTUR', id),
    ]);

    const h = headerRes.rows[0];
    return {
      ...(h as unknown as FakturHeaderRow),
      subtotal: toNum(h.subtotal),
      diskon_nominal: toNum(h.diskon_nominal),
      ppn_persen: toNum(h.ppn_persen),
      ppn_nominal: toNum(h.ppn_nominal),
      pph_persen: toNum(h.pph_persen),
      pph_nominal: toNum(h.pph_nominal),
      total_dp_dialokasi: toNum(h.total_dp_dialokasi),
      total_faktur: toNum(h.total_faktur),
      total_net_hutang: toNum(h.total_net_hutang),
      total_terbayar: toNum(h.total_terbayar),
      total_retur_potong: toNum(h.total_retur_potong),
      sisa_hutang: toNum(h.sisa_hutang),
      details: detailRes.rows.map((d) => ({
        ...(d as unknown as FakturDetailRow),
        qty: toNum(d.qty),
        harga_satuan: toNum(d.harga_satuan),
        diskon_persen: toNum(d.diskon_persen),
        subtotal: toNum(d.subtotal),
        is_fixed_asset: Boolean(d.is_fixed_asset),
      })),
      dp_allocations: dpRes.rows.map((d) => ({
        ...(d as unknown as FakturDpRow),
        nominal_dp: toNum(d.nominal_dp),
        nominal_teralokasi: toNum(d.nominal_teralokasi),
        nominal_dialokasi: toNum(d.nominal_dialokasi),
      })),
      audit_logs: auditLogs,
    };
  }

  private async normalizeFakturPayload(client: PoolClient, input: FakturUpsertInput, excludeFakturId?: number) {
    if (!isValidDateStr(input.tanggal_faktur)) {
      throw new PembelianValidationError('Tanggal faktur wajib diisi (YYYY-MM-DD)');
    }
    const vendorId = parsePositiveInt(String(input.vendor_id), 'Vendor');
    const satelitId = parsePositiveInt(String(input.satelit_id), 'Satelit');
    const anggaranId = sanitizeOptionalUuid(input.anggaran_id, 'Anggaran ID');
    const noFakturVendor = sanitizeText(input.no_faktur_vendor);

    if (noFakturVendor) {
      const dupParams: SqlParam[] = excludeFakturId
        ? [vendorId, noFakturVendor, excludeFakturId]
        : [vendorId, noFakturVendor];
      const dupRes = await client.query<{ id: number }>(
        `SELECT id FROM public.pembelian_faktur
         WHERE vendor_id = $1 AND no_faktur_vendor = $2 AND status <> 'BATAL'
           ${excludeFakturId ? 'AND id <> $3' : ''}
         LIMIT 1`,
        dupParams
      );
      if (dupRes.rows.length > 0) {
        throw new PembelianValidationError(
          `No. Faktur Vendor "${noFakturVendor}" sudah pernah dicatat untuk vendor ini`,
          409
        );
      }
    }

    if (!Array.isArray(input.details) || input.details.length === 0) {
      throw new PembelianValidationError('Minimal harus ada 1 baris item pada Faktur Pembelian');
    }

    let subtotal = 0;
    const lines = [];
    for (let i = 0; i < input.details.length; i++) {
      const d = input.details[i];
      const namaBarang = sanitizeText(d.nama_barang);
      if (!namaBarang) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Nama barang/jasa wajib diisi`);
      }
      const coaId = parsePositiveInt(String(d.coa_id), `COA baris ke-${i + 1}`);
      await this.getValidatedCoa(client, coaId, false, `COA baris ke-${i + 1}`);
      const qty = toNum(d.qty);
      if (qty <= 0) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Qty harus lebih dari 0`);
      }
      const hargaSatuan = toNum(d.harga_satuan);
      if (hargaSatuan < 0) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Harga satuan tidak boleh negatif`);
      }
      const diskonPersen = Math.min(Math.max(toNum(d.diskon_persen), 0), 100);
      const lineSubtotal = roundMoney(qty * hargaSatuan * (1 - diskonPersen / 100));
      subtotal = roundMoney(subtotal + lineSubtotal);
      lines.push({
        po_detail_id: sanitizeOptionalInt(d.po_detail_id),
        grn_detail_id: sanitizeOptionalInt(d.grn_detail_id),
        barang_id: sanitizeOptionalInt(d.barang_id),
        coa_id: coaId,
        nama_barang: namaBarang,
        qty,
        satuan: sanitizeText(d.satuan) || 'Pcs',
        harga_satuan: hargaSatuan,
        diskon_persen: diskonPersen,
        subtotal: lineSubtotal,
        is_fixed_asset: Boolean(d.is_fixed_asset),
        catatan: sanitizeText(d.catatan),
      });
    }

    const diskonNominal = Math.max(0, roundMoney(toNum(input.diskon_nominal)));
    const ppnPersen = Math.min(Math.max(toNum(input.ppn_persen), 0), 100);
    const dpp = Math.max(0, roundMoney(subtotal - diskonNominal));
    const ppnNominal = roundMoney((dpp * ppnPersen) / 100);
    const totalFaktur = roundMoney(dpp + ppnNominal);

    const pphJenisRaw = (input.pph_jenis || 'NONE') as PphJenis;
    const pphJenis: PphJenis = ['NONE', 'PPH_21', 'PPH_23', 'PPH_4_2', 'PPH_FINAL'].includes(pphJenisRaw)
      ? pphJenisRaw
      : 'NONE';
    const pphPersen = pphJenis === 'NONE' ? 0 : Math.min(Math.max(toNum(input.pph_persen), 0), 100);
    const pphNominal = pphJenis === 'NONE' ? 0 : roundMoney((dpp * pphPersen) / 100);
    const pphCoa = pphJenis !== 'NONE' && pphNominal > 0
      ? await this.resolvePphCoa(client, pphJenis, sanitizeOptionalInt(input.pph_coa_id))
      : null;

    const apCoa = await this.resolveApCoa(client, vendorId, sanitizeOptionalInt(input.ap_coa_id));

    const dpAllocations: Array<{ dp_id: number; nominal_dialokasi: number }> = [];
    let totalDpDialokasi = 0;
    for (const alloc of input.dp_allocations || []) {
      const nom = roundMoney(toNum(alloc.nominal_dialokasi));
      if (nom <= 0) continue;
      const dpId = parsePositiveInt(String(alloc.dp_id), 'DP');
      const dpRes = await client.query<{
        id: number;
        vendor_id: number;
        satelit_id: number;
        nominal_dp: string;
        nominal_teralokasi: string;
        status: string;
      }>(
        `SELECT id, vendor_id, satelit_id, nominal_dp, nominal_teralokasi, status
         FROM public.pembelian_dp WHERE id = $1`,
        [dpId]
      );
      if (dpRes.rows.length === 0) {
        throw new PembelianValidationError(`DP ID ${dpId} tidak ditemukan`);
      }
      const dp = dpRes.rows[0];
      if (dp.vendor_id !== vendorId || dp.satelit_id !== satelitId) {
        throw new PembelianValidationError(`DP ID ${dpId} tidak sesuai dengan vendor/satelit faktur`);
      }
      if (!['DIKONFIRMASI', 'SEBAGIAN_DIPERHITUNGKAN'].includes(dp.status)) {
        throw new PembelianValidationError(`DP ID ${dpId} belum dikonfirmasi atau sudah habis teralokasi`);
      }
      const sisaDp = roundMoney(toNum(dp.nominal_dp) - toNum(dp.nominal_teralokasi));
      if (nom > sisaDp + 0.01) {
        throw new PembelianValidationError(`Alokasi DP ID ${dpId} (${nom}) melebihi sisa DP (${sisaDp})`);
      }
      dpAllocations.push({ dp_id: dpId, nominal_dialokasi: nom });
      totalDpDialokasi = roundMoney(totalDpDialokasi + nom);
    }

    const totalNetHutang = roundMoney(totalFaktur - pphNominal - totalDpDialokasi);
    if (totalNetHutang < -0.01) {
      throw new PembelianValidationError(
        `Total PPh (${pphNominal}) + Alokasi DP (${totalDpDialokasi}) melebihi Total Faktur (${totalFaktur})`
      );
    }

    return {
      vendorId,
      satelitId,
      anggaranId,
      noFakturVendor,
      apCoaId: apCoa.id,
      pphJenis,
      pphPersen,
      pphNominal,
      pphCoaId: pphCoa?.id ?? null,
      subtotal,
      diskonNominal,
      ppnPersen,
      ppnNominal,
      totalFaktur,
      totalDpDialokasi,
      totalNetHutang: Math.max(0, totalNetHutang),
      lines,
      dpAllocations,
    };
  }

  async createFaktur(input: FakturUpsertInput, caller: CallerInfo): Promise<FakturHeaderRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const n = await this.normalizeFakturPayload(client, input);
      enforceRecordSatelitAccess(caller, n.satelitId);
      await this.getSatelitCode(client, n.satelitId);
      await this.getVendorName(client, n.vendorId);

      const nomorFaktur = await this.generateDocNumber(
        client,
        'pembelian_faktur',
        'nomor_faktur',
        'PI',
        input.tanggal_faktur
      );

      const headerRes = await client.query<{ id: number }>(
        `INSERT INTO public.pembelian_faktur
           (nomor_faktur, no_faktur_vendor, po_id, grn_id, vendor_id, satelit_id, komisi_id,
            anggaran_id, kegiatan_id, ap_coa_id, tanggal_faktur, posting_date, syarat_pembayaran,
            jatuh_tempo, nsfp, subtotal, diskon_nominal, ppn_persen, ppn_nominal,
            pph_jenis, pph_persen, pph_nominal, pph_coa_id, total_dp_dialokasi,
            total_faktur, total_net_hutang, sisa_hutang, lampiran_url, catatan, status, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$26,$27,$28,'DRAFT',$29)
         RETURNING id`,
        [
          nomorFaktur,
          n.noFakturVendor,
          sanitizeOptionalInt(input.po_id),
          sanitizeOptionalInt(input.grn_id),
          n.vendorId,
          n.satelitId,
          sanitizeOptionalInt(input.komisi_id),
          n.anggaranId,
          sanitizeOptionalInt(input.kegiatan_id),
          n.apCoaId,
          input.tanggal_faktur.slice(0, 10),
          isValidDateStr(input.posting_date) ? input.posting_date.slice(0, 10) : input.tanggal_faktur.slice(0, 10),
          sanitizeText(input.syarat_pembayaran),
          isValidDateStr(input.jatuh_tempo) ? input.jatuh_tempo.slice(0, 10) : null,
          sanitizeText(input.nsfp),
          n.subtotal,
          n.diskonNominal,
          n.ppnPersen,
          n.ppnNominal,
          n.pphJenis,
          n.pphPersen,
          n.pphNominal,
          n.pphCoaId,
          n.totalDpDialokasi,
          n.totalFaktur,
          n.totalNetHutang,
          sanitizeText(input.lampiran_url),
          sanitizeText(input.catatan),
          caller.user_id,
        ]
      );
      const fakturId = headerRes.rows[0].id;

      for (const line of n.lines) {
        await client.query(
          `INSERT INTO public.pembelian_faktur_detail
             (faktur_id, po_detail_id, grn_detail_id, barang_id, coa_id, nama_barang, qty,
              satuan, harga_satuan, diskon_persen, subtotal, is_fixed_asset, catatan)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            fakturId,
            line.po_detail_id,
            line.grn_detail_id,
            line.barang_id,
            line.coa_id,
            line.nama_barang,
            line.qty,
            line.satuan,
            line.harga_satuan,
            line.diskon_persen,
            line.subtotal,
            line.is_fixed_asset,
            line.catatan,
          ]
        );
      }

      for (const alloc of n.dpAllocations) {
        await client.query(
          `INSERT INTO public.pembelian_faktur_dp (faktur_id, dp_id, nominal_dialokasi)
           VALUES ($1, $2, $3)`,
          [fakturId, alloc.dp_id, alloc.nominal_dialokasi]
        );
      }

      await this.logAudit(client, {
        modul: 'FAKTUR',
        refId: fakturId,
        nomorDokumen: nomorFaktur,
        aksi: 'CREATE',
        userId: caller.user_id,
        satelitId: n.satelitId,
        keterangan: `Membuat draft Faktur ${nomorFaktur} (gross Rp ${n.totalFaktur}, net hutang Rp ${n.totalNetHutang})`,
      });

      await client.query('COMMIT');
      const created = await this.getFakturById(fakturId);
      if (!created) throw new PembelianValidationError('Gagal memuat faktur', 500);
      return created;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async updateFaktur(id: number, input: FakturUpsertInput, caller: CallerInfo): Promise<FakturHeaderRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_faktur: string;
        satelit_id: number;
        status: string;
      }>(`SELECT id, nomor_faktur, satelit_id, status FROM public.pembelian_faktur WHERE id = $1 FOR UPDATE`, [id]);
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Faktur pembelian tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError(`Faktur berstatus ${existing.status} tidak dapat diubah`);
      }

      const n = await this.normalizeFakturPayload(client, input, id);
      enforceRecordSatelitAccess(caller, n.satelitId);

      await client.query(
        `UPDATE public.pembelian_faktur
         SET no_faktur_vendor = $1, po_id = $2, grn_id = $3, vendor_id = $4, satelit_id = $5,
             komisi_id = $6, anggaran_id = $7, kegiatan_id = $8, ap_coa_id = $9,
             tanggal_faktur = $10, posting_date = $11, syarat_pembayaran = $12, jatuh_tempo = $13,
             nsfp = $14, subtotal = $15, diskon_nominal = $16, ppn_persen = $17, ppn_nominal = $18,
             pph_jenis = $19, pph_persen = $20, pph_nominal = $21, pph_coa_id = $22,
             total_dp_dialokasi = $23, total_faktur = $24, total_net_hutang = $25,
             sisa_hutang = $25, lampiran_url = $26, catatan = $27, updated_at = NOW()
         WHERE id = $28`,
        [
          n.noFakturVendor,
          sanitizeOptionalInt(input.po_id),
          sanitizeOptionalInt(input.grn_id),
          n.vendorId,
          n.satelitId,
          sanitizeOptionalInt(input.komisi_id),
          n.anggaranId,
          sanitizeOptionalInt(input.kegiatan_id),
          n.apCoaId,
          input.tanggal_faktur.slice(0, 10),
          isValidDateStr(input.posting_date) ? input.posting_date.slice(0, 10) : input.tanggal_faktur.slice(0, 10),
          sanitizeText(input.syarat_pembayaran),
          isValidDateStr(input.jatuh_tempo) ? input.jatuh_tempo.slice(0, 10) : null,
          sanitizeText(input.nsfp),
          n.subtotal,
          n.diskonNominal,
          n.ppnPersen,
          n.ppnNominal,
          n.pphJenis,
          n.pphPersen,
          n.pphNominal,
          n.pphCoaId,
          n.totalDpDialokasi,
          n.totalFaktur,
          n.totalNetHutang,
          sanitizeText(input.lampiran_url),
          sanitizeText(input.catatan),
          id,
        ]
      );

      await client.query(`DELETE FROM public.pembelian_faktur_detail WHERE faktur_id = $1`, [id]);
      for (const line of n.lines) {
        await client.query(
          `INSERT INTO public.pembelian_faktur_detail
             (faktur_id, po_detail_id, grn_detail_id, barang_id, coa_id, nama_barang, qty,
              satuan, harga_satuan, diskon_persen, subtotal, is_fixed_asset, catatan)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            id,
            line.po_detail_id,
            line.grn_detail_id,
            line.barang_id,
            line.coa_id,
            line.nama_barang,
            line.qty,
            line.satuan,
            line.harga_satuan,
            line.diskon_persen,
            line.subtotal,
            line.is_fixed_asset,
            line.catatan,
          ]
        );
      }

      await client.query(`DELETE FROM public.pembelian_faktur_dp WHERE faktur_id = $1`, [id]);
      for (const alloc of n.dpAllocations) {
        await client.query(
          `INSERT INTO public.pembelian_faktur_dp (faktur_id, dp_id, nominal_dialokasi)
           VALUES ($1, $2, $3)`,
          [id, alloc.dp_id, alloc.nominal_dialokasi]
        );
      }

      await this.logAudit(client, {
        modul: 'FAKTUR',
        refId: id,
        nomorDokumen: existing.nomor_faktur,
        aksi: 'UPDATE',
        userId: caller.user_id,
        satelitId: n.satelitId,
        keterangan: `Memperbarui draft Faktur ${existing.nomor_faktur}`,
      });

      await client.query('COMMIT');
      const updated = await this.getFakturById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat faktur', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async deleteFaktur(id: number, caller: CallerInfo): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{ id: number; nomor_faktur: string; satelit_id: number; status: string }>(
        `SELECT id, nomor_faktur, satelit_id, status FROM public.pembelian_faktur WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Faktur pembelian tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError('Hanya Faktur berstatus DRAFT yang dapat dihapus');
      }

      await client.query(`DELETE FROM public.pembelian_faktur WHERE id = $1`, [id]);
      await this.logAudit(client, {
        modul: 'FAKTUR',
        refId: id,
        nomorDokumen: existing.nomor_faktur,
        aksi: 'DELETE',
        userId: caller.user_id,
        satelitId: existing.satelit_id,
        keterangan: `Menghapus draft Faktur ${existing.nomor_faktur}`,
      });
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async actOnFaktur(
    id: number,
    action: 'post' | 'cancel',
    catatan: string | null,
    caller: CallerInfo
  ): Promise<FakturHeaderRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_faktur: string;
        no_faktur_vendor: string | null;
        vendor_id: number;
        satelit_id: number;
        komisi_id: number | null;
        kegiatan_id: number | null;
        ap_coa_id: number;
        tanggal_faktur: string;
        posting_date: string;
        subtotal: string;
        diskon_nominal: string;
        ppn_nominal: string;
        pph_jenis: PphJenis | null;
        pph_nominal: string;
        pph_coa_id: number | null;
        total_dp_dialokasi: string;
        total_faktur: string;
        total_net_hutang: string;
        status: string;
      }>(`SELECT * FROM public.pembelian_faktur WHERE id = $1 FOR UPDATE`, [id]);
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Faktur pembelian tidak ditemukan', 404);
      }
      const f = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, f.satelit_id);

      if (action === 'cancel') {
        if (f.status !== 'DRAFT') {
          throw new PembelianValidationError(`Faktur berstatus ${f.status} tidak dapat dibatalkan`);
        }
        await client.query(
          `UPDATE public.pembelian_faktur SET status = 'BATAL', updated_at = NOW() WHERE id = $1`,
          [id]
        );
        await this.logAudit(client, {
          modul: 'FAKTUR',
          refId: id,
          nomorDokumen: f.nomor_faktur,
          aksi: 'CANCEL',
          userId: caller.user_id,
          satelitId: f.satelit_id,
          keterangan: sanitizeText(catatan) || `Membatalkan Faktur ${f.nomor_faktur}`,
        });
        await client.query('COMMIT');
        const cancelled = await this.getFakturById(id);
        if (!cancelled) throw new PembelianValidationError('Gagal memuat faktur', 500);
        return cancelled;
      }

      if (action !== 'post') {
        throw new PembelianValidationError(`Aksi Faktur "${String(action)}" tidak valid`);
      }
      if (f.status !== 'DRAFT') {
        throw new PembelianValidationError(`Faktur berstatus ${f.status} sudah diposting`);
      }

      const detailRes = await client.query<{
        id: number;
        po_detail_id: number | null;
        coa_id: number;
        nama_barang: string;
        qty: string;
        subtotal: string;
      }>(
        `SELECT id, po_detail_id, coa_id, nama_barang, qty, subtotal
         FROM public.pembelian_faktur_detail WHERE faktur_id = $1 ORDER BY id ASC`,
        [id]
      );
      if (detailRes.rows.length === 0) {
        throw new PembelianValidationError('Faktur tidak memiliki item');
      }

      const dpAllocRes = await client.query<{ dp_id: number; nominal_dialokasi: string }>(
        `SELECT dp_id, nominal_dialokasi FROM public.pembelian_faktur_dp WHERE faktur_id = $1 ORDER BY id ASC`,
        [id]
      );

      // Lock & validate DP allocations, then update DP balances
      const dpJournalLines: JournalLineSpec[] = [];
      let totalDp = 0;
      for (const alloc of dpAllocRes.rows) {
        const nom = roundMoney(toNum(alloc.nominal_dialokasi));
        if (nom <= 0) continue;
        const dpRes = await client.query<{
          id: number;
          nomor_dp: string;
          dp_coa_id: number;
          vendor_id: number;
          satelit_id: number;
          nominal_dp: string;
          nominal_teralokasi: string;
          status: string;
        }>(`SELECT * FROM public.pembelian_dp WHERE id = $1 FOR UPDATE`, [alloc.dp_id]);
        if (dpRes.rows.length === 0) {
          throw new PembelianValidationError(`DP ID ${alloc.dp_id} tidak ditemukan`);
        }
        const dp = dpRes.rows[0];
        if (!['DIKONFIRMASI', 'SEBAGIAN_DIPERHITUNGKAN'].includes(dp.status)) {
          throw new PembelianValidationError(`DP ${dp.nomor_dp} tidak dalam status dapat dialokasikan`);
        }
        const sisa = roundMoney(toNum(dp.nominal_dp) - toNum(dp.nominal_teralokasi));
        if (nom > sisa + 0.01) {
          throw new PembelianValidationError(`Alokasi DP ${dp.nomor_dp} (${nom}) melebihi sisa (${sisa})`);
        }
        const nextAllocated = roundMoney(toNum(dp.nominal_teralokasi) + nom);
        const nextDpStatus = nextAllocated >= roundMoney(toNum(dp.nominal_dp)) - 0.01
          ? 'DIPERHITUNGKAN'
          : 'SEBAGIAN_DIPERHITUNGKAN';

        await client.query(
          `UPDATE public.pembelian_dp SET nominal_teralokasi = $1, status = $2, updated_at = NOW() WHERE id = $3`,
          [nextAllocated, nextDpStatus, dp.id]
        );
        dpJournalLines.push({
          coa_id: dp.dp_coa_id,
          posisi: 'Kredit',
          nominal: nom,
          keterangan_baris: `Alokasi ${dp.nomor_dp} ke ${f.nomor_faktur}`,
        });
        totalDp = roundMoney(totalDp + nom);
      }

      // Build Debit lines summing EXACTLY to total_faktur (non-PKP church PSAK: PPN capitalized!)
      const totalFaktur = roundMoney(toNum(f.total_faktur));
      const subtotalSum = roundMoney(detailRes.rows.reduce((acc, r) => acc + toNum(r.subtotal), 0));
      const debitLines: JournalLineSpec[] = [];
      let allocatedDebit = 0;

      for (let i = 0; i < detailRes.rows.length; i++) {
        const d = detailRes.rows[i];
        const isLast = i === detailRes.rows.length - 1;
        const share = isLast
          ? roundMoney(totalFaktur - allocatedDebit)
          : subtotalSum > 0
            ? roundMoney((toNum(d.subtotal) / subtotalSum) * totalFaktur)
            : 0;
        if (share > 0) {
          debitLines.push({
            coa_id: d.coa_id,
            posisi: 'Debit',
            nominal: share,
            keterangan_baris: `${f.nomor_faktur} - ${d.nama_barang}`,
            komisi_id: f.komisi_id,
            kegiatan_id: f.kegiatan_id,
          });
          allocatedDebit = roundMoney(allocatedDebit + share);
        }

        if (d.po_detail_id) {
          await client.query(
            `UPDATE public.pembelian_po_detail SET qty_ditagih = qty_ditagih + $1 WHERE id = $2`,
            [toNum(d.qty), d.po_detail_id]
          );
        }
      }

      const pphNominal = roundMoney(toNum(f.pph_nominal));
      const netHutang = roundMoney(totalFaktur - pphNominal - totalDp);
      if (netHutang < -0.01) {
        throw new PembelianValidationError('Total PPh + Alokasi DP melebihi Total Faktur');
      }
      const safeNetHutang = Math.max(0, netHutang);

      const vendorName = await this.getVendorName(client, f.vendor_id);
      const deskripsi = `[Faktur Pembelian] ${f.nomor_faktur}${f.no_faktur_vendor ? ` (${f.no_faktur_vendor})` : ''} - ${vendorName}`;

      const creditLines: JournalLineSpec[] = [...dpJournalLines];
      if (pphNominal > 0) {
        const pphCoa = f.pph_coa_id
          ? await this.getValidatedCoa(client, f.pph_coa_id, false, 'Akun Hutang PPh')
          : await this.resolvePphCoa(client, f.pph_jenis || 'PPH_23');
        creditLines.push({
          coa_id: pphCoa.id,
          posisi: 'Kredit',
          nominal: pphNominal,
          keterangan_baris: `Potongan ${f.pph_jenis || 'PPh'} - ${f.nomor_faktur}`,
        });
      }
      if (safeNetHutang > 0) {
        creditLines.push({
          coa_id: f.ap_coa_id,
          posisi: 'Kredit',
          nominal: safeNetHutang,
          keterangan_baris: `Hutang Usaha ${f.nomor_faktur} - ${vendorName}`,
        });
      }

      const { jurnalId } = await this.postPembelianJournal(client, {
        tanggal_transaksi: f.posting_date || f.tanggal_faktur,
        satelit_id: f.satelit_id,
        vendor_id: f.vendor_id,
        deskripsi,
        lines: [...debitLines, ...creditLines],
        userId: caller.user_id,
      });

      const nextStatus = safeNetHutang <= 0 ? 'LUNAS' : 'BELUM_LUNAS';
      await client.query(
        `UPDATE public.pembelian_faktur
         SET total_dp_dialokasi = $1, total_net_hutang = $2, sisa_hutang = $2,
             status = $3, jurnal_id = $4, posted_by = $5, posted_at = NOW(), updated_at = NOW()
         WHERE id = $6`,
        [totalDp, safeNetHutang, nextStatus, jurnalId, caller.user_id, id]
      );

      await this.logAudit(client, {
        modul: 'FAKTUR',
        refId: id,
        nomorDokumen: f.nomor_faktur,
        aksi: 'POST',
        userId: caller.user_id,
        satelitId: f.satelit_id,
        keterangan: `Posting Faktur ${f.nomor_faktur} -> ${nextStatus} (sisa hutang Rp ${safeNetHutang})`,
      });

      await client.query('COMMIT');
      const posted = await this.getFakturById(id);
      if (!posted) throw new PembelianValidationError('Gagal memuat faktur', 500);
      return posted;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 6. PEMBAYARAN PEMBELIAN (VENDOR PAYMENT)
  // ═══════════════════════════════════════════════════════════

  async listPembayaran(params: ListFilterParams): Promise<{
    data: PembayaranHeaderRow[];
    total: number;
    summary: Record<string, number>;
  }> {
    const { limit, offset } = normalizePagination(params.limit, params.offset);
    const conditions: string[] = [];
    const values: SqlParam[] = [];
    let idx = 1;

    if (params.satelit_id) {
      conditions.push(`p.satelit_id = $${idx++}`);
      values.push(params.satelit_id);
    }
    if (params.vendor_id) {
      conditions.push(`p.vendor_id = $${idx++}`);
      values.push(params.vendor_id);
    }
    if (params.status && params.status !== 'ALL') {
      conditions.push(`p.status = $${idx++}`);
      values.push(params.status);
    }
    if (params.start_date) {
      conditions.push(`p.tanggal_bayar >= $${idx++}`);
      values.push(params.start_date);
    }
    if (params.end_date) {
      conditions.push(`p.tanggal_bayar <= $${idx++}`);
      values.push(params.end_date);
    }
    if (params.search?.trim()) {
      conditions.push(
        `(p.nomor_pembayaran ILIKE $${idx} OR v.nama_vendor ILIKE $${idx} OR COALESCE(p.bank_ref_no, '') ILIKE $${idx})`
      );
      values.push(`%${params.search.trim()}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const baseJoins = `
      FROM public.pembelian_pembayaran p
      JOIN public.master_vendor v ON v.id = p.vendor_id
      LEFT JOIN public.satelit s ON s.id = p.satelit_id
      JOIN public.buku_besar_coa ck ON ck.id = p.kas_bank_coa_id
      LEFT JOIN public.buku_besar_coa ca ON ca.id = p.admin_bank_coa_id
      LEFT JOIN public.buku_besar_jurnal bj ON bj.id = p.jurnal_id
      LEFT JOIN public.pengguna uc ON uc.id = p.created_by
      LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
      LEFT JOIN public.pengguna uv ON uv.id = p.verified_by
      LEFT JOIN public.jemaat jv ON jv.id = uv.jemaat_id
    `;

    const [countRes, dataRes, summaryRes] = await Promise.all([
      pool.query<{ total: string }>(`SELECT COUNT(*) AS total ${baseJoins} ${where}`, values),
      pool.query<Record<string, unknown>>(
        `SELECT p.*,
                v.nama_vendor, s.nama_satelit,
                ck.kode_akun AS kas_bank_kode, ck.nama_akun AS kas_bank_nama,
                ca.kode_akun AS admin_bank_kode, ca.nama_akun AS admin_bank_nama,
                bj.nomor_referensi AS jurnal_nomor_referensi,
                COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
                COALESCE(NULLIF(jv.nama_lengkap, ''), NULLIF(uv.username, ''), NULLIF(uv.email, ''), uv.no_hp) AS verified_by_name,
                (SELECT COUNT(*)::int FROM public.pembelian_pembayaran_detail d WHERE d.pembayaran_id = p.id) AS jumlah_faktur
         ${baseJoins}
         ${where}
         ORDER BY p.tanggal_bayar DESC, p.id DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
      pool.query<Record<string, string>>(
        `SELECT
           COUNT(*) AS total_count,
           COUNT(*) FILTER (WHERE p.status = 'MENUNGGU_VERIFIKASI') AS waiting_count,
           COUNT(*) FILTER (WHERE p.status = 'SUKSES') AS success_count,
           COALESCE(SUM(p.total_dibayar) FILTER (WHERE p.status = 'SUKSES'), 0) AS total_dibayar
         ${baseJoins} ${where}`,
        values
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    return {
      data: dataRes.rows.map((r) => ({
        ...(r as unknown as PembayaranHeaderRow),
        total_alokasi: toNum(r.total_alokasi),
        biaya_admin_bank: toNum(r.biaya_admin_bank),
        total_dibayar: toNum(r.total_dibayar),
        jumlah_faktur: toNum(r.jumlah_faktur),
      })),
      total: toNum(countRes.rows[0]?.total),
      summary: {
        total_count: toNum(s.total_count),
        waiting_count: toNum(s.waiting_count),
        success_count: toNum(s.success_count),
        total_dibayar: toNum(s.total_dibayar),
      },
    };
  }

  async getPembayaranById(id: number): Promise<PembayaranHeaderRow | null> {
    const headerRes = await pool.query<Record<string, unknown>>(
      `SELECT p.*,
              v.nama_vendor, s.nama_satelit,
              ck.kode_akun AS kas_bank_kode, ck.nama_akun AS kas_bank_nama,
              ca.kode_akun AS admin_bank_kode, ca.nama_akun AS admin_bank_nama,
              bj.nomor_referensi AS jurnal_nomor_referensi,
              COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
              COALESCE(NULLIF(jv.nama_lengkap, ''), NULLIF(uv.username, ''), NULLIF(uv.email, ''), uv.no_hp) AS verified_by_name
       FROM public.pembelian_pembayaran p
       JOIN public.master_vendor v ON v.id = p.vendor_id
       LEFT JOIN public.satelit s ON s.id = p.satelit_id
       JOIN public.buku_besar_coa ck ON ck.id = p.kas_bank_coa_id
       LEFT JOIN public.buku_besar_coa ca ON ca.id = p.admin_bank_coa_id
       LEFT JOIN public.buku_besar_jurnal bj ON bj.id = p.jurnal_id
       LEFT JOIN public.pengguna uc ON uc.id = p.created_by
       LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
       LEFT JOIN public.pengguna uv ON uv.id = p.verified_by
       LEFT JOIN public.jemaat jv ON jv.id = uv.jemaat_id
       WHERE p.id = $1`,
      [id]
    );
    if (headerRes.rows.length === 0) return null;

    const [detailRes, auditLogs] = await Promise.all([
      pool.query<Record<string, unknown>>(
        `SELECT d.*,
                f.nomor_faktur, f.no_faktur_vendor, f.tanggal_faktur, f.jatuh_tempo,
                f.total_faktur::numeric AS total_faktur, f.sisa_hutang::numeric AS sisa_hutang
         FROM public.pembelian_pembayaran_detail d
         JOIN public.pembelian_faktur f ON f.id = d.faktur_id
         WHERE d.pembayaran_id = $1
         ORDER BY d.id ASC`,
        [id]
      ),
      this.getAuditLogs('PEMBAYARAN', id),
    ]);

    const h = headerRes.rows[0];
    return {
      ...(h as unknown as PembayaranHeaderRow),
      total_alokasi: toNum(h.total_alokasi),
      biaya_admin_bank: toNum(h.biaya_admin_bank),
      total_dibayar: toNum(h.total_dibayar),
      details: detailRes.rows.map((d) => ({
        ...(d as unknown as PembayaranDetailRow),
        total_faktur: toNum(d.total_faktur),
        sisa_hutang: toNum(d.sisa_hutang),
        nominal_alokasi: toNum(d.nominal_alokasi),
      })),
      audit_logs: auditLogs,
    };
  }

  private async normalizePembayaranPayload(client: PoolClient, input: PembayaranUpsertInput) {
    if (!isValidDateStr(input.tanggal_bayar)) {
      throw new PembelianValidationError('Tanggal bayar wajib diisi (YYYY-MM-DD)');
    }
    const vendorId = parsePositiveInt(String(input.vendor_id), 'Vendor');
    const satelitId = parsePositiveInt(String(input.satelit_id), 'Satelit');
    const kasBankCoaId = parsePositiveInt(String(input.kas_bank_coa_id), 'Akun Kas/Bank');
    await this.getValidatedCoa(client, kasBankCoaId, true, 'Akun Kas/Bank');

    const biayaAdminBank = Math.max(0, roundMoney(toNum(input.biaya_admin_bank)));
    const adminBankCoaId = biayaAdminBank > 0
      ? (input.admin_bank_coa_id
          ? (await this.getValidatedCoa(client, Number(input.admin_bank_coa_id), false, 'Akun Biaya Admin Bank')).id
          : (await this.resolveDefaultCoaRequired(client, DEFAULT_COA_CODES.admin_bank, 'Beban Admin Bank')).id)
      : null;

    if (!Array.isArray(input.details) || input.details.length === 0) {
      throw new PembelianValidationError('Minimal pilih 1 faktur yang akan dibayar');
    }

    const seenFaktur = new Set<number>();
    const lines: Array<{ faktur_id: number; nominal_alokasi: number }> = [];
    let totalAlokasi = 0;

    for (let i = 0; i < input.details.length; i++) {
      const d = input.details[i];
      const fakturId = parsePositiveInt(String(d.faktur_id), `Faktur baris ke-${i + 1}`);
      if (seenFaktur.has(fakturId)) {
        throw new PembelianValidationError(`Faktur ID ${fakturId} duplikat dalam satu pembayaran`);
      }
      seenFaktur.add(fakturId);
      const nom = roundMoney(toNum(d.nominal_alokasi));
      if (nom <= 0) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Nominal alokasi harus lebih dari 0`);
      }

      const fRes = await client.query<{
        nomor_faktur: string;
        vendor_id: number;
        satelit_id: number;
        status: string;
        sisa_hutang: string;
      }>(
        `SELECT nomor_faktur, vendor_id, satelit_id, status, sisa_hutang
         FROM public.pembelian_faktur WHERE id = $1`,
        [fakturId]
      );
      if (fRes.rows.length === 0) {
        throw new PembelianValidationError(`Faktur ID ${fakturId} tidak ditemukan`);
      }
      const f = fRes.rows[0];
      if (f.vendor_id !== vendorId || f.satelit_id !== satelitId) {
        throw new PembelianValidationError(`Faktur ${f.nomor_faktur} tidak sesuai dengan vendor/satelit pembayaran`);
      }
      if (!['BELUM_LUNAS', 'DIBAYAR_SEBAGIAN'].includes(f.status)) {
        throw new PembelianValidationError(`Faktur ${f.nomor_faktur} berstatus ${f.status} dan tidak bisa dibayar`);
      }
      if (nom > roundMoney(toNum(f.sisa_hutang)) + 0.01) {
        throw new PembelianValidationError(
          `Alokasi Faktur ${f.nomor_faktur} (${nom}) melebihi sisa hutang (${toNum(f.sisa_hutang)})`
        );
      }
      lines.push({ faktur_id: fakturId, nominal_alokasi: nom });
      totalAlokasi = roundMoney(totalAlokasi + nom);
    }

    return {
      vendorId,
      satelitId,
      kasBankCoaId,
      biayaAdminBank,
      adminBankCoaId,
      totalAlokasi,
      totalDibayar: roundMoney(totalAlokasi + biayaAdminBank),
      lines,
    };
  }

  async createPembayaran(input: PembayaranUpsertInput, caller: CallerInfo): Promise<PembayaranHeaderRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const n = await this.normalizePembayaranPayload(client, input);
      enforceRecordSatelitAccess(caller, n.satelitId);
      const nomor = await this.generateDocNumber(
        client,
        'pembelian_pembayaran',
        'nomor_pembayaran',
        'PAY',
        input.tanggal_bayar
      );

      const res = await client.query<{ id: number }>(
        `INSERT INTO public.pembelian_pembayaran
           (nomor_pembayaran, vendor_id, satelit_id, kas_bank_coa_id, tanggal_bayar,
            metode_pembayaran, bank_ref_no, total_alokasi, biaya_admin_bank, admin_bank_coa_id,
            total_dibayar, bukti_transfer_url, catatan, status, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'DRAFT',$14)
         RETURNING id`,
        [
          nomor,
          n.vendorId,
          n.satelitId,
          n.kasBankCoaId,
          input.tanggal_bayar.slice(0, 10),
          sanitizeText(input.metode_pembayaran) || 'Transfer Bank',
          sanitizeText(input.bank_ref_no),
          n.totalAlokasi,
          n.biayaAdminBank,
          n.adminBankCoaId,
          n.totalDibayar,
          sanitizeText(input.bukti_transfer_url),
          sanitizeText(input.catatan),
          caller.user_id,
        ]
      );
      const payId = res.rows[0].id;

      for (const line of n.lines) {
        await client.query(
          `INSERT INTO public.pembelian_pembayaran_detail (pembayaran_id, faktur_id, nominal_alokasi)
           VALUES ($1, $2, $3)`,
          [payId, line.faktur_id, line.nominal_alokasi]
        );
      }

      await this.logAudit(client, {
        modul: 'PEMBAYARAN',
        refId: payId,
        nomorDokumen: nomor,
        aksi: 'CREATE',
        userId: caller.user_id,
        satelitId: n.satelitId,
        keterangan: `Membuat draft Pembayaran ${nomor} (${n.lines.length} faktur, Rp ${n.totalDibayar})`,
      });

      await client.query('COMMIT');
      const created = await this.getPembayaranById(payId);
      if (!created) throw new PembelianValidationError('Gagal memuat pembayaran', 500);
      return created;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async updatePembayaran(id: number, input: PembayaranUpsertInput, caller: CallerInfo): Promise<PembayaranHeaderRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_pembayaran: string;
        satelit_id: number;
        status: string;
      }>(
        `SELECT id, nomor_pembayaran, satelit_id, status FROM public.pembelian_pembayaran WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Pembayaran tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError(`Pembayaran berstatus ${existing.status} tidak dapat diubah`);
      }

      const n = await this.normalizePembayaranPayload(client, input);
      enforceRecordSatelitAccess(caller, n.satelitId);

      await client.query(
        `UPDATE public.pembelian_pembayaran
         SET vendor_id = $1, satelit_id = $2, kas_bank_coa_id = $3, tanggal_bayar = $4,
             metode_pembayaran = $5, bank_ref_no = $6, total_alokasi = $7,
             biaya_admin_bank = $8, admin_bank_coa_id = $9, total_dibayar = $10,
             bukti_transfer_url = $11, catatan = $12, updated_at = NOW()
         WHERE id = $13`,
        [
          n.vendorId,
          n.satelitId,
          n.kasBankCoaId,
          input.tanggal_bayar.slice(0, 10),
          sanitizeText(input.metode_pembayaran) || 'Transfer Bank',
          sanitizeText(input.bank_ref_no),
          n.totalAlokasi,
          n.biayaAdminBank,
          n.adminBankCoaId,
          n.totalDibayar,
          sanitizeText(input.bukti_transfer_url),
          sanitizeText(input.catatan),
          id,
        ]
      );

      await client.query(`DELETE FROM public.pembelian_pembayaran_detail WHERE pembayaran_id = $1`, [id]);
      for (const line of n.lines) {
        await client.query(
          `INSERT INTO public.pembelian_pembayaran_detail (pembayaran_id, faktur_id, nominal_alokasi)
           VALUES ($1, $2, $3)`,
          [id, line.faktur_id, line.nominal_alokasi]
        );
      }

      await this.logAudit(client, {
        modul: 'PEMBAYARAN',
        refId: id,
        nomorDokumen: existing.nomor_pembayaran,
        aksi: 'UPDATE',
        userId: caller.user_id,
        satelitId: n.satelitId,
        keterangan: `Memperbarui draft Pembayaran ${existing.nomor_pembayaran}`,
      });

      await client.query('COMMIT');
      const updated = await this.getPembayaranById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat pembayaran', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async deletePembayaran(id: number, caller: CallerInfo): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_pembayaran: string;
        satelit_id: number;
        status: string;
      }>(
        `SELECT id, nomor_pembayaran, satelit_id, status FROM public.pembelian_pembayaran WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Pembayaran tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError('Hanya Pembayaran berstatus DRAFT yang dapat dihapus');
      }

      await client.query(`DELETE FROM public.pembelian_pembayaran WHERE id = $1`, [id]);
      await this.logAudit(client, {
        modul: 'PEMBAYARAN',
        refId: id,
        nomorDokumen: existing.nomor_pembayaran,
        aksi: 'DELETE',
        userId: caller.user_id,
        satelitId: existing.satelit_id,
        keterangan: `Menghapus draft Pembayaran ${existing.nomor_pembayaran}`,
      });
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async actOnPembayaran(
    id: number,
    action: 'submit' | 'post' | 'cancel',
    catatan: string | null,
    caller: CallerInfo
  ): Promise<PembayaranHeaderRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_pembayaran: string;
        vendor_id: number;
        satelit_id: number;
        kas_bank_coa_id: number;
        tanggal_bayar: string;
        total_alokasi: string;
        biaya_admin_bank: string;
        admin_bank_coa_id: number | null;
        total_dibayar: string;
        status: string;
      }>(`SELECT * FROM public.pembelian_pembayaran WHERE id = $1 FOR UPDATE`, [id]);
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Pembayaran tidak ditemukan', 404);
      }
      const p = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, p.satelit_id);

      if (action === 'submit') {
        if (p.status !== 'DRAFT') {
          throw new PembelianValidationError(`Pembayaran berstatus ${p.status} tidak dapat diajukan`);
        }
        await client.query(
          `UPDATE public.pembelian_pembayaran SET status = 'MENUNGGU_VERIFIKASI', updated_at = NOW() WHERE id = $1`,
          [id]
        );
      } else if (action === 'cancel') {
        if (!['DRAFT', 'MENUNGGU_VERIFIKASI'].includes(p.status)) {
          throw new PembelianValidationError(`Pembayaran berstatus ${p.status} tidak dapat dibatalkan`);
        }
        await client.query(
          `UPDATE public.pembelian_pembayaran SET status = 'BATAL', updated_at = NOW() WHERE id = $1`,
          [id]
        );
      } else if (action === 'post') {
        if (!['DRAFT', 'MENUNGGU_VERIFIKASI'].includes(p.status)) {
          throw new PembelianValidationError(`Pembayaran berstatus ${p.status} sudah diposting atau dibatalkan`);
        }
        const detailRes = await client.query<{ faktur_id: number; nominal_alokasi: string }>(
          `SELECT faktur_id, nominal_alokasi FROM public.pembelian_pembayaran_detail WHERE pembayaran_id = $1 ORDER BY id ASC`,
          [id]
        );
        if (detailRes.rows.length === 0) {
          throw new PembelianValidationError('Pembayaran tidak memiliki alokasi faktur');
        }

        const vendorName = await this.getVendorName(client, p.vendor_id);
        await this.getValidatedCoa(client, p.kas_bank_coa_id, true, 'Akun Kas/Bank');

        const journalLines: JournalLineSpec[] = [];
        const rincianKasBank: Array<{
          coa_id: number;
          kode_akun: string;
          nama_akun: string;
          satelit_id: number;
          nominal: number;
          keterangan_baris: string;
        }> = [];
        let totalAlokasi = 0;

        for (const d of detailRes.rows) {
          const nom = roundMoney(toNum(d.nominal_alokasi));
          const fRes = await client.query<{
            id: number;
            nomor_faktur: string;
            ap_coa_id: number;
            total_terbayar: string;
            sisa_hutang: string;
            status: string;
          }>(
            `SELECT id, nomor_faktur, ap_coa_id, total_terbayar, sisa_hutang, status
             FROM public.pembelian_faktur WHERE id = $1 FOR UPDATE`,
            [d.faktur_id]
          );
          if (fRes.rows.length === 0) {
            throw new PembelianValidationError(`Faktur ID ${d.faktur_id} tidak ditemukan`);
          }
          const f = fRes.rows[0];
          if (!['BELUM_LUNAS', 'DIBAYAR_SEBAGIAN'].includes(f.status)) {
            throw new PembelianValidationError(`Faktur ${f.nomor_faktur} berstatus ${f.status}`);
          }
          const sisa = roundMoney(toNum(f.sisa_hutang));
          if (nom > sisa + 0.01) {
            throw new PembelianValidationError(
              `Alokasi Faktur ${f.nomor_faktur} (${nom}) melebihi sisa hutang (${sisa})`
            );
          }

          const apCoa = await this.getValidatedCoa(client, f.ap_coa_id, false, 'Akun Hutang Usaha');
          const nextPaid = roundMoney(toNum(f.total_terbayar) + nom);
          const nextSisa = Math.max(0, roundMoney(sisa - nom));
          const nextFakturStatus = nextSisa <= 0.01 ? 'LUNAS' : 'DIBAYAR_SEBAGIAN';

          await client.query(
            `UPDATE public.pembelian_faktur
             SET total_terbayar = $1, sisa_hutang = $2, status = $3, updated_at = NOW()
             WHERE id = $4`,
            [nextPaid, nextSisa <= 0.01 ? 0 : nextSisa, nextFakturStatus, f.id]
          );

          const lineNote = `Pelunasan ${f.nomor_faktur} (${p.nomor_pembayaran})`;
          journalLines.push({
            coa_id: apCoa.id,
            posisi: 'Debit',
            nominal: nom,
            keterangan_baris: lineNote,
          });
          rincianKasBank.push({
            coa_id: apCoa.id,
            kode_akun: apCoa.kode_akun,
            nama_akun: apCoa.nama_akun,
            satelit_id: p.satelit_id,
            nominal: nom,
            keterangan_baris: lineNote,
          });
          totalAlokasi = roundMoney(totalAlokasi + nom);
        }

        const biayaAdmin = roundMoney(toNum(p.biaya_admin_bank));
        if (biayaAdmin > 0) {
          const adminCoa = p.admin_bank_coa_id
            ? await this.getValidatedCoa(client, p.admin_bank_coa_id, false, 'Akun Biaya Admin Bank')
            : await this.resolveDefaultCoaRequired(client, DEFAULT_COA_CODES.admin_bank, 'Beban Admin Bank');
          const adminNote = `Biaya admin bank ${p.nomor_pembayaran}`;
          journalLines.push({
            coa_id: adminCoa.id,
            posisi: 'Debit',
            nominal: biayaAdmin,
            keterangan_baris: adminNote,
          });
          rincianKasBank.push({
            coa_id: adminCoa.id,
            kode_akun: adminCoa.kode_akun,
            nama_akun: adminCoa.nama_akun,
            satelit_id: p.satelit_id,
            nominal: biayaAdmin,
            keterangan_baris: adminNote,
          });
        }

        const totalDibayar = roundMoney(totalAlokasi + biayaAdmin);
        const deskripsi = `[Pembayaran Pembelian] ${p.nomor_pembayaran} - ${vendorName}`;
        journalLines.push({
          coa_id: p.kas_bank_coa_id,
          posisi: 'Kredit',
          nominal: totalDibayar,
          keterangan_baris: deskripsi,
        });

        const { jurnalId } = await this.postPembelianJournal(client, {
          tanggal_transaksi: p.tanggal_bayar,
          satelit_id: p.satelit_id,
          vendor_id: p.vendor_id,
          deskripsi,
          lines: journalLines,
          userId: caller.user_id,
        });

        const { kasBankTxId } = await this.insertKasBankTx(client, {
          jenis: 'PEMBAYARAN',
          tanggal_transaksi: p.tanggal_bayar,
          akun_kas_coa_id: p.kas_bank_coa_id,
          satelit_id: p.satelit_id,
          pihak_terkait: vendorName,
          keterangan: deskripsi,
          rincian_baris: rincianKasBank,
          total_nominal: totalDibayar,
          jurnal_id: jurnalId,
          userId: caller.user_id,
        });

        await client.query(
          `UPDATE public.pembelian_pembayaran
           SET status = 'SUKSES', total_alokasi = $1, total_dibayar = $2,
               jurnal_id = $3, kas_bank_transaksi_id = $4,
               verified_by = $5, verified_at = NOW(), updated_at = NOW()
           WHERE id = $6`,
          [totalAlokasi, totalDibayar, jurnalId, kasBankTxId, caller.user_id, id]
        );
      } else {
        throw new PembelianValidationError(`Aksi Pembayaran "${String(action)}" tidak valid`);
      }

      await this.logAudit(client, {
        modul: 'PEMBAYARAN',
        refId: id,
        nomorDokumen: p.nomor_pembayaran,
        aksi: action.toUpperCase(),
        userId: caller.user_id,
        satelitId: p.satelit_id,
        keterangan: sanitizeText(catatan) || `Aksi ${action} pada Pembayaran ${p.nomor_pembayaran}`,
      });

      await client.query('COMMIT');
      const updated = await this.getPembayaranById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat pembayaran', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 7. RETUR PEMBELIAN (PURCHASE RETURN)
  // ═══════════════════════════════════════════════════════════

  async listRetur(params: ListFilterParams): Promise<{
    data: ReturHeaderRow[];
    total: number;
    summary: Record<string, number>;
  }> {
    const { limit, offset } = normalizePagination(params.limit, params.offset);
    const conditions: string[] = [];
    const values: SqlParam[] = [];
    let idx = 1;

    if (params.satelit_id) {
      conditions.push(`r.satelit_id = $${idx++}`);
      values.push(params.satelit_id);
    }
    if (params.vendor_id) {
      conditions.push(`r.vendor_id = $${idx++}`);
      values.push(params.vendor_id);
    }
    if (params.grn_id) {
      conditions.push(`r.grn_id = $${idx++}`);
      values.push(params.grn_id);
    }
    if (params.resolusi && params.resolusi !== 'ALL') {
      conditions.push(`r.resolusi = $${idx++}`);
      values.push(params.resolusi);
    }
    if (params.status && params.status !== 'ALL') {
      conditions.push(`r.status = $${idx++}`);
      values.push(params.status);
    }
    if (params.start_date) {
      conditions.push(`r.tanggal_retur >= $${idx++}`);
      values.push(params.start_date);
    }
    if (params.end_date) {
      conditions.push(`r.tanggal_retur <= $${idx++}`);
      values.push(params.end_date);
    }
    if (params.search?.trim()) {
      conditions.push(
        `(r.nomor_retur ILIKE $${idx} OR g.nomor_grn ILIKE $${idx} OR v.nama_vendor ILIKE $${idx})`
      );
      values.push(`%${params.search.trim()}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const baseJoins = `
      FROM public.pembelian_retur r
      JOIN public.pembelian_grn g ON g.id = r.grn_id
      LEFT JOIN public.pembelian_faktur f ON f.id = r.faktur_id
      JOIN public.master_vendor v ON v.id = r.vendor_id
      LEFT JOIN public.satelit s ON s.id = r.satelit_id
      LEFT JOIN public.master_sublokasi sub ON sub.id = r.sublokasi_id
      LEFT JOIN public.buku_besar_coa ck ON ck.id = r.kas_bank_coa_id
      LEFT JOIN public.buku_besar_jurnal bj ON bj.id = r.jurnal_id
      LEFT JOIN public.pengguna uc ON uc.id = r.created_by
      LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
      LEFT JOIN public.pengguna up ON up.id = r.posted_by
      LEFT JOIN public.jemaat jp ON jp.id = up.jemaat_id
    `;

    const [countRes, dataRes, summaryRes] = await Promise.all([
      pool.query<{ total: string }>(`SELECT COUNT(*) AS total ${baseJoins} ${where}`, values),
      pool.query<Record<string, unknown>>(
        `SELECT r.*,
                g.nomor_grn, f.nomor_faktur, v.nama_vendor, s.nama_satelit,
                sub.nama AS nama_sublokasi,
                ck.kode_akun AS kas_bank_kode, ck.nama_akun AS kas_bank_nama,
                bj.nomor_referensi AS jurnal_nomor_referensi,
                COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
                COALESCE(NULLIF(jp.nama_lengkap, ''), NULLIF(up.username, ''), NULLIF(up.email, ''), up.no_hp) AS posted_by_name,
                (SELECT COUNT(*)::int FROM public.pembelian_retur_detail d WHERE d.retur_id = r.id) AS jumlah_item
         ${baseJoins}
         ${where}
         ORDER BY r.tanggal_retur DESC, r.id DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
      pool.query<Record<string, string>>(
        `SELECT
           COUNT(*) AS total_count,
           COUNT(*) FILTER (WHERE r.status = 'MENUNGGU_PICKUP') AS pickup_count,
           COUNT(*) FILTER (WHERE r.status = 'SELESAI') AS done_count,
           COALESCE(SUM(r.total_nilai) FILTER (WHERE r.status <> 'BATAL'), 0) AS total_nilai
         ${baseJoins} ${where}`,
        values
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    return {
      data: dataRes.rows.map((r) => ({
        ...(r as unknown as ReturHeaderRow),
        total_qty: toNum(r.total_qty),
        total_nilai: toNum(r.total_nilai),
        jumlah_item: toNum(r.jumlah_item),
      })),
      total: toNum(countRes.rows[0]?.total),
      summary: {
        total_count: toNum(s.total_count),
        pickup_count: toNum(s.pickup_count),
        done_count: toNum(s.done_count),
        total_nilai: toNum(s.total_nilai),
      },
    };
  }

  async getReturById(id: number): Promise<ReturHeaderRow | null> {
    const headerRes = await pool.query<Record<string, unknown>>(
      `SELECT r.*,
              g.nomor_grn, f.nomor_faktur, v.nama_vendor, s.nama_satelit,
              sub.nama AS nama_sublokasi,
              ck.kode_akun AS kas_bank_kode, ck.nama_akun AS kas_bank_nama,
              bj.nomor_referensi AS jurnal_nomor_referensi,
              COALESCE(NULLIF(jc.nama_lengkap, ''), NULLIF(uc.username, ''), NULLIF(uc.email, ''), uc.no_hp) AS created_by_name,
              COALESCE(NULLIF(jp.nama_lengkap, ''), NULLIF(up.username, ''), NULLIF(up.email, ''), up.no_hp) AS posted_by_name
       FROM public.pembelian_retur r
       JOIN public.pembelian_grn g ON g.id = r.grn_id
       LEFT JOIN public.pembelian_faktur f ON f.id = r.faktur_id
       JOIN public.master_vendor v ON v.id = r.vendor_id
       LEFT JOIN public.satelit s ON s.id = r.satelit_id
       LEFT JOIN public.master_sublokasi sub ON sub.id = r.sublokasi_id
       LEFT JOIN public.buku_besar_coa ck ON ck.id = r.kas_bank_coa_id
       LEFT JOIN public.buku_besar_jurnal bj ON bj.id = r.jurnal_id
       LEFT JOIN public.pengguna uc ON uc.id = r.created_by
       LEFT JOIN public.jemaat jc ON jc.id = uc.jemaat_id
       LEFT JOIN public.pengguna up ON up.id = r.posted_by
       LEFT JOIN public.jemaat jp ON jp.id = up.jemaat_id
       WHERE r.id = $1`,
      [id]
    );
    if (headerRes.rows.length === 0) return null;

    const [detailRes, auditLogs] = await Promise.all([
      pool.query<Record<string, unknown>>(
        `SELECT d.*, c.kode_akun AS coa_kode, c.nama_akun AS coa_nama
         FROM public.pembelian_retur_detail d
         LEFT JOIN public.buku_besar_coa c ON c.id = d.coa_id
         WHERE d.retur_id = $1
         ORDER BY d.id ASC`,
        [id]
      ),
      this.getAuditLogs('RETUR', id),
    ]);

    const h = headerRes.rows[0];
    return {
      ...(h as unknown as ReturHeaderRow),
      total_qty: toNum(h.total_qty),
      total_nilai: toNum(h.total_nilai),
      details: detailRes.rows.map((d) => ({
        ...(d as unknown as ReturDetailRow),
        qty_diterima: toNum(d.qty_diterima),
        qty_retur: toNum(d.qty_retur),
        harga_satuan: toNum(d.harga_satuan),
        subtotal: toNum(d.subtotal),
      })),
      audit_logs: auditLogs,
    };
  }

  private async normalizeReturPayload(
    client: PoolClient,
    grnId: number,
    vendorId: number,
    satelitId: number,
    input: ReturUpsertInput,
    excludeReturId?: number
  ) {
    if (!isValidDateStr(input.tanggal_retur)) {
      throw new PembelianValidationError('Tanggal retur wajib diisi (YYYY-MM-DD)');
    }
    if (!VALID_RETUR_RESOLUSI.has(input.resolusi)) {
      throw new PembelianValidationError('Resolusi retur harus POTONG_HUTANG, REFUND, atau TUKAR_BARANG');
    }

    const fakturId = sanitizeOptionalInt(input.faktur_id);
    if (input.resolusi === 'POTONG_HUTANG' && !fakturId) {
      throw new PembelianValidationError('Faktur referensi wajib dipilih untuk resolusi Potong Hutang');
    }
    if (fakturId) {
      const fRes = await client.query<{ vendor_id: number; satelit_id: number; status: string }>(
        `SELECT vendor_id, satelit_id, status FROM public.pembelian_faktur WHERE id = $1`,
        [fakturId]
      );
      if (fRes.rows.length === 0) {
        throw new PembelianValidationError('Faktur referensi tidak ditemukan');
      }
      if (fRes.rows[0].vendor_id !== vendorId || fRes.rows[0].satelit_id !== satelitId) {
        throw new PembelianValidationError('Faktur referensi tidak sesuai dengan vendor/satelit GRN');
      }
      if (input.resolusi === 'POTONG_HUTANG' && !['BELUM_LUNAS', 'DIBAYAR_SEBAGIAN'].includes(fRes.rows[0].status)) {
        throw new PembelianValidationError(`Faktur berstatus ${fRes.rows[0].status} tidak dapat dipotong hutangnya`);
      }
    }

    const kasBankCoaId = sanitizeOptionalInt(input.kas_bank_coa_id);
    if (input.resolusi === 'REFUND') {
      if (!kasBankCoaId) {
        throw new PembelianValidationError('Akun Kas/Bank tujuan wajib dipilih untuk resolusi Refund');
      }
      await this.getValidatedCoa(client, kasBankCoaId, true, 'Akun Kas/Bank Refund');
    }

    if (!Array.isArray(input.details) || input.details.length === 0) {
      throw new PembelianValidationError('Minimal harus ada 1 item retur');
    }

    let totalQty = 0;
    let totalNilai = 0;
    const lines = [];
    for (let i = 0; i < input.details.length; i++) {
      const d = input.details[i];
      const grnDetailId = parsePositiveInt(String(d.grn_detail_id), `GRN Detail baris ke-${i + 1}`);
      if (!VALID_RETUR_ALASAN.has(d.alasan_retur)) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Alasan retur "${d.alasan_retur}" tidak valid`);
      }
      const gdRes = await client.query<{
        id: number;
        barang_id: number | null;
        nama_barang: string;
        satuan: string;
        qty_diterima_baik: string;
        qty_bermasalah: string;
        coa_id: number | null;
        harga_satuan: string;
      }>(
        `SELECT gd.id, gd.barang_id, gd.nama_barang, gd.satuan,
                gd.qty_diterima_baik, gd.qty_bermasalah, pod.coa_id, pod.harga_satuan
         FROM public.pembelian_grn_detail gd
         JOIN public.pembelian_po_detail pod ON pod.id = gd.po_detail_id
         WHERE gd.id = $1 AND gd.grn_id = $2`,
        [grnDetailId, grnId]
      );
      if (gdRes.rows.length === 0) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Item GRN tidak ditemukan pada GRN terpilih`);
      }
      const gd = gdRes.rows[0];
      const qtyDiterima = roundMoney(toNum(gd.qty_diterima_baik) + toNum(gd.qty_bermasalah));
      const qtyRetur = roundMoney(toNum(d.qty_retur));
      if (qtyRetur <= 0) {
        throw new PembelianValidationError(`Baris ke-${i + 1}: Qty retur harus lebih dari 0`);
      }

      const prevParams: SqlParam[] = excludeReturId ? [grnDetailId, excludeReturId] : [grnDetailId];
      const prevRes = await client.query<{ used: string }>(
        `SELECT COALESCE(SUM(rd.qty_retur), 0) AS used
         FROM public.pembelian_retur_detail rd
         JOIN public.pembelian_retur r ON r.id = rd.retur_id
         WHERE rd.grn_detail_id = $1 AND r.status <> 'BATAL'
           ${excludeReturId ? 'AND r.id <> $2' : ''}`,
        prevParams
      );
      const prevReturned = toNum(prevRes.rows[0]?.used);
      if (prevReturned + qtyRetur > qtyDiterima + 0.0001) {
        throw new PembelianValidationError(
          `Baris ke-${i + 1} (${gd.nama_barang}): Qty retur melebihi sisa qty diterima (sisa: ${roundMoney(qtyDiterima - prevReturned)})`
        );
      }

      const hargaSatuan = d.harga_satuan !== undefined ? Math.max(0, toNum(d.harga_satuan)) : toNum(gd.harga_satuan);
      const subtotal = roundMoney(qtyRetur * hargaSatuan);
      totalQty = roundMoney(totalQty + qtyRetur);
      totalNilai = roundMoney(totalNilai + subtotal);

      lines.push({
        grn_detail_id: gd.id,
        barang_id: sanitizeOptionalInt(d.barang_id) ?? gd.barang_id,
        coa_id: sanitizeOptionalInt(d.coa_id) ?? gd.coa_id,
        nama_barang: sanitizeText(d.nama_barang) || gd.nama_barang,
        satuan: sanitizeText(d.satuan) || gd.satuan,
        qty_diterima: qtyDiterima,
        qty_retur: qtyRetur,
        harga_satuan: hargaSatuan,
        subtotal,
        alasan_retur: d.alasan_retur,
        catatan: sanitizeText(d.catatan),
        foto_bukti_url: sanitizeText(d.foto_bukti_url),
      });
    }

    return { fakturId, kasBankCoaId, totalQty, totalNilai, lines };
  }

  async createRetur(input: ReturUpsertInput, caller: CallerInfo): Promise<ReturHeaderRow> {
    const grnId = parsePositiveInt(String(input.grn_id), 'GRN');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const grnRes = await client.query<{
        id: number;
        vendor_id: number;
        satelit_id: number;
        sublokasi_id: number | null;
        status: string;
      }>(`SELECT id, vendor_id, satelit_id, sublokasi_id, status FROM public.pembelian_grn WHERE id = $1`, [grnId]);
      if (grnRes.rows.length === 0) {
        throw new PembelianValidationError('GRN tidak ditemukan', 404);
      }
      const grn = grnRes.rows[0];
      enforceRecordSatelitAccess(caller, grn.satelit_id);
      if (!['DITERIMA_SEBAGIAN', 'DITERIMA'].includes(grn.status)) {
        throw new PembelianValidationError(`GRN berstatus ${grn.status} belum dapat diretur`);
      }

      const n = await this.normalizeReturPayload(client, grnId, grn.vendor_id, grn.satelit_id, input);
      const nomorRetur = await this.generateDocNumber(
        client,
        'pembelian_retur',
        'nomor_retur',
        'RT',
        input.tanggal_retur
      );

      const res = await client.query<{ id: number }>(
        `INSERT INTO public.pembelian_retur
           (nomor_retur, grn_id, faktur_id, vendor_id, satelit_id, sublokasi_id, tanggal_retur,
            resolusi, kas_bank_coa_id, no_surat_jalan_retur, dokumen_credit_note, info_kurir,
            total_qty, total_nilai, catatan, status, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'DRAFT',$16)
         RETURNING id`,
        [
          nomorRetur,
          grnId,
          n.fakturId,
          grn.vendor_id,
          grn.satelit_id,
          sanitizeOptionalInt(input.sublokasi_id) ?? grn.sublokasi_id,
          input.tanggal_retur.slice(0, 10),
          input.resolusi,
          n.kasBankCoaId,
          sanitizeText(input.no_surat_jalan_retur),
          sanitizeText(input.dokumen_credit_note),
          sanitizeText(input.info_kurir),
          n.totalQty,
          n.totalNilai,
          sanitizeText(input.catatan),
          caller.user_id,
        ]
      );
      const returId = res.rows[0].id;

      for (const line of n.lines) {
        await client.query(
          `INSERT INTO public.pembelian_retur_detail
             (retur_id, grn_detail_id, barang_id, coa_id, nama_barang, satuan, qty_diterima,
              qty_retur, harga_satuan, subtotal, alasan_retur, catatan, foto_bukti_url)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            returId,
            line.grn_detail_id,
            line.barang_id,
            line.coa_id,
            line.nama_barang,
            line.satuan,
            line.qty_diterima,
            line.qty_retur,
            line.harga_satuan,
            line.subtotal,
            line.alasan_retur,
            line.catatan,
            line.foto_bukti_url,
          ]
        );
      }

      await this.logAudit(client, {
        modul: 'RETUR',
        refId: returId,
        nomorDokumen: nomorRetur,
        aksi: 'CREATE',
        userId: caller.user_id,
        satelitId: grn.satelit_id,
        keterangan: `Membuat draft Retur ${nomorRetur} (${input.resolusi}, Rp ${n.totalNilai})`,
      });

      await client.query('COMMIT');
      const created = await this.getReturById(returId);
      if (!created) throw new PembelianValidationError('Gagal memuat retur', 500);
      return created;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async updateRetur(id: number, input: ReturUpsertInput, caller: CallerInfo): Promise<ReturHeaderRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_retur: string;
        grn_id: number;
        vendor_id: number;
        satelit_id: number;
        status: string;
      }>(
        `SELECT id, nomor_retur, grn_id, vendor_id, satelit_id, status
         FROM public.pembelian_retur WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Retur pembelian tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError(`Retur berstatus ${existing.status} tidak dapat diubah`);
      }

      const n = await this.normalizeReturPayload(
        client,
        existing.grn_id,
        existing.vendor_id,
        existing.satelit_id,
        input,
        id
      );

      await client.query(
        `UPDATE public.pembelian_retur
         SET faktur_id = $1, sublokasi_id = $2, tanggal_retur = $3, resolusi = $4,
             kas_bank_coa_id = $5, no_surat_jalan_retur = $6, dokumen_credit_note = $7,
             info_kurir = $8, total_qty = $9, total_nilai = $10, catatan = $11, updated_at = NOW()
         WHERE id = $12`,
        [
          n.fakturId,
          sanitizeOptionalInt(input.sublokasi_id),
          input.tanggal_retur.slice(0, 10),
          input.resolusi,
          n.kasBankCoaId,
          sanitizeText(input.no_surat_jalan_retur),
          sanitizeText(input.dokumen_credit_note),
          sanitizeText(input.info_kurir),
          n.totalQty,
          n.totalNilai,
          sanitizeText(input.catatan),
          id,
        ]
      );

      await client.query(`DELETE FROM public.pembelian_retur_detail WHERE retur_id = $1`, [id]);
      for (const line of n.lines) {
        await client.query(
          `INSERT INTO public.pembelian_retur_detail
             (retur_id, grn_detail_id, barang_id, coa_id, nama_barang, satuan, qty_diterima,
              qty_retur, harga_satuan, subtotal, alasan_retur, catatan, foto_bukti_url)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            id,
            line.grn_detail_id,
            line.barang_id,
            line.coa_id,
            line.nama_barang,
            line.satuan,
            line.qty_diterima,
            line.qty_retur,
            line.harga_satuan,
            line.subtotal,
            line.alasan_retur,
            line.catatan,
            line.foto_bukti_url,
          ]
        );
      }

      await this.logAudit(client, {
        modul: 'RETUR',
        refId: id,
        nomorDokumen: existing.nomor_retur,
        aksi: 'UPDATE',
        userId: caller.user_id,
        satelitId: existing.satelit_id,
        keterangan: `Memperbarui draft Retur ${existing.nomor_retur}`,
      });

      await client.query('COMMIT');
      const updated = await this.getReturById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat retur', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async deleteRetur(id: number, caller: CallerInfo): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{ id: number; nomor_retur: string; satelit_id: number; status: string }>(
        `SELECT id, nomor_retur, satelit_id, status FROM public.pembelian_retur WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Retur pembelian tidak ditemukan', 404);
      }
      const existing = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, existing.satelit_id);
      if (existing.status !== 'DRAFT') {
        throw new PembelianValidationError('Hanya Retur berstatus DRAFT yang dapat dihapus');
      }

      await client.query(`DELETE FROM public.pembelian_retur WHERE id = $1`, [id]);
      await this.logAudit(client, {
        modul: 'RETUR',
        refId: id,
        nomorDokumen: existing.nomor_retur,
        aksi: 'DELETE',
        userId: caller.user_id,
        satelitId: existing.satelit_id,
        keterangan: `Menghapus draft Retur ${existing.nomor_retur}`,
      });
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async actOnRetur(
    id: number,
    action: 'pickup' | 'complete' | 'cancel',
    catatan: string | null,
    caller: CallerInfo
  ): Promise<ReturHeaderRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lockRes = await client.query<{
        id: number;
        nomor_retur: string;
        grn_id: number;
        faktur_id: number | null;
        vendor_id: number;
        satelit_id: number;
        tanggal_retur: string;
        resolusi: ReturResolusi;
        kas_bank_coa_id: number | null;
        total_nilai: string;
        status: string;
      }>(`SELECT * FROM public.pembelian_retur WHERE id = $1 FOR UPDATE`, [id]);
      if (lockRes.rows.length === 0) {
        throw new PembelianValidationError('Retur pembelian tidak ditemukan', 404);
      }
      const r = lockRes.rows[0];
      enforceRecordSatelitAccess(caller, r.satelit_id);

      if (action === 'pickup') {
        if (r.status !== 'DRAFT') {
          throw new PembelianValidationError(`Retur berstatus ${r.status} tidak dapat dipindahkan ke Menunggu Pickup`);
        }
        await client.query(
          `UPDATE public.pembelian_retur SET status = 'MENUNGGU_PICKUP', updated_at = NOW() WHERE id = $1`,
          [id]
        );
      } else if (action === 'cancel') {
        if (!['DRAFT', 'MENUNGGU_PICKUP'].includes(r.status)) {
          throw new PembelianValidationError(`Retur berstatus ${r.status} tidak dapat dibatalkan`);
        }
        await client.query(
          `UPDATE public.pembelian_retur SET status = 'BATAL', updated_at = NOW() WHERE id = $1`,
          [id]
        );
      } else if (action === 'complete') {
        if (!['DRAFT', 'MENUNGGU_PICKUP'].includes(r.status)) {
          throw new PembelianValidationError(`Retur berstatus ${r.status} sudah selesai atau dibatalkan`);
        }

        let jurnalId: number | null = null;
        let kasBankTxId: number | null = null;

        if (r.resolusi === 'POTONG_HUTANG' || r.resolusi === 'REFUND') {
          const totalNilai = roundMoney(toNum(r.total_nilai));
          if (totalNilai <= 0) {
            throw new PembelianValidationError('Total nilai retur harus > 0 untuk posting jurnal');
          }

          const detailRes = await client.query<{
            coa_id: number | null;
            nama_barang: string;
            subtotal: string;
          }>(
            `SELECT coa_id, nama_barang, subtotal FROM public.pembelian_retur_detail WHERE retur_id = $1 ORDER BY id ASC`,
            [id]
          );
          const fallbackInvCoa = await this.resolveCoaByCode(client, DEFAULT_COA_CODES.persediaan);
          const vendorName = await this.getVendorName(client, r.vendor_id);

          const creditLines: JournalLineSpec[] = [];
          const rincianKasBank: Array<{
            coa_id: number;
            kode_akun: string;
            nama_akun: string;
            satelit_id: number;
            nominal: number;
            keterangan_baris: string;
          }> = [];

          for (const d of detailRes.rows) {
            const sub = roundMoney(toNum(d.subtotal));
            if (sub <= 0) continue;
            const coaId = d.coa_id || fallbackInvCoa?.id;
            if (!coaId) {
              throw new PembelianValidationError(
                `COA untuk item retur "${d.nama_barang}" belum ditentukan dan COA default ${DEFAULT_COA_CODES.persediaan} tidak ditemukan`
              );
            }
            const coa = await this.getValidatedCoa(client, coaId, false, `COA Retur (${d.nama_barang})`);
            const lineNote = `Retur ${r.nomor_retur} - ${d.nama_barang}`;
            creditLines.push({
              coa_id: coa.id,
              posisi: 'Kredit',
              nominal: sub,
              keterangan_baris: lineNote,
            });
            rincianKasBank.push({
              coa_id: coa.id,
              kode_akun: coa.kode_akun,
              nama_akun: coa.nama_akun,
              satelit_id: r.satelit_id,
              nominal: sub,
              keterangan_baris: lineNote,
            });
          }

          if (r.resolusi === 'POTONG_HUTANG') {
            if (!r.faktur_id) {
              throw new PembelianValidationError('Faktur referensi wajib ada untuk resolusi Potong Hutang');
            }
            const fRes = await client.query<{
              id: number;
              nomor_faktur: string;
              ap_coa_id: number;
              total_retur_potong: string;
              sisa_hutang: string;
              status: string;
            }>(
              `SELECT id, nomor_faktur, ap_coa_id, total_retur_potong, sisa_hutang, status
               FROM public.pembelian_faktur WHERE id = $1 FOR UPDATE`,
              [r.faktur_id]
            );
            if (fRes.rows.length === 0) {
              throw new PembelianValidationError('Faktur referensi tidak ditemukan');
            }
            const f = fRes.rows[0];
            if (!['BELUM_LUNAS', 'DIBAYAR_SEBAGIAN'].includes(f.status)) {
              throw new PembelianValidationError(`Faktur ${f.nomor_faktur} berstatus ${f.status}`);
            }
            const sisa = roundMoney(toNum(f.sisa_hutang));
            if (totalNilai > sisa + 0.01) {
              throw new PembelianValidationError(
                `Nilai retur (${totalNilai}) melebihi sisa hutang faktur ${f.nomor_faktur} (${sisa})`
              );
            }

            const deskripsi = `[Retur Potong Hutang] ${r.nomor_retur} - ${f.nomor_faktur} - ${vendorName}`;
            const posted = await this.postPembelianJournal(client, {
              tanggal_transaksi: r.tanggal_retur,
              satelit_id: r.satelit_id,
              vendor_id: r.vendor_id,
              deskripsi,
              lines: [
                { coa_id: f.ap_coa_id, posisi: 'Debit', nominal: totalNilai, keterangan_baris: deskripsi },
                ...creditLines,
              ],
              userId: caller.user_id,
            });
            jurnalId = posted.jurnalId;

            const nextReturPotong = roundMoney(toNum(f.total_retur_potong) + totalNilai);
            const nextSisa = Math.max(0, roundMoney(sisa - totalNilai));
            const nextStatus = nextSisa <= 0.01 ? 'LUNAS' : 'DIBAYAR_SEBAGIAN';
            await client.query(
              `UPDATE public.pembelian_faktur
               SET total_retur_potong = $1, sisa_hutang = $2, status = $3, updated_at = NOW()
               WHERE id = $4`,
              [nextReturPotong, nextSisa <= 0.01 ? 0 : nextSisa, nextStatus, f.id]
            );
          } else {
            // REFUND
            if (!r.kas_bank_coa_id) {
              throw new PembelianValidationError('Akun Kas/Bank tujuan wajib ada untuk resolusi Refund');
            }
            await this.getValidatedCoa(client, r.kas_bank_coa_id, true, 'Akun Kas/Bank Refund');
            const deskripsi = `[Refund Retur Pembelian] ${r.nomor_retur} - ${vendorName}`;
            const posted = await this.postPembelianJournal(client, {
              tanggal_transaksi: r.tanggal_retur,
              satelit_id: r.satelit_id,
              vendor_id: r.vendor_id,
              deskripsi,
              lines: [
                { coa_id: r.kas_bank_coa_id, posisi: 'Debit', nominal: totalNilai, keterangan_baris: deskripsi },
                ...creditLines,
              ],
              userId: caller.user_id,
            });
            jurnalId = posted.jurnalId;

            const kb = await this.insertKasBankTx(client, {
              jenis: 'PENERIMAAN',
              tanggal_transaksi: r.tanggal_retur,
              akun_kas_coa_id: r.kas_bank_coa_id,
              satelit_id: r.satelit_id,
              pihak_terkait: vendorName,
              keterangan: deskripsi,
              rincian_baris: rincianKasBank,
              total_nominal: totalNilai,
              jurnal_id: jurnalId,
              userId: caller.user_id,
            });
            kasBankTxId = kb.kasBankTxId;
          }
        }

        await client.query(
          `UPDATE public.pembelian_retur
           SET status = 'SELESAI', jurnal_id = $1, kas_bank_transaksi_id = $2,
               posted_by = $3, posted_at = NOW(), updated_at = NOW()
           WHERE id = $4`,
          [jurnalId, kasBankTxId, caller.user_id, id]
        );
      } else {
        throw new PembelianValidationError(`Aksi Retur "${String(action)}" tidak valid`);
      }

      await this.logAudit(client, {
        modul: 'RETUR',
        refId: id,
        nomorDokumen: r.nomor_retur,
        aksi: action.toUpperCase(),
        userId: caller.user_id,
        satelitId: r.satelit_id,
        keterangan: sanitizeText(catatan) || `Aksi ${action} pada Retur ${r.nomor_retur} (${r.resolusi})`,
      });

      await client.query('COMMIT');
      const updated = await this.getReturById(id);
      if (!updated) throw new PembelianValidationError('Gagal memuat retur', 500);
      return updated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}
