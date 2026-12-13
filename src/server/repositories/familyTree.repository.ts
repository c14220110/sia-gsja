import pool from '@/lib/db';

export interface FamilyTreePerson {
  id: number;
  jemaat_id: string;
  nama_lengkap: string;
  jenis_kelamin: string | null;
  tanggal_lahir: Date | null;
  foto_url: string | null;
  status_jemaat: string;
  status_pernikahan: string | null;
  ayah_id: number | null;
  ibu_id: number | null;
  pasangan_id: number | null;
  ayah_nama: string | null;
  ibu_nama: string | null;
  pasangan_nama: string | null;
  nama_satelit: string | null;
}

const SELECT_PERSON = `
  SELECT j.id, j.jemaat_id, j.nama_lengkap, j.jenis_kelamin, j.tanggal_lahir,
         j.foto_url, j.status_jemaat, j.status_pernikahan, j.ayah_id, j.ibu_id, j.pasangan_id,
         j.ayah_nama, j.ibu_nama, j.pasangan_nama, s.nama_satelit
  FROM jemaat j
  LEFT JOIN satelit s ON j.satelit_id = s.id
  WHERE j.id = $1 AND j.is_deleted = false
`;

export class FamilyTreeRepository {

  async getPersonById(id: number): Promise<FamilyTreePerson | null> {
    const res = await pool.query(SELECT_PERSON, [id]);
    return res.rows[0] || null;
  }

  async getSaudara(personId: number, includeInactive = false): Promise<any[]> {
    const activeCond = includeInactive
      ? 'AND (rj.jemaat_terkait_id IS NULL OR j.id IS NOT NULL)'
      : `AND (rj.jemaat_terkait_id IS NULL OR (j.id IS NOT NULL AND j.status_jemaat = 'Aktif'))`;
    const res = await pool.query(
      `SELECT
         rj.id             AS relasi_id,
         j.id,
         j.jemaat_id,
         COALESCE(j.nama_lengkap, rj.nama_terkait) AS nama_lengkap,
         j.jenis_kelamin,
         j.tanggal_lahir,
         j.foto_url,
         j.status_jemaat
       FROM relasi_jemaat rj
       JOIN jenis_relasi  jr ON rj.jenis_relasi_id = jr.id AND jr.nama_relasi = 'Saudara Kandung'
       LEFT JOIN jemaat   j  ON rj.jemaat_terkait_id = j.id AND j.is_deleted = false
       WHERE rj.jemaat_id = $1 ${activeCond}`,
      [personId]
    );
    return res.rows;
  }

  async getAnak(orang_tua_id: number, includeInactive = false): Promise<any[]> {
    const activeRelCond = includeInactive
      ? 'AND (rj.jemaat_terkait_id IS NULL OR j.id IS NOT NULL)'
      : `AND (rj.jemaat_terkait_id IS NULL OR (j.id IS NOT NULL AND j.status_jemaat = 'Aktif'))`;
    const activeDirectCond = includeInactive ? '' : `AND j.status_jemaat = 'Aktif'`;
    const res = await pool.query(
      `-- Jalur 1: Anak yang eksplisit diinput oleh orang tua (via relasi_jemaat)
       SELECT
         rj.id             AS relasi_id,
         rj.nama_terkait   AS nama_anak,
         rj.gereja_asal    AS gereja_asal_anak,
         rj.jemaat_terkait_id AS anak_jemaat_id,
         j.id,
         j.jemaat_id       AS jemaat_nomor,
         COALESCE(j.nama_lengkap, rj.nama_terkait) AS nama_lengkap,
         j.jenis_kelamin,
         j.tanggal_lahir,
         j.foto_url,
         j.status_jemaat
       FROM relasi_jemaat rj
       JOIN jenis_relasi  jr ON rj.jenis_relasi_id = jr.id AND jr.nama_relasi = 'Anak'
       LEFT JOIN jemaat   j  ON rj.jemaat_terkait_id = j.id AND j.is_deleted = false
       WHERE rj.jemaat_id = $1 ${activeRelCond}

       UNION

       -- Jalur 2: Auto-infer — anak terdaftar yang secara eksplisit mencantumkan
       -- orang ini sebagai ayah/ibu mereka, tapi belum di-link di relasi_jemaat orang tua.
       -- Ini membuat tree simetris tanpa perlu orang tua input ulang.
       SELECT
         NULL             AS relasi_id,
         j.nama_lengkap   AS nama_anak,
         NULL             AS gereja_asal_anak,
         j.id             AS anak_jemaat_id,
         j.id,
         j.jemaat_id      AS jemaat_nomor,
         j.nama_lengkap,
         j.jenis_kelamin,
         j.tanggal_lahir,
         j.foto_url,
         j.status_jemaat
       FROM jemaat j
       WHERE (j.ayah_id = $1 OR j.ibu_id = $1)
         AND j.is_deleted = false
         ${activeDirectCond}
         AND (
           -- Hindari duplikat dengan yang sudah ada di jalur 1
           j.id IS NULL OR j.id NOT IN (
             SELECT rj2.jemaat_terkait_id
             FROM relasi_jemaat rj2
             JOIN jenis_relasi  jr2 ON rj2.jenis_relasi_id = jr2.id AND jr2.nama_relasi = 'Anak'
             WHERE rj2.jemaat_id = $1 AND rj2.jemaat_terkait_id IS NOT NULL
           )
         )

       ORDER BY tanggal_lahir ASC NULLS LAST, relasi_id ASC NULLS LAST`,
      [orang_tua_id]
    );
    return res.rows;
  }

