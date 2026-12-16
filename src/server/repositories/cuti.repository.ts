import pool from '@/lib/db';

export type CutiStatus = 'Menunggu' | 'Disetujui' | 'Ditolak';

export const JENIS_CUTI_OPTIONS = [
  'Cuti Tahunan',
  'Cuti Sakit',
  'Izin Khusus',
  'Cuti Melahirkan / Keluarga',
] as const;

export type JenisCuti = (typeof JENIS_CUTI_OPTIONS)[number];

export interface CutiFilterParams {
  search?: string;
  pegawai_id?: number;
  satelit_id?: number;
  status?: string;
  limit?: number;
  offset?: number;
}

export interface CutiRecord {
  id: number;
  pegawai_id: number;
  pegawai_kode: string;
  pegawai_nama: string;
  satelit_id: number | null;
  nama_satelit: string | null;
  nama_jabatan: string | null;
  nama_departemen: string | null;
  jenis_cuti: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  jumlah_hari: number;
  alasan: string;
  lampiran_url: string | null;
  status: CutiStatus;
  diajukan_oleh: number | null;
  diajukan_oleh_nama: string | null;
  disetujui_oleh: number | null;
  disetujui_oleh_nama: string | null;
  catatan_approval: string | null;
  created_at: string;
  updated_at: string;
}

export interface CallerPegawaiSummary {
  id: number;
  id_pegawai: string;
  nama_lengkap: string;
  satelit_id: number | null;
  nama_satelit: string | null;
  nama_jabatan: string | null;
  nama_departemen: string | null;
}

export interface CreateCutiParams {
  pegawai_id: number;
  jenis_cuti: JenisCuti;
  tanggal_mulai: string;
  tanggal_selesai: string;
  jumlah_hari: number;
  alasan: string;
  lampiran_url?: string | null;
  diajukan_oleh: number;
}

export interface CreateCutiResult {
  ok: boolean;
  httpStatus: number;
  message: string;
  data?: CutiRecord;
}

export interface DecideCutiResult {
  ok: boolean;
  httpStatus: number;
  message: string;
  data?: CutiRecord;
}

const CUTI_SELECT_FIELDS = `
  pc.id,
  pc.pegawai_id,
  p.id_pegawai AS pegawai_kode,
  p.nama_lengkap AS pegawai_nama,
  p.satelit_id,
  s.nama_satelit,
  jp.nama_jabatan,
  d.nama_departemen,
  pc.jenis_cuti,
  TO_CHAR(pc.tanggal_mulai, 'YYYY-MM-DD') AS tanggal_mulai,
  TO_CHAR(pc.tanggal_selesai, 'YYYY-MM-DD') AS tanggal_selesai,
  pc.jumlah_hari,
  pc.alasan,
  pc.lampiran_url,
  pc.status,
  pc.diajukan_oleh,
  COALESCE(j_pengaju.nama_lengkap, u_pengaju.username, u_pengaju.email, 'Pengguna') AS diajukan_oleh_nama,
  pc.disetujui_oleh,
  COALESCE(j_app.nama_lengkap, u_app.username, u_app.email) AS disetujui_oleh_nama,
  pc.catatan_approval,
  pc.created_at,
  pc.updated_at
`;

const CUTI_BASE_JOINS = `
  FROM public.pegawai_cuti pc
  JOIN public.pegawai p ON pc.pegawai_id = p.id
  LEFT JOIN public.satelit s ON p.satelit_id = s.id
  LEFT JOIN public.jabatan_pegawai_master jp ON p.jabatan_pegawai_id = jp.id
  LEFT JOIN public.departemen d ON p.departemen_id = d.id
  LEFT JOIN public.pengguna u_pengaju ON pc.diajukan_oleh = u_pengaju.id
  LEFT JOIN public.jemaat j_pengaju ON u_pengaju.jemaat_id = j_pengaju.id
  LEFT JOIN public.pengguna u_app ON pc.disetujui_oleh = u_app.id
  LEFT JOIN public.jemaat j_app ON u_app.jemaat_id = j_app.id
`;

