import pool from '@/lib/db';

export interface VendorFilterParams {
  search?: string;
  activeOnly?: boolean;
}

export interface VendorPayload {
  kode_vendor?: string | null;
  nama_vendor: string;
  kategori?: string | null;
  no_hp?: string | null;
  email?: string | null;
  alamat?: string | null;
  nama_bank?: string | null;
  no_rekening?: string | null;
  atas_nama_rekening?: string | null;
  npwp?: string | null;
  is_active?: boolean;
}

export class VendorRepository {
  async list(params: VendorFilterParams = {}) {
    const conditions: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (params.activeOnly !== false) {
      conditions.push(`is_active = true`);
    }

    if (params.search && params.search.trim()) {
      conditions.push(
        `(nama_vendor ILIKE $${idx} OR kode_vendor ILIKE $${idx} OR COALESCE(kategori, '') ILIKE $${idx} OR COALESCE(no_hp, '') ILIKE $${idx})`
      );
      values.push(`%${params.search.trim()}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await pool.query(
      `SELECT id, kode_vendor, nama_vendor, kategori, no_hp, email, alamat,
              nama_bank, no_rekening, atas_nama_rekening, npwp, is_active, created_at
       FROM public.master_vendor
       ${where}
       ORDER BY is_active DESC, nama_vendor ASC`,
      values
    );
    return res.rows;
  }

  async create(payload: VendorPayload, createdBy: number) {
    let kode = payload.kode_vendor?.trim() || '';
    if (!kode) {
      const seqRes = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM public.master_vendor`
      );
      const nextNum = (seqRes.rows[0]?.cnt || 0) + 1;
      kode = `VND-${String(nextNum).padStart(4, '0')}`;
    }

    const res = await pool.query(
      `INSERT INTO public.master_vendor (
         kode_vendor, nama_vendor, kategori, no_hp, email, alamat,
         nama_bank, no_rekening, atas_nama_rekening, npwp, is_active, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, $11)
       RETURNING *`,
      [
        kode,
        payload.nama_vendor.trim(),
        payload.kategori?.trim() || null,
        payload.no_hp?.trim() || null,
        payload.email?.trim() || null,
        payload.alamat?.trim() || null,
        payload.nama_bank?.trim() || null,
        payload.no_rekening?.trim() || null,
        payload.atas_nama_rekening?.trim() || null,
        payload.npwp?.trim() || null,
        createdBy,
      ]
    );
    return res.rows[0];
  }

  async update(id: number, payload: VendorPayload) {
    const res = await pool.query(
      `UPDATE public.master_vendor
       SET kode_vendor = COALESCE(NULLIF($1, ''), kode_vendor),
           nama_vendor = $2,
           kategori = $3,
           no_hp = $4,
           email = $5,
           alamat = $6,
           nama_bank = $7,
           no_rekening = $8,
           atas_nama_rekening = $9,
           npwp = $10,
           is_active = COALESCE($11, is_active),
           updated_at = NOW()
       WHERE id = $12
       RETURNING *`,
      [
        payload.kode_vendor?.trim() || '',
        payload.nama_vendor.trim(),
        payload.kategori?.trim() || null,
        payload.no_hp?.trim() || null,
        payload.email?.trim() || null,
        payload.alamat?.trim() || null,
        payload.nama_bank?.trim() || null,
        payload.no_rekening?.trim() || null,
        payload.atas_nama_rekening?.trim() || null,
        payload.npwp?.trim() || null,
        typeof payload.is_active === 'boolean' ? payload.is_active : null,
        id,
      ]
    );
    return res.rows[0] || null;
  }

  async deactivate(id: number) {
    const res = await pool.query(
      `UPDATE public.master_vendor
       SET is_active = false, updated_at = NOW()
       WHERE id = $1
       RETURNING id, nama_vendor`,
      [id]
    );
    return res.rows[0] || null;
  }
}
