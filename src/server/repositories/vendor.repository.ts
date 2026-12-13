import pool from '@/lib/db';

export interface VendorPicItem {
  nama: string;
  jabatan?: string;
  email?: string;
  no_hp?: string;
}

export interface VendorFilterParams {
  search?: string;
  activeOnly?: boolean;
  kategori?: string;
  status?: string;
}

export interface VendorPayload {
  kode_vendor?: string | null;
  nama_vendor: string;
  kategori?: string | null;
  nama_kontak?: string | null;
  no_hp?: string | null;
  email?: string | null;
  alamat?: string | null;
  kota?: string | null;
  npwp?: string | null;
  syarat_pembayaran?: string | null;
  nama_bank?: string | null;
  no_rekening?: string | null;
  atas_nama_rekening?: string | null;
  nama_npwp?: string | null;
  alamat_faktur_pajak?: string | null;
  tipe_ppn?: string | null;
  default_pph?: string | null;
  batas_hutang?: number | string | null;
  mata_uang?: string | null;
  tipe_vendor?: string | null;
  akun_hutang_id?: number | string | null;
  pic_list?: VendorPicItem[] | null;
  catatan?: string | null;
  status?: string | null;
  is_active?: boolean;
}

function normalizePicList(picList: unknown): VendorPicItem[] {
  if (!Array.isArray(picList)) return [];
  return picList
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      nama: String(item.nama ?? '').trim(),
      jabatan: String(item.jabatan ?? '').trim(),
      email: String(item.email ?? '').trim(),
      no_hp: String(item.no_hp ?? '').trim(),
    }))
    .filter((item) => item.nama || item.no_hp || item.email);
}

function normalizeStatus(status?: string | null, isActive?: boolean): { status: string; is_active: boolean } {
  const upper = status ? status.trim().toUpperCase() : '';
  if (upper === 'NON-AKTIF' || isActive === false) {
    return { status: 'NON-AKTIF', is_active: false };
  }
  if (upper === 'MENUNGGU') {
    return { status: 'MENUNGGU', is_active: true };
  }
  return { status: 'AKTIF', is_active: true };
}