export class CutiRepository {
  async findPegawaiByUser(
    userId: number,
    jemaatId?: number | null
  ): Promise<CallerPegawaiSummary | null> {
    const res = await pool.query<CallerPegawaiSummary>(
      `SELECT
         p.id,
         p.id_pegawai,
         p.nama_lengkap,
         p.satelit_id,
         s.nama_satelit,
         jp.nama_jabatan,
         d.nama_departemen
       FROM public.pegawai p
       LEFT JOIN public.satelit s ON s.id = p.satelit_id
       LEFT JOIN public.jabatan_pegawai_master jp ON jp.id = p.jabatan_pegawai_id
       LEFT JOIN public.departemen d ON d.id = p.departemen_id
       LEFT JOIN public.pengguna u ON u.id = $1
       WHERE UPPER(p.status_pegawai) = 'AKTIF'
         AND (
           p.user_id = $1
           OR ($2::int IS NOT NULL AND p.jemaat_id = $2::int)
           OR (u.jemaat_id IS NOT NULL AND p.jemaat_id = u.jemaat_id)
           OR (u.email IS NOT NULL AND u.email <> '' AND LOWER(p.email_pribadi) = LOWER(u.email))
           OR (u.no_hp IS NOT NULL AND u.no_hp <> '' AND p.no_hp = u.no_hp)
         )
       ORDER BY (p.user_id = $1) DESC, p.id ASC
       LIMIT 1`,
      [userId, jemaatId ?? null]
    );
    return res.rows[0] || null;
  }

  async findPegawaiById(pegawaiId: number): Promise<{
    id: number;
    id_pegawai: string;
    nama_lengkap: string;
    satelit_id: number | null;
    status_pegawai: string;
  } | null> {
    const res = await pool.query(
      `SELECT id, id_pegawai, nama_lengkap, satelit_id, status_pegawai
       FROM public.pegawai
       WHERE id = $1
       LIMIT 1`,
      [pegawaiId]
    );
    return res.rows[0] || null;
  }

