import pool from '@/lib/db';
import type { PoolClient } from 'pg';

const APPROVER_ROLES = new Set([
  'SUPER_ADMIN',
  'GEMBALA_SIDANG',
  'MAJELIS',
  'KETUA_SATELIT',
  'WAKIL_KETUA_SATELIT',
  'BENDAHARA_PUSAT',
  'SEKRETARIS_PUSAT',
]);

export function canApproveInventaris(caller: { is_super_admin?: boolean; role_name?: string }): boolean {
  if (caller.is_super_admin) return true;
  const normalized = (caller.role_name || '').trim().toUpperCase().replace(/\s+/g, '_');
  return APPROVER_ROLES.has(normalized);
}

export interface WorkflowFilterParams {
  search?: string;
  satelit_id?: string;
  status?: string;
  jenis?: string;
  mode?: string;
  limit?: number;
  offset?: number;
}

export interface WorkflowDecisionResult {
  ok: boolean;
  httpStatus: number;
  message: string;
}

export class InventarisWorkflowRepository {
  private async logAudit(
    client: PoolClient,
    barangId: number,
    userId: number,
    roleId: number | undefined | null,
    satelitId: number | undefined | null,
    keterangan: string
  ) {
    try {
      await client.query(
        `INSERT INTO inventaris_audit_log (barang_id, aksi, user_id, role_id, satelit_id, keterangan)
         VALUES ($1, 'UPDATE'::audit_action, $2, $3, $4, $5)`,
        [barangId, userId, roleId || null, satelitId || 1, keterangan]
      );
    } catch (err) {
      console.error('[InventarisWorkflowRepository] audit log error (ignored):', err);
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 1. MUTASI ASET
  // ═══════════════════════════════════════════════════════════

  async getMutasiList(params: WorkflowFilterParams) {
    const { search, satelit_id, status, limit = 15, offset = 0 } = params;
    const conditions: string[] = ['b.is_deleted = false'];
    const values: any[] = [];
    let idx = 1;

    if (search) {
      conditions.push(`(b.nama ILIKE $${idx} OR b.kode_barang ILIKE $${idx} OR COALESCE(b.no_seri, '') ILIKE $${idx} OR COALESCE(mb.alasan, '') ILIKE $${idx})`);
      values.push(`%${search}%`);
      idx++;
    }
    if (satelit_id) {
      conditions.push(`(mb.dari_satelit_id = $${idx} OR mb.ke_satelit_id = $${idx})`);
      values.push(parseInt(satelit_id, 10));
      idx++;
    }
    if (status) {
      conditions.push(`mb.status = $${idx++}`);
      values.push(status);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const baseJoins = `
      FROM mutasi_barang mb
      JOIN barang b ON mb.barang_id = b.id
      LEFT JOIN master_kategori_barang mk ON b.kategori_id = mk.id
      LEFT JOIN satelit s_dari ON mb.dari_satelit_id = s_dari.id
      LEFT JOIN satelit s_ke ON mb.ke_satelit_id = s_ke.id
      LEFT JOIN master_sublokasi ms_dari ON mb.dari_sublokasi_id = ms_dari.id
      LEFT JOIN master_sublokasi ms_ke ON mb.ke_sublokasi_id = ms_ke.id
      LEFT JOIN pengguna p_cat ON mb.dicatat_oleh = p_cat.id
      LEFT JOIN jemaat j_cat ON p_cat.jemaat_id = j_cat.id
      LEFT JOIN pengguna p_app ON mb.disetujui_oleh = p_app.id
      LEFT JOIN jemaat j_app ON p_app.jemaat_id = j_app.id
    `;

    const [countRes, pendingRes, dataRes] = await Promise.all([
      pool.query(`SELECT COUNT(*) AS total ${baseJoins} ${where}`, values),
      pool.query(
        `SELECT COUNT(*) AS total FROM mutasi_barang mb JOIN barang b ON mb.barang_id = b.id
         WHERE b.is_deleted = false AND mb.status = 'Menunggu'${satelit_id ? ' AND (mb.dari_satelit_id = $1 OR mb.ke_satelit_id = $1)' : ''}`,
        satelit_id ? [parseInt(satelit_id, 10)] : []
      ),
      pool.query(
        `SELECT mb.*,
          b.kode_barang, b.nama AS nama_barang, b.merk, b.no_seri, b.kondisi,
          mk.nama AS nama_kategori,
          s_dari.nama_satelit AS nama_satelit_asal,
          s_ke.nama_satelit AS nama_satelit_tujuan,
          ms_dari.nama AS nama_ruangan_asal,
          ms_ke.nama AS nama_ruangan_tujuan,
          COALESCE(j_cat.nama_lengkap, p_cat.username, p_cat.email, 'Petugas') AS dicatat_oleh_nama,
          COALESCE(j_app.nama_lengkap, p_app.username, p_app.email) AS disetujui_oleh_nama
        ${baseJoins} ${where}
        ORDER BY CASE WHEN mb.status = 'Menunggu' THEN 0 ELSE 1 END, mb.tanggal_mutasi DESC, mb.id DESC
        LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
    ]);

    return {
      data: dataRes.rows,
      total: parseInt(countRes.rows[0].total, 10),
      pendingCount: parseInt(pendingRes.rows[0].total, 10),
    };
  }

  async createMutasiBatch(params: {
    barang_ids: number[];
    ke_satelit_id: number;
    ke_sublokasi_id?: number | null;
    tanggal_mutasi?: string | null;
    alasan?: string | null;
    dicatat_oleh: number;
    role_id?: number;
  }): Promise<number[]> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const createdIds: number[] = [];

      for (const barangId of params.barang_ids) {
        const barangRes = await client.query(
          `SELECT id, nama, status, lokasi_satelit_id, lokasi_sublokasi_id
           FROM barang WHERE id = $1 AND is_deleted = false FOR UPDATE`,
          [barangId]
        );
        if (barangRes.rows.length === 0) {
          throw new Error(`Barang ID ${barangId} tidak ditemukan`);
        }
        const b = barangRes.rows[0];
        if (b.status === 'Disposed') {
          throw new Error(`Barang "${b.nama}" sudah di-disposal`);
        }

        const insertRes = await client.query(
          `INSERT INTO mutasi_barang (
            barang_id, dari_satelit_id, dari_sublokasi_id, ke_satelit_id, ke_sublokasi_id,
            tanggal_mutasi, alasan, status, dicatat_oleh, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5,
            COALESCE($6::date, CURRENT_DATE), $7, 'Menunggu', $8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          ) RETURNING id`,
          [
            barangId,
            b.lokasi_satelit_id,
            b.lokasi_sublokasi_id,
            params.ke_satelit_id,
            params.ke_sublokasi_id || null,
            params.tanggal_mutasi || null,
            params.alasan?.trim() || null,
            params.dicatat_oleh,
          ]
        );
        createdIds.push(insertRes.rows[0].id);
      }

      await client.query('COMMIT');
      return createdIds;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async decideMutasi(
    mutasiId: number,
    params: { action: 'approve' | 'reject'; user_id: number; role_id?: number; catatan_approval?: string | null }
  ): Promise<WorkflowDecisionResult> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(`SELECT * FROM mutasi_barang WHERE id = $1 FOR UPDATE`, [mutasiId]);
      if (res.rows.length === 0) {
        await client.query('ROLLBACK');
        return { ok: false, httpStatus: 404, message: 'Pengajuan mutasi tidak ditemukan' };
      }
      const row = res.rows[0];
      if (row.status !== 'Menunggu') {
        await client.query('ROLLBACK');
        return { ok: false, httpStatus: 409, message: `Pengajuan sudah berstatus ${row.status}` };
      }

      if (params.action === 'approve') {
        const bRes = await client.query(
          `SELECT id, status FROM barang WHERE id = $1 AND is_deleted = false FOR UPDATE`,
          [row.barang_id]
        );
        if (bRes.rows.length === 0 || bRes.rows[0].status === 'Disposed') {
          await client.query('ROLLBACK');
          return { ok: false, httpStatus: 409, message: 'Barang sudah tidak aktif / disposed' };
        }

        await client.query(
          `UPDATE mutasi_barang
           SET status = 'Selesai', disetujui_oleh = $1, catatan_approval = $2, updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [params.user_id, params.catatan_approval?.trim() || null, mutasiId]
        );
        await client.query(
          `UPDATE barang
           SET lokasi_satelit_id = $1, lokasi_sublokasi_id = $2, updated_by = $3, updated_at = CURRENT_TIMESTAMP
           WHERE id = $4`,
          [row.ke_satelit_id, row.ke_sublokasi_id || null, params.user_id, row.barang_id]
        );
        await this.logAudit(
          client,
          row.barang_id,
          params.user_id,
          params.role_id,
          row.ke_satelit_id,
          `Mutasi disetujui (ID #${mutasiId}). Alasan: ${row.alasan || '-'}`
        );
      } else {
        await client.query(
          `UPDATE mutasi_barang
           SET status = 'Ditolak', disetujui_oleh = $1, catatan_approval = $2, updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [params.user_id, params.catatan_approval?.trim() || null, mutasiId]
        );
      }

      await client.query('COMMIT');
      return {
        ok: true,
        httpStatus: 200,
        message: params.action === 'approve' ? 'Mutasi disetujui dan lokasi aset diperbarui' : 'Pengajuan mutasi ditolak',
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 2. DISPOSAL ASET
  // ═══════════════════════════════════════════════════════════

  async getDisposeList(params: WorkflowFilterParams) {
    const { search, satelit_id, status, limit = 15, offset = 0 } = params;
    const conditions: string[] = ['b.is_deleted = false'];
    const values: any[] = [];
    let idx = 1;

    if (search) {
      conditions.push(`(b.nama ILIKE $${idx} OR b.kode_barang ILIKE $${idx} OR COALESCE(db.alasan, '') ILIKE $${idx} OR COALESCE(db.penerima, '') ILIKE $${idx})`);
      values.push(`%${search}%`);
      idx++;
    }
    if (satelit_id) {
      conditions.push(`b.lokasi_satelit_id = $${idx++}`);
      values.push(parseInt(satelit_id, 10));
    }
    if (status) {
      conditions.push(`db.status = $${idx++}`);
      values.push(status);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const baseJoins = `
      FROM dispose_barang db
      JOIN barang b ON db.barang_id = b.id
      LEFT JOIN master_kategori_barang mk ON b.kategori_id = mk.id
      LEFT JOIN satelit s ON b.lokasi_satelit_id = s.id
      LEFT JOIN master_sublokasi ms ON b.lokasi_sublokasi_id = ms.id
      LEFT JOIN pengguna p_cat ON db.dicatat_oleh = p_cat.id
      LEFT JOIN jemaat j_cat ON p_cat.jemaat_id = j_cat.id
      LEFT JOIN pengguna p_app ON db.disetujui_oleh = p_app.id
      LEFT JOIN jemaat j_app ON p_app.jemaat_id = j_app.id
    `;

    const [countRes, pendingRes, dataRes] = await Promise.all([
      pool.query(`SELECT COUNT(*) AS total ${baseJoins} ${where}`, values),
      pool.query(
        `SELECT COUNT(*) AS total FROM dispose_barang db JOIN barang b ON db.barang_id = b.id
         WHERE b.is_deleted = false AND db.status = 'Menunggu'${satelit_id ? ' AND b.lokasi_satelit_id = $1' : ''}`,
        satelit_id ? [parseInt(satelit_id, 10)] : []
      ),
      pool.query(
        `SELECT db.*,
          b.kode_barang, b.nama AS nama_barang, b.merk, b.no_seri, b.kondisi, b.nilai_perolehan,
          mk.nama AS nama_kategori,
          s.nama_satelit,
          ms.nama AS nama_sublokasi,
          COALESCE(j_cat.nama_lengkap, p_cat.username, p_cat.email, 'Petugas') AS dicatat_oleh_nama,
          COALESCE(j_app.nama_lengkap, p_app.username, p_app.email) AS disetujui_oleh_nama
        ${baseJoins} ${where}
        ORDER BY CASE WHEN db.status = 'Menunggu' THEN 0 ELSE 1 END, db.tanggal_dispose DESC, db.id DESC
        LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
    ]);

    return {
      data: dataRes.rows,
      total: parseInt(countRes.rows[0].total, 10),
      pendingCount: parseInt(pendingRes.rows[0].total, 10),
    };
  }

  async createDisposeBatch(params: {
    barang_ids: number[];
    tanggal_dispose?: string | null;
    metode_dispose: string;
    alasan: string;
    nilai_sisa?: number | null;
    penerima?: string | null;
    foto_bukti?: string | null;
    dicatat_oleh: number;
  }): Promise<number[]> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const createdIds: number[] = [];

      for (const barangId of params.barang_ids) {
        const barangRes = await client.query(
          `SELECT id, nama, status FROM barang WHERE id = $1 AND is_deleted = false FOR UPDATE`,
          [barangId]
        );
        if (barangRes.rows.length === 0) {
          throw new Error(`Barang ID ${barangId} tidak ditemukan`);
        }
        const b = barangRes.rows[0];
        if (b.status === 'Disposed') {
          throw new Error(`Barang "${b.nama}" sudah berstatus Disposed`);
        }

        const insertRes = await client.query(
          `INSERT INTO dispose_barang (
            barang_id, tanggal_dispose, alasan, metode_dispose, nilai_sisa, penerima,
            foto_bukti, dicatat_oleh, status, created_at, updated_at
          ) VALUES (
            $1, COALESCE($2::date, CURRENT_DATE), $3, $4, $5, $6,
            $7, $8, 'Menunggu', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          ) RETURNING id`,
          [
            barangId,
            params.tanggal_dispose || null,
            params.alasan.trim(),
            params.metode_dispose.trim(),
            params.nilai_sisa ?? 0,
            params.penerima?.trim() || null,
            params.foto_bukti?.trim() || null,
            params.dicatat_oleh,
          ]
        );
        createdIds.push(insertRes.rows[0].id);
      }

      await client.query('COMMIT');
      return createdIds;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async decideDispose(
    disposeId: number,
    params: { action: 'approve' | 'reject'; user_id: number; role_id?: number; catatan_approval?: string | null }
  ): Promise<WorkflowDecisionResult> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(`SELECT * FROM dispose_barang WHERE id = $1 FOR UPDATE`, [disposeId]);
      if (res.rows.length === 0) {
        await client.query('ROLLBACK');
        return { ok: false, httpStatus: 404, message: 'Pengajuan disposal tidak ditemukan' };
      }
      const row = res.rows[0];
      if (row.status !== 'Menunggu') {
        await client.query('ROLLBACK');
        return { ok: false, httpStatus: 409, message: `Pengajuan sudah berstatus ${row.status}` };
      }

      if (params.action === 'approve') {
        const bRes = await client.query(
          `SELECT id, lokasi_satelit_id, status FROM barang WHERE id = $1 AND is_deleted = false FOR UPDATE`,
          [row.barang_id]
        );
        if (bRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return { ok: false, httpStatus: 404, message: 'Barang tidak ditemukan' };
        }
        if (bRes.rows[0].status === 'Dipinjam') {
          await client.query('ROLLBACK');
          return { ok: false, httpStatus: 409, message: 'Barang sedang dipinjam — selesaikan pengembalian terlebih dahulu' };
        }

        await client.query(
          `UPDATE dispose_barang
           SET status = 'Selesai', disetujui_oleh = $1, catatan_approval = $2, updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [params.user_id, params.catatan_approval?.trim() || null, disposeId]
        );
        await client.query(
          `UPDATE barang SET status = 'Disposed', updated_by = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [params.user_id, row.barang_id]
        );
        await this.logAudit(
          client,
          row.barang_id,
          params.user_id,
          params.role_id,
          bRes.rows[0].lokasi_satelit_id,
          `Disposal disetujui (${row.metode_dispose}, ID #${disposeId}). Alasan: ${row.alasan || '-'}`
        );
      } else {
        await client.query(
          `UPDATE dispose_barang
           SET status = 'Ditolak', disetujui_oleh = $1, catatan_approval = $2, updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [params.user_id, params.catatan_approval?.trim() || null, disposeId]
        );
      }

      await client.query('COMMIT');
      return {
        ok: true,
        httpStatus: 200,
        message: params.action === 'approve' ? 'Disposal disetujui dan status aset diubah menjadi Disposed' : 'Pengajuan disposal ditolak',
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 3. PEMINJAMAN & PENGEMBALIAN ASET
  // ═══════════════════════════════════════════════════════════

  async getPeminjamanList(params: WorkflowFilterParams) {
    const { search, satelit_id, status, mode, limit = 15, offset = 0 } = params;
    const conditions: string[] = ['b.is_deleted = false'];
    const values: any[] = [];
    let idx = 1;

    if (search) {
      conditions.push(`(
        b.nama ILIKE $${idx}
        OR b.kode_barang ILIKE $${idx}
        OR COALESCE(j_pjm.nama_lengkap, '') ILIKE $${idx}
        OR COALESCE(pb.peminjam_nama_lain, '') ILIKE $${idx}
        OR COALESCE(s_pjm.nama_satelit, '') ILIKE $${idx}
      )`);
      values.push(`%${search}%`);
      idx++;
    }
    if (satelit_id) {
      conditions.push(`(b.lokasi_satelit_id = $${idx} OR pb.peminjam_satelit_id = $${idx})`);
      values.push(parseInt(satelit_id, 10));
      idx++;
    }
    if (mode === 'pengembalian') {
      conditions.push(`pb.status IN ('Dipinjam', 'Dikembalikan')`);
    }
    if (status) {
      conditions.push(`pb.status = $${idx++}`);
      values.push(status);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const baseJoins = `
      FROM peminjaman_barang pb
      JOIN barang b ON pb.barang_id = b.id
      LEFT JOIN master_kategori_barang mk ON b.kategori_id = mk.id
      LEFT JOIN satelit s_brg ON b.lokasi_satelit_id = s_brg.id
      LEFT JOIN jemaat j_pjm ON pb.peminjam_jemaat_id = j_pjm.id
      LEFT JOIN satelit s_pjm ON pb.peminjam_satelit_id = s_pjm.id
      LEFT JOIN pengguna p_cat ON pb.dicatat_oleh = p_cat.id
      LEFT JOIN jemaat j_cat ON p_cat.jemaat_id = j_cat.id
      LEFT JOIN pengguna p_app ON pb.disetujui_oleh = p_app.id
      LEFT JOIN jemaat j_app ON p_app.jemaat_id = j_app.id
    `;

    const satFilterSql = satelit_id ? ' AND (b.lokasi_satelit_id = $1 OR pb.peminjam_satelit_id = $1)' : '';
    const satParams = satelit_id ? [parseInt(satelit_id, 10)] : [];

    const [countRes, pendingRes, activeRes, dataRes] = await Promise.all([
      pool.query(`SELECT COUNT(*) AS total ${baseJoins} ${where}`, values),
      pool.query(
        `SELECT COUNT(*) AS total FROM peminjaman_barang pb JOIN barang b ON pb.barang_id = b.id
         WHERE b.is_deleted = false AND pb.status = 'Menunggu'${satFilterSql}`,
        satParams
      ),
      pool.query(
        `SELECT COUNT(*) AS total FROM peminjaman_barang pb JOIN barang b ON pb.barang_id = b.id
         WHERE b.is_deleted = false AND pb.status = 'Dipinjam'${satFilterSql}`,
        satParams
      ),
      pool.query(
        `SELECT pb.*,
          b.kode_barang, b.nama AS nama_barang, b.merk, b.kondisi,
          mk.nama AS nama_kategori,
          s_brg.nama_satelit AS nama_satelit_barang,
          COALESCE(j_pjm.nama_lengkap, pb.peminjam_nama_lain, s_pjm.nama_satelit, 'Tidak Diketahui') AS peminjam_nama,
          COALESCE(j_cat.nama_lengkap, p_cat.username, p_cat.email, 'Petugas') AS dicatat_oleh_nama,
          COALESCE(j_app.nama_lengkap, p_app.username, p_app.email) AS disetujui_oleh_nama
        ${baseJoins} ${where}
        ORDER BY
          CASE WHEN pb.status = 'Menunggu' THEN 0 WHEN pb.status = 'Dipinjam' THEN 1 ELSE 2 END,
          pb.tanggal_pinjam DESC, pb.id DESC
        LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
    ]);

    return {
      data: dataRes.rows,
      total: parseInt(countRes.rows[0].total, 10),
      pendingCount: parseInt(pendingRes.rows[0].total, 10),
      activeLoanCount: parseInt(activeRes.rows[0].total, 10),
    };
  }

  async createPeminjamanBatch(params: {
    barang_ids: number[];
    peminjam_tipe: 'Jemaat' | 'Satelit' | 'Lain-lain';
    peminjam_satelit_id?: number | null;
    peminjam_jemaat_id?: number | null;
    peminjam_nama_lain?: string | null;
    tanggal_pinjam?: string | null;
    tanggal_rencana_kembali?: string | null;
    catatan?: string | null;
    dicatat_oleh: number;
  }): Promise<number[]> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const createdIds: number[] = [];

      for (const barangId of params.barang_ids) {
        const barangRes = await client.query(
          `SELECT id, nama, status FROM barang WHERE id = $1 AND is_deleted = false FOR UPDATE`,
          [barangId]
        );
        if (barangRes.rows.length === 0) {
          throw new Error(`Barang ID ${barangId} tidak ditemukan`);
        }
        const b = barangRes.rows[0];
        if (b.status !== 'Tersedia') {
          throw new Error(`Barang "${b.nama}" sedang berstatus ${b.status} dan tidak dapat dipinjam`);
        }

        const insertRes = await client.query(
          `INSERT INTO peminjaman_barang (
            barang_id, peminjam_tipe, peminjam_satelit_id, peminjam_jemaat_id, peminjam_nama_lain,
            tanggal_pinjam, tanggal_rencana_kembali, status, dicatat_oleh, catatan, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5,
            COALESCE($6::date, CURRENT_DATE), $7::date, 'Menunggu', $8, $9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          ) RETURNING id`,
          [
            barangId,
            params.peminjam_tipe,
            params.peminjam_satelit_id || null,
            params.peminjam_jemaat_id || null,
            params.peminjam_nama_lain?.trim() || null,
            params.tanggal_pinjam || null,
            params.tanggal_rencana_kembali || null,
            params.dicatat_oleh,
            params.catatan?.trim() || null,
          ]
        );
        createdIds.push(insertRes.rows[0].id);
      }

      await client.query('COMMIT');
      return createdIds;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async decidePeminjaman(
    peminjamanId: number,
    params: { action: 'approve' | 'reject'; user_id: number; role_id?: number; catatan_approval?: string | null }
  ): Promise<WorkflowDecisionResult> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(`SELECT * FROM peminjaman_barang WHERE id = $1 FOR UPDATE`, [peminjamanId]);
      if (res.rows.length === 0) {
        await client.query('ROLLBACK');
        return { ok: false, httpStatus: 404, message: 'Pengajuan peminjaman tidak ditemukan' };
      }
      const row = res.rows[0];
      if (row.status !== 'Menunggu') {
        await client.query('ROLLBACK');
        return { ok: false, httpStatus: 409, message: `Pengajuan sudah berstatus ${row.status}` };
      }

      if (params.action === 'approve') {
        const bRes = await client.query(
          `SELECT id, nama, status, lokasi_satelit_id FROM barang WHERE id = $1 AND is_deleted = false FOR UPDATE`,
          [row.barang_id]
        );
        if (bRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return { ok: false, httpStatus: 404, message: 'Barang tidak ditemukan' };
        }
        if (bRes.rows[0].status !== 'Tersedia') {
          await client.query('ROLLBACK');
          return { ok: false, httpStatus: 409, message: `Barang "${bRes.rows[0].nama}" sedang ${bRes.rows[0].status}` };
        }

        const extraNote = params.catatan_approval?.trim();
        await client.query(
          `UPDATE peminjaman_barang
           SET status = 'Dipinjam',
               disetujui_oleh = $1,
               catatan = CASE WHEN $2::text IS NOT NULL AND $2::text != '' THEN COALESCE(catatan || ' | Persetujuan: ' || $2::text, $2::text) ELSE catatan END,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [params.user_id, extraNote || null, peminjamanId]
        );
        await client.query(
          `UPDATE barang SET status = 'Dipinjam', updated_by = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [params.user_id, row.barang_id]
        );
        await this.logAudit(
          client,
          row.barang_id,
          params.user_id,
          params.role_id,
          bRes.rows[0].lokasi_satelit_id,
          `Peminjaman disetujui (ID #${peminjamanId}, tipe: ${row.peminjam_tipe})`
        );
      } else {
        const rejectNote = params.catatan_approval?.trim();
        await client.query(
          `UPDATE peminjaman_barang
           SET status = 'Ditolak',
               disetujui_oleh = $1,
               catatan = CASE WHEN $2::text IS NOT NULL AND $2::text != '' THEN COALESCE(catatan || ' | Ditolak: ' || $2::text, 'Ditolak: ' || $2::text) ELSE catatan END,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [params.user_id, rejectNote || null, peminjamanId]
        );
      }

      await client.query('COMMIT');
      return {
        ok: true,
        httpStatus: 200,
        message: params.action === 'approve' ? 'Peminjaman disetujui dan status aset berubah menjadi Dipinjam' : 'Pengajuan peminjaman ditolak',
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async kembalikanPeminjaman(
    peminjamanId: number,
    params: { user_id: number; role_id?: number; kondisi_kembali?: string | null; catatan_kembali?: string | null }
  ): Promise<WorkflowDecisionResult> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(`SELECT * FROM peminjaman_barang WHERE id = $1 FOR UPDATE`, [peminjamanId]);
      if (res.rows.length === 0) {
        await client.query('ROLLBACK');
        return { ok: false, httpStatus: 404, message: 'Data peminjaman tidak ditemukan' };
      }
      const row = res.rows[0];
      if (row.status !== 'Dipinjam') {
        await client.query('ROLLBACK');
        return { ok: false, httpStatus: 409, message: `Status peminjaman saat ini ${row.status}, tidak dapat dikembalikan` };
      }

      await client.query(
        `UPDATE peminjaman_barang
         SET status = 'Dikembalikan',
             tanggal_kembali_aktual = CURRENT_DATE,
             catatan = CASE WHEN $1::text IS NOT NULL AND $1::text != '' THEN COALESCE(catatan || ' | Pengembalian: ' || $1::text, 'Pengembalian: ' || $1::text) ELSE catatan END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [params.catatan_kembali?.trim() || null, peminjamanId]
      );

      const validKondisi = ['Baik', 'Rusak Ringan', 'Rusak Berat'];
      const nextKondisi = params.kondisi_kembali && validKondisi.includes(params.kondisi_kembali) ? params.kondisi_kembali : null;

      await client.query(
        `UPDATE barang
         SET status = 'Tersedia',
             kondisi = COALESCE($1, kondisi),
             updated_by = $2,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $3`,
        [nextKondisi, params.user_id, row.barang_id]
      );

      const bRes = await client.query(`SELECT lokasi_satelit_id FROM barang WHERE id = $1`, [row.barang_id]);
      await this.logAudit(
        client,
        row.barang_id,
        params.user_id,
        params.role_id,
        bRes.rows[0]?.lokasi_satelit_id,
        `Barang dikembalikan (Peminjaman #${peminjamanId})${nextKondisi ? `, kondisi: ${nextKondisi}` : ''}`
      );

      await client.query('COMMIT');
      return { ok: true, httpStatus: 200, message: 'Pengembalian aset berhasil dicatat' };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 4. MAINTENANCE ASET
  // ═══════════════════════════════════════════════════════════

  async getMaintenanceList(params: WorkflowFilterParams) {
    const { search, satelit_id, jenis, status, limit = 15, offset = 0 } = params;
    const conditions: string[] = ['b.is_deleted = false'];
    const values: any[] = [];
    let idx = 1;

    if (search) {
      conditions.push(`(
        b.nama ILIKE $${idx}
        OR b.kode_barang ILIKE $${idx}
        OR COALESCE(mt.vendor_teknisi, '') ILIKE $${idx}
        OR COALESCE(mt.deskripsi_masalah, '') ILIKE $${idx}
      )`);
      values.push(`%${search}%`);
      idx++;
    }
    if (satelit_id) {
      conditions.push(`b.lokasi_satelit_id = $${idx++}`);
      values.push(parseInt(satelit_id, 10));
    }
    if (jenis) {
      conditions.push(`mt.jenis_maintenance = $${idx++}`);
      values.push(jenis);
    }
    if (status) {
      conditions.push(`mt.status = $${idx++}`);
      values.push(status);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const baseJoins = `
      FROM maintenance_barang mt
      JOIN barang b ON mt.barang_id = b.id
      LEFT JOIN master_kategori_barang mk ON b.kategori_id = mk.id
      LEFT JOIN satelit s ON b.lokasi_satelit_id = s.id
      LEFT JOIN master_sublokasi ms ON b.lokasi_sublokasi_id = ms.id
      LEFT JOIN pengguna p_cat ON mt.dicatat_oleh = p_cat.id
      LEFT JOIN jemaat j_cat ON p_cat.jemaat_id = j_cat.id
      LEFT JOIN pengguna p_app ON mt.disetujui_oleh = p_app.id
      LEFT JOIN jemaat j_app ON p_app.jemaat_id = j_app.id
    `;

    const satSql = satelit_id ? ' AND b.lokasi_satelit_id = $1' : '';
    const satParams = satelit_id ? [parseInt(satelit_id, 10)] : [];

    const [countRes, pendingRes, processRes, dataRes] = await Promise.all([
      pool.query(`SELECT COUNT(*) AS total ${baseJoins} ${where}`, values),
      pool.query(
        `SELECT COUNT(*) AS total FROM maintenance_barang mt JOIN barang b ON mt.barang_id = b.id
         WHERE b.is_deleted = false AND mt.status = 'Menunggu'${satSql}`,
        satParams
      ),
      pool.query(
        `SELECT COUNT(*) AS total FROM maintenance_barang mt JOIN barang b ON mt.barang_id = b.id
         WHERE b.is_deleted = false AND mt.status = 'Diproses'${satSql}`,
        satParams
      ),
      pool.query(
        `SELECT mt.*,
          b.kode_barang, b.nama AS nama_barang, b.merk, b.no_seri, b.kondisi,
          mk.nama AS nama_kategori,
          s.nama_satelit,
          ms.nama AS nama_sublokasi,
          COALESCE(j_cat.nama_lengkap, p_cat.username, p_cat.email, 'Petugas') AS dicatat_oleh_nama,
          COALESCE(j_app.nama_lengkap, p_app.username, p_app.email) AS disetujui_oleh_nama
        ${baseJoins} ${where}
        ORDER BY
          CASE WHEN mt.status = 'Menunggu' THEN 0 WHEN mt.status = 'Diproses' THEN 1 ELSE 2 END,
          mt.tanggal_pengajuan DESC, mt.id DESC
        LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
    ]);

    return {
      data: dataRes.rows,
      total: parseInt(countRes.rows[0].total, 10),
      pendingCount: parseInt(pendingRes.rows[0].total, 10),
      inProgressCount: parseInt(processRes.rows[0].total, 10),
    };
  }

  async createMaintenance(params: {
    barang_id: number;
    jenis_maintenance: 'Rutin' | 'Tidak Rutin' | 'Kendaraan';
    jenis_pemeliharaan?: string | null;
    tanggal_mulai?: string | null;
    tanggal_selesai?: string | null;
    vendor_teknisi?: string | null;
    estimasi_biaya?: number;
    urgensi?: string | null;
    deskripsi_masalah?: string | null;
    rincian_aktivitas?: any[];
    detail_kendaraan?: Record<string, any>;
    foto_bukti?: string | null;
    status?: 'Draft' | 'Menunggu';
    dicatat_oleh: number;
  }): Promise<number> {
    const barangRes = await pool.query(
      `SELECT id, nama, status FROM barang WHERE id = $1 AND is_deleted = false`,
      [params.barang_id]
    );
    if (barangRes.rows.length === 0) {
      throw new Error('Barang tidak ditemukan');
    }
    if (barangRes.rows[0].status === 'Disposed') {
      throw new Error(`Barang "${barangRes.rows[0].nama}" sudah berstatus Disposed`);
    }

    const targetStatus = params.status === 'Draft' ? 'Draft' : 'Menunggu';

    const insertRes = await pool.query(
      `INSERT INTO maintenance_barang (
        barang_id, jenis_maintenance, jenis_pemeliharaan, tanggal_pengajuan, tanggal_mulai, tanggal_selesai,
        vendor_teknisi, estimasi_biaya, urgensi, deskripsi_masalah,
        rincian_aktivitas, detail_kendaraan, foto_bukti, status, dicatat_oleh
      ) VALUES (
        $1, $2, $3, CURRENT_DATE, $4::date, $5::date,
        $6, $7, $8, $9,
        $10::jsonb, $11::jsonb, $12, $13, $14
      ) RETURNING id`,
      [
        params.barang_id,
        params.jenis_maintenance,
        params.jenis_pemeliharaan?.trim() || null,
        params.tanggal_mulai || null,
        params.tanggal_selesai || null,
        params.vendor_teknisi?.trim() || null,
        params.estimasi_biaya ?? 0,
        params.urgensi?.trim() || null,
        params.deskripsi_masalah?.trim() || null,
        JSON.stringify(params.rincian_aktivitas || []),
        JSON.stringify(params.detail_kendaraan || {}),
        params.foto_bukti?.trim() || null,
        targetStatus,
        params.dicatat_oleh,
      ]
    );
    return insertRes.rows[0].id;
  }

  async updateMaintenance(
    id: number,
    params: {
      barang_id: number;
      jenis_maintenance: 'Rutin' | 'Tidak Rutin' | 'Kendaraan';
      jenis_pemeliharaan?: string | null;
      tanggal_mulai?: string | null;
      tanggal_selesai?: string | null;
      vendor_teknisi?: string | null;
      estimasi_biaya?: number;
      urgensi?: string | null;
      deskripsi_masalah?: string | null;
      rincian_aktivitas?: any[];
      detail_kendaraan?: Record<string, any>;
      foto_bukti?: string | null;
      status?: 'Draft' | 'Menunggu';
    }
  ): Promise<{ id: number; status: string } | null> {
    const existing = await pool.query(
      `SELECT id, status FROM maintenance_barang WHERE id = $1`,
      [id]
    );
    if (existing.rows.length === 0) return null;
    if (!['Draft', 'Menunggu'].includes(existing.rows[0].status)) {
      throw new Error(`Data maintenance berstatus "${existing.rows[0].status}" tidak bisa diedit lagi`);
    }

    const targetStatus = params.status === 'Draft' ? 'Draft' : 'Menunggu';
    const res = await pool.query(
      `UPDATE maintenance_barang
       SET barang_id = $1,
           jenis_maintenance = $2,
           jenis_pemeliharaan = $3,
           tanggal_mulai = $4::date,
           tanggal_selesai = $5::date,
           vendor_teknisi = $6,
           estimasi_biaya = $7,
           urgensi = $8,
           deskripsi_masalah = $9,
           rincian_aktivitas = $10::jsonb,
           detail_kendaraan = $11::jsonb,
           foto_bukti = COALESCE($12, foto_bukti),
           status = $13,
           updated_at = NOW()
       WHERE id = $14
       RETURNING id, status`,
      [
        params.barang_id,
        params.jenis_maintenance,
        params.jenis_pemeliharaan?.trim() || null,
        params.tanggal_mulai || null,
        params.tanggal_selesai || null,
        params.vendor_teknisi?.trim() || null,
        params.estimasi_biaya ?? 0,
        params.urgensi?.trim() || null,
        params.deskripsi_masalah?.trim() || null,
        JSON.stringify(params.rincian_aktivitas || []),
        JSON.stringify(params.detail_kendaraan || {}),
        params.foto_bukti?.trim() || null,
        targetStatus,
        id,
      ]
    );
    return res.rows[0] || null;
  }

  async deleteMaintenance(id: number): Promise<{ id: number; foto_bukti: string | null } | null> {
    const existing = await pool.query(
      `SELECT id, status, foto_bukti FROM maintenance_barang WHERE id = $1`,
      [id]
    );
    if (existing.rows.length === 0) return null;
    if (!['Draft', 'Menunggu'].includes(existing.rows[0].status)) {
      throw new Error(`Data maintenance berstatus "${existing.rows[0].status}" tidak bisa dihapus`);
    }
    await pool.query(`DELETE FROM maintenance_barang WHERE id = $1`, [id]);
    return { id, foto_bukti: existing.rows[0].foto_bukti || null };
  }

  async decideMaintenance(
    maintenanceId: number,
    params: {
      action: 'approve' | 'reject' | 'complete';
      user_id: number;
      role_id?: number;
      catatan_approval?: string | null;
      tanggal_selesai?: string | null;
      estimasi_biaya?: number | null;
    }
  ): Promise<WorkflowDecisionResult> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(`SELECT * FROM maintenance_barang WHERE id = $1 FOR UPDATE`, [maintenanceId]);
      if (res.rows.length === 0) {
        await client.query('ROLLBACK');
        return { ok: false, httpStatus: 404, message: 'Data maintenance tidak ditemukan' };
      }
      const row = res.rows[0];

      if (params.action === 'complete') {
        if (row.status !== 'Diproses') {
          await client.query('ROLLBACK');
          return { ok: false, httpStatus: 409, message: `Maintenance berstatus ${row.status}, hanya status Diproses yang dapat diselesaikan` };
        }
        await client.query(
          `UPDATE maintenance_barang
           SET status = 'Selesai',
               tanggal_selesai = COALESCE($1::date, tanggal_selesai, CURRENT_DATE),
               estimasi_biaya = COALESCE($2, estimasi_biaya),
               catatan_approval = COALESCE($3, catatan_approval),
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $4`,
          [
            params.tanggal_selesai || null,
            params.estimasi_biaya ?? null,
            params.catatan_approval?.trim() || null,
            maintenanceId,
          ]
        );
        await client.query(
          `UPDATE barang SET status = 'Tersedia', updated_by = $1, updated_at = CURRENT_TIMESTAMP
           WHERE id = $2 AND status = 'Maintenance'`,
          [params.user_id, row.barang_id]
        );
        const bRes = await client.query(`SELECT lokasi_satelit_id FROM barang WHERE id = $1`, [row.barang_id]);
        await this.logAudit(
          client,
          row.barang_id,
          params.user_id,
          params.role_id,
          bRes.rows[0]?.lokasi_satelit_id,
          `Maintenance selesai (${row.jenis_maintenance}, ID #${maintenanceId})`
        );
        await client.query('COMMIT');
        return { ok: true, httpStatus: 200, message: 'Maintenance ditandai selesai dan status aset kembali Tersedia' };
      }

      if (row.status !== 'Menunggu') {
        await client.query('ROLLBACK');
        return { ok: false, httpStatus: 409, message: `Pengajuan sudah berstatus ${row.status}` };
      }

      if (params.action === 'approve') {
        const bRes = await client.query(
          `SELECT id, status, lokasi_satelit_id FROM barang WHERE id = $1 AND is_deleted = false FOR UPDATE`,
          [row.barang_id]
        );
        if (bRes.rows.length === 0 || bRes.rows[0].status === 'Disposed') {
          await client.query('ROLLBACK');
          return { ok: false, httpStatus: 409, message: 'Barang tidak aktif / sudah disposed' };
        }
        if (bRes.rows[0].status === 'Dipinjam') {
          await client.query('ROLLBACK');
          return { ok: false, httpStatus: 409, message: 'Barang sedang dipinjam — kembalikan terlebih dahulu sebelum maintenance' };
        }

        await client.query(
          `UPDATE maintenance_barang
           SET status = 'Diproses', disetujui_oleh = $1, catatan_approval = $2, updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [params.user_id, params.catatan_approval?.trim() || null, maintenanceId]
        );
        await client.query(
          `UPDATE barang SET status = 'Maintenance', updated_by = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [params.user_id, row.barang_id]
        );
        await this.logAudit(
          client,
          row.barang_id,
          params.user_id,
          params.role_id,
          bRes.rows[0].lokasi_satelit_id,
          `Maintenance disetujui (${row.jenis_maintenance}, ID #${maintenanceId})`
        );
      } else {
        await client.query(
          `UPDATE maintenance_barang
           SET status = 'Ditolak', disetujui_oleh = $1, catatan_approval = $2, updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [params.user_id, params.catatan_approval?.trim() || null, maintenanceId]
        );
      }

      await client.query('COMMIT');
      return {
        ok: true,
        httpStatus: 200,
        message: params.action === 'approve' ? 'Pengajuan maintenance disetujui (status aset: Maintenance)' : 'Pengajuan maintenance ditolak',
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}