  async getOrangTuaFromRelasi(anak_id: number, includeInactive = false): Promise<{ayah: FamilyTreePerson | null, ibu: FamilyTreePerson | null}> {
    const activeParentCond = includeInactive ? '' : `AND j.status_jemaat = 'Aktif'`;
    const res = await pool.query(
      `SELECT
         j.id, j.jemaat_id, j.nama_lengkap, j.jenis_kelamin, j.tanggal_lahir,
         j.foto_url, j.status_jemaat, j.status_pernikahan, j.ayah_id, j.ibu_id, j.pasangan_id,
         j.ayah_nama, j.ibu_nama, j.pasangan_nama, s.nama_satelit
       FROM relasi_jemaat rj
       JOIN jenis_relasi  jr ON rj.jenis_relasi_id = jr.id AND jr.nama_relasi = 'Anak'
       JOIN jemaat        j  ON rj.jemaat_id = j.id AND j.is_deleted = false ${activeParentCond}
       LEFT JOIN satelit  s  ON j.satelit_id = s.id
       WHERE rj.jemaat_terkait_id = $1`,
      [anak_id]
    );
    
    let ayah = null;
    let ibu = null;
    for (const row of res.rows) {
      if (row.jenis_kelamin === 'Laki-laki' && !ayah) ayah = row;
      else if (row.jenis_kelamin === 'Perempuan' && !ibu) ibu = row;
    }
    return { ayah, ibu };
  }

  /** Fetch full family tree data for a person */
  async getFamilyTree(personId: number, includeInactive = false) {
    const person = await this.getPersonById(personId);
    if (!person) return null;

    if (person.status_pernikahan === 'Lajang') {
      person.pasangan_id = null;
      person.pasangan_nama = null;
    }

    const filterRelative = (p: FamilyTreePerson | null): FamilyTreePerson | null => {
      if (!p) return null;
      if (!includeInactive && p.status_jemaat !== 'Aktif') return null;
      return p;
    };

    let [ayahRaw, ibuRaw, pasanganRaw, saudara, anak] = await Promise.all([
      person.ayah_id     ? this.getPersonById(person.ayah_id)     : Promise.resolve(null),
      person.ibu_id      ? this.getPersonById(person.ibu_id)      : Promise.resolve(null),
      person.pasangan_id ? this.getPersonById(person.pasangan_id) : Promise.resolve(null),
      this.getSaudara(personId, includeInactive),
      this.getAnak(personId, includeInactive),
    ]);

    let ayah = filterRelative(ayahRaw);
    let ibu = filterRelative(ibuRaw);
    const pasangan = filterRelative(pasanganRaw);

    // Plan cadangan: Kalau dr tabel gaada ngedefinisiin ayah / ibunya sapa, yowis cari mundur nyontek dari jalur 'Anak'nya siapa
    if (!ayah || !ibu) {
      const parentFallback = await this.getOrangTuaFromRelasi(personId, includeInactive);
      if (!ayah) ayah = parentFallback.ayah;
      if (!ibu) ibu = parentFallback.ibu;
    }

    const [kakekAyahRaw, nenekAyahRaw, kakekIbuRaw, nenekIbuRaw] = await Promise.all([
      ayah?.ayah_id ? this.getPersonById(ayah.ayah_id) : Promise.resolve(null),
      ayah?.ibu_id  ? this.getPersonById(ayah.ibu_id)  : Promise.resolve(null),
      ibu?.ayah_id  ? this.getPersonById(ibu.ayah_id)  : Promise.resolve(null),
      ibu?.ibu_id   ? this.getPersonById(ibu.ibu_id)   : Promise.resolve(null),
    ]);

    return {
      person,
      ayah,
      ibu,
      pasangan,
      saudara,
      anak,
      kakek_nenek: {
        ayah: { kakek: filterRelative(kakekAyahRaw), nenek: filterRelative(nenekAyahRaw) },
        ibu:  { kakek: filterRelative(kakekIbuRaw),  nenek: filterRelative(nenekIbuRaw)  },
      },
    };
  }
}

export const familyTreeRepository = new FamilyTreeRepository();