  async getCutiList(params: CutiFilterParams): Promise<{
    data: CutiRecord[];
    total: number;
    pendingCount: number;
  }> {
    const { search, pegawai_id, satelit_id, status, limit = 12, offset = 0 } = params;

    const conditions: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (search) {
      conditions.push(
        `(p.nama_lengkap ILIKE $${idx} OR p.id_pegawai ILIKE $${idx} OR pc.jenis_cuti ILIKE $${idx} OR pc.alasan ILIKE $${idx})`
      );
      values.push(`%${search}%`);
      idx++;
    }

    if (pegawai_id) {
      conditions.push(`pc.pegawai_id = $${idx++}`);
      values.push(pegawai_id);
    }

    if (satelit_id) {
      conditions.push(`p.satelit_id = $${idx++}`);
      values.push(satelit_id);
    }

    if (status) {
      conditions.push(`pc.status = $${idx++}`);
      values.push(status);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    // Pending badge count respects pegawai/satelit scope but ignores active tab/status filter
    const pendingConditions: string[] = [`pc.status = 'Menunggu'`];
    const pendingValues: unknown[] = [];
    let pIdx = 1;

    if (pegawai_id) {
      pendingConditions.push(`pc.pegawai_id = $${pIdx++}`);
      pendingValues.push(pegawai_id);
    }
    if (satelit_id) {
      pendingConditions.push(`p.satelit_id = $${pIdx++}`);
      pendingValues.push(satelit_id);
    }

    const pendingWhere = `WHERE ${pendingConditions.join(' AND ')}`;

    const [countRes, pendingRes, dataRes] = await Promise.all([
      pool.query<{ total: string }>(
        `SELECT COUNT(*) AS total ${CUTI_BASE_JOINS} ${where}`,
        values
      ),
      pool.query<{ total: string }>(
        `SELECT COUNT(*) AS total
         FROM public.pegawai_cuti pc
         JOIN public.pegawai p ON pc.pegawai_id = p.id
         ${pendingWhere}`,
        pendingValues
      ),
      pool.query<CutiRecord>(
        `SELECT ${CUTI_SELECT_FIELDS}
         ${CUTI_BASE_JOINS}
         ${where}
         ORDER BY CASE WHEN pc.status = 'Menunggu' THEN 0 ELSE 1 END, pc.created_at DESC, pc.id DESC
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

  async createCuti(params: CreateCutiParams): Promise<CreateCutiResult> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const pegLockRes = await client.query<{
        id: number;
        status_pegawai: string;
      }>(
        `SELECT id, status_pegawai
         FROM public.pegawai
         WHERE id = $1
         FOR UPDATE`,
        [params.pegawai_id]
      );

      if (pegLockRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          httpStatus: 404,
          message: 'Data pegawai tidak ditemukan',
        };
      }

      if (pegLockRes.rows[0].status_pegawai?.toUpperCase() !== 'AKTIF') {
        await client.query('ROLLBACK');
        return {
          ok: false,
          httpStatus: 400,
          message: 'Permohonan cuti hanya dapat diajukan untuk pegawai aktif',
        };
      }

      const overlapRes = await client.query<{
        id: number;
        status: CutiStatus;
        tanggal_mulai: string;
        tanggal_selesai: string;
      }>(
        `SELECT
           id,
           status,
           TO_CHAR(tanggal_mulai, 'YYYY-MM-DD') AS tanggal_mulai,
           TO_CHAR(tanggal_selesai, 'YYYY-MM-DD') AS tanggal_selesai
         FROM public.pegawai_cuti
         WHERE pegawai_id = $1
           AND status IN ('Menunggu', 'Disetujui')
           AND tanggal_mulai <= $3::date
           AND tanggal_selesai >= $2::date
         LIMIT 1`,
        [params.pegawai_id, params.tanggal_mulai, params.tanggal_selesai]
      );

      if (overlapRes.rows.length > 0) {
        const overlap = overlapRes.rows[0];
        await client.query('ROLLBACK');
        return {
          ok: false,
          httpStatus: 409,
          message: `Pegawai sudah memiliki permohonan cuti (${overlap.status}) pada rentang ${overlap.tanggal_mulai} s/d ${overlap.tanggal_selesai}`,
        };
      }

      const insertRes = await client.query<{ id: number }>(
        `INSERT INTO public.pegawai_cuti (
           pegawai_id, jenis_cuti, tanggal_mulai, tanggal_selesai,
           jumlah_hari, alasan, lampiran_url, status, diajukan_oleh,
           created_at, updated_at
         ) VALUES (
           $1, $2, $3::date, $4::date,
           $5, $6, $7, 'Menunggu', $8,
           CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
         ) RETURNING id`,
        [
          params.pegawai_id,
          params.jenis_cuti,
          params.tanggal_mulai,
          params.tanggal_selesai,
          params.jumlah_hari,
          params.alasan,
          params.lampiran_url || null,
          params.diajukan_oleh,
        ]
      );

      const newId = insertRes.rows[0].id;
      const detailRes = await client.query<CutiRecord>(
        `SELECT ${CUTI_SELECT_FIELDS}
         ${CUTI_BASE_JOINS}
         WHERE pc.id = $1`,
        [newId]
      );

      await client.query('COMMIT');
      return {
        ok: true,
        httpStatus: 201,
        message: 'Permohonan cuti berhasil dikirim dan menunggu persetujuan',
        data: detailRes.rows[0],
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async decideCuti(
    cutiId: number,
    params: {
      action: 'approve' | 'reject';
      user_id: number;
      is_super_admin?: boolean;
      caller_pegawai_id?: number | null;
      catatan_approval?: string | null;
      scopeSatelitId?: number | null;
    }
  ): Promise<DecideCutiResult> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const lockRes = await client.query<{
        id: number;
        pegawai_id: number;
        diajukan_oleh: number | null;
        status: CutiStatus;
        satelit_id: number | null;
      }>(
        `SELECT pc.id, pc.pegawai_id, pc.diajukan_oleh, pc.status, p.satelit_id
         FROM public.pegawai_cuti pc
         JOIN public.pegawai p ON p.id = pc.pegawai_id
         WHERE pc.id = $1
         FOR UPDATE OF pc`,
        [cutiId]
      );

      if (lockRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { ok: false, httpStatus: 404, message: 'Permohonan cuti tidak ditemukan' };
      }

      const existing = lockRes.rows[0];

      if (
        !params.is_super_admin &&
        (existing.diajukan_oleh === params.user_id ||
          (params.caller_pegawai_id != null &&
            existing.pegawai_id === params.caller_pegawai_id))
      ) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          httpStatus: 403,
          message:
            'Akses ditolak: Anda tidak dapat menyetujui atau menolak permohonan cuti Anda sendiri',
        };
      }

      if (
        params.scopeSatelitId != null &&
        existing.satelit_id !== params.scopeSatelitId
      ) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          httpStatus: 403,
          message: 'Akses ditolak: pegawai bukan milik satelit Anda',
        };
      }

      if (existing.status !== 'Menunggu') {
        await client.query('ROLLBACK');
        return {
          ok: false,
          httpStatus: 409,
          message: `Permohonan cuti sudah berstatus ${existing.status}`,
        };
      }

      const nextStatus: CutiStatus =
        params.action === 'approve' ? 'Disetujui' : 'Ditolak';

      const updRes = await client.query<{ id: number }>(
        `UPDATE public.pegawai_cuti
         SET status = $1,
             disetujui_oleh = $2,
             catatan_approval = $3,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $4 AND status = 'Menunggu'
         RETURNING id`,
        [nextStatus, params.user_id, params.catatan_approval?.trim() || null, cutiId]
      );

      if (updRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          httpStatus: 409,
          message: 'Permohonan cuti sudah diproses sebelumnya',
        };
      }

      const detailRes = await client.query<CutiRecord>(
        `SELECT ${CUTI_SELECT_FIELDS}
         ${CUTI_BASE_JOINS}
         WHERE pc.id = $1`,
        [cutiId]
      );

      await client.query('COMMIT');
      return {
        ok: true,
        httpStatus: 200,
        message:
          params.action === 'approve'
            ? 'Permohonan cuti berhasil disetujui'
            : 'Permohonan cuti berhasil ditolak',
        data: detailRes.rows[0],
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}