export class VendorRepository {
  async list(params: VendorFilterParams = {}) {
    const conditions: string[] = [];
    const values: Array<string | boolean> = [];
    let idx = 1;

    if (params.activeOnly !== false) {
      conditions.push(`v.is_active = true`);
    }

    if (params.status && params.status.trim() && params.status !== 'SEMUA') {
      conditions.push(`v.status = $${idx++}`);
      values.push(params.status.trim().toUpperCase());
    }

    if (params.kategori && params.kategori.trim() && params.kategori !== 'SEMUA') {
      conditions.push(`COALESCE(v.kategori, '') ILIKE $${idx++}`);
      values.push(`%${params.kategori.trim()}%`);
    }

    if (params.search && params.search.trim()) {
      conditions.push(
        `(v.nama_vendor ILIKE $${idx}
          OR v.kode_vendor ILIKE $${idx}
          OR COALESCE(v.kategori, '') ILIKE $${idx}
          OR COALESCE(v.nama_kontak, '') ILIKE $${idx}
          OR COALESCE(v.no_hp, '') ILIKE $${idx}
          OR COALESCE(v.kota, '') ILIKE $${idx})`
      );
      values.push(`%${params.search.trim()}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await pool.query(
      `SELECT v.id, v.kode_vendor, v.nama_vendor, v.kategori, v.nama_kontak,
              v.no_hp, v.email, v.alamat, v.kota,
              v.npwp, v.syarat_pembayaran,
              v.nama_bank, v.no_rekening, v.atas_nama_rekening,
              v.nama_npwp, v.alamat_faktur_pajak,
              v.tipe_ppn, v.default_pph, v.batas_hutang, v.mata_uang, v.tipe_vendor, v.akun_hutang_id,
              c.kode_akun AS akun_hutang_kode, c.nama_akun AS akun_hutang_nama,
              v.pic_list, v.catatan, v.status, v.is_active, v.created_at, v.updated_at,
              COALESCE(tx.jumlah_transaksi, 0)::int AS jumlah_transaksi,
              COALESCE(tx.total_transaksi, 0)::numeric AS total_transaksi
       FROM public.master_vendor v
       LEFT JOIN public.buku_besar_coa c ON c.id = v.akun_hutang_id
       LEFT JOIN (
         SELECT COALESCE(d.vendor_id, j.vendor_id) AS v_id,
                COUNT(DISTINCT j.id) AS jumlah_transaksi,
                COALESCE(SUM(CASE WHEN UPPER(d.posisi) = 'DEBIT' THEN d.nominal ELSE 0 END), 0) AS total_transaksi
         FROM public.buku_besar_jurnal_detail d
         JOIN public.buku_besar_jurnal j ON j.id = d.jurnal_id
         WHERE UPPER(j.status) = 'POSTED' AND COALESCE(d.vendor_id, j.vendor_id) IS NOT NULL
         GROUP BY COALESCE(d.vendor_id, j.vendor_id)
       ) tx ON tx.v_id = v.id
       ${where}
       ORDER BY v.is_active DESC, v.kode_vendor ASC, v.nama_vendor ASC`,
      values
    );
    return res.rows;
  }

  async getById(id: number) {
    const res = await pool.query(
      `SELECT v.*, c.kode_akun AS akun_hutang_kode, c.nama_akun AS akun_hutang_nama
       FROM public.master_vendor v
       LEFT JOIN public.buku_besar_coa c ON c.id = v.akun_hutang_id
       WHERE v.id = $1`,
      [id]
    );
    const vendor = res.rows[0];
    if (!vendor) return null;

    const historyRes = await pool.query(
      `SELECT j.id,
              j.nomor_referensi AS no_referensi,
              j.tanggal_transaksi,
              j.deskripsi AS deskripsi_umum,
              j.status,
              j.total_debit::numeric AS total_debit,
              j.total_kredit::numeric AS total_kredit,
              s.nama_satelit
       FROM public.buku_besar_jurnal j
       LEFT JOIN public.satelit s ON s.id = j.satelit_id
       WHERE j.vendor_id = $1
          OR EXISTS (
            SELECT 1 FROM public.buku_besar_jurnal_detail d
            WHERE d.jurnal_id = j.id AND d.vendor_id = $1
          )
       ORDER BY j.tanggal_transaksi DESC, j.id DESC
       LIMIT 50`,
      [id]
    );

    return {
      ...vendor,
      histori_transaksi: historyRes.rows,
    };
  }

  async create(payload: VendorPayload, createdBy: number) {
    let kode = payload.kode_vendor?.trim() || '';
    if (!kode) {
      const seqRes = await pool.query(
        `SELECT COALESCE(MAX(id), 0)::int AS max_id FROM public.master_vendor`
      );
      const nextNum = (seqRes.rows[0]?.max_id || 0) + 1;
      kode = `VND-${String(nextNum).padStart(3, '0')}`;
    }

    const { status, is_active } = normalizeStatus(payload.status, payload.is_active);
    const picJson = JSON.stringify(normalizePicList(payload.pic_list));
    const batasHutang = Number(payload.batas_hutang || 0) || 0;
    const akunHutangId = payload.akun_hutang_id ? Number(payload.akun_hutang_id) : null;

    const res = await pool.query(
      `INSERT INTO public.master_vendor (
         kode_vendor, nama_vendor, kategori, nama_kontak, no_hp, email, alamat, kota,
         npwp, syarat_pembayaran,
         nama_bank, no_rekening, atas_nama_rekening,
         nama_npwp, alamat_faktur_pajak,
         tipe_ppn, default_pph, batas_hutang, mata_uang, tipe_vendor, akun_hutang_id,
         pic_list, catatan, status, is_active, created_by
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8,
         $9, $10,
         $11, $12, $13,
         $14, $15,
         $16, $17, $18, $19, $20, $21,
         $22::jsonb, $23, $24, $25, $26
       )
       RETURNING *`,
      [
        kode,
        payload.nama_vendor.trim(),
        payload.kategori?.trim() || null,
        payload.nama_kontak?.trim() || null,
        payload.no_hp?.trim() || null,
        payload.email?.trim() || null,
        payload.alamat?.trim() || null,
        payload.kota?.trim() || null,
        payload.npwp?.trim() || null,
        payload.syarat_pembayaran?.trim() || null,
        payload.nama_bank?.trim() || null,
        payload.no_rekening?.trim() || null,
        payload.atas_nama_rekening?.trim() || null,
        payload.nama_npwp?.trim() || null,
        payload.alamat_faktur_pajak?.trim() || null,
        payload.tipe_ppn?.trim() || null,
        payload.default_pph?.trim() || null,
        batasHutang,
        payload.mata_uang?.trim() || 'IDR',
        payload.tipe_vendor?.trim() || null,
        akunHutangId,
        picJson,
        payload.catatan?.trim() || null,
        status,
        is_active,
        createdBy,
      ]
    );
    return res.rows[0];
  }

  async update(id: number, payload: VendorPayload) {
    const { status, is_active } = normalizeStatus(payload.status, payload.is_active);
    const picJson = JSON.stringify(normalizePicList(payload.pic_list));
    const batasHutang = Number(payload.batas_hutang || 0) || 0;
    const akunHutangId = payload.akun_hutang_id ? Number(payload.akun_hutang_id) : null;

    const res = await pool.query(
      `UPDATE public.master_vendor
       SET kode_vendor = COALESCE(NULLIF($1, ''), kode_vendor),
           nama_vendor = $2,
           kategori = $3,
           nama_kontak = $4,
           no_hp = $5,
           email = $6,
           alamat = $7,
           kota = $8,
           npwp = $9,
           syarat_pembayaran = $10,
           nama_bank = $11,
           no_rekening = $12,
           atas_nama_rekening = $13,
           nama_npwp = $14,
           alamat_faktur_pajak = $15,
           tipe_ppn = $16,
           default_pph = $17,
           batas_hutang = $18,
           mata_uang = $19,
           tipe_vendor = $20,
           akun_hutang_id = $21,
           pic_list = $22::jsonb,
           catatan = $23,
           status = $24,
           is_active = $25,
           updated_at = NOW()
       WHERE id = $26
       RETURNING *`,
      [
        payload.kode_vendor?.trim() || '',
        payload.nama_vendor.trim(),
        payload.kategori?.trim() || null,
        payload.nama_kontak?.trim() || null,
        payload.no_hp?.trim() || null,
        payload.email?.trim() || null,
        payload.alamat?.trim() || null,
        payload.kota?.trim() || null,
        payload.npwp?.trim() || null,
        payload.syarat_pembayaran?.trim() || null,
        payload.nama_bank?.trim() || null,
        payload.no_rekening?.trim() || null,
        payload.atas_nama_rekening?.trim() || null,
        payload.nama_npwp?.trim() || null,
        payload.alamat_faktur_pajak?.trim() || null,
        payload.tipe_ppn?.trim() || null,
        payload.default_pph?.trim() || null,
        batasHutang,
        payload.mata_uang?.trim() || 'IDR',
        payload.tipe_vendor?.trim() || null,
        akunHutangId,
        picJson,
        payload.catatan?.trim() || null,
        status,
        is_active,
        id,
      ]
    );
    return res.rows[0] || null;
  }

  async deactivate(id: number) {
    const res = await pool.query(
      `UPDATE public.master_vendor
       SET is_active = false, status = 'NON-AKTIF', updated_at = NOW()
       WHERE id = $1
       RETURNING id, nama_vendor`,
      [id]
    );
    return res.rows[0] || null;
  }
}
