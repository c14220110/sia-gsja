import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { isValid16Digits } from '@/lib/pegawaiForm';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('pegawai_view')) {
    return NextResponse.json({ success: false, message: 'Akses Ditolak: Anda tidak memiliki izin melihat data pegawai' }, { status: 403 });
  }

  const unwrappedParams = await params;
  const id = unwrappedParams.id;
  try {
    const query = `
      SELECT 
        p.*, 
        s.nama_satelit, jpm.nama_jabatan, d.nama_departemen, b.nama_bank,
        j.jemaat_id as jemaat_kode
      FROM public.pegawai p
      LEFT JOIN public.satelit s ON p.satelit_id = s.id
      LEFT JOIN public.jabatan_pegawai_master jpm ON p.jabatan_pegawai_id = jpm.id
      LEFT JOIN public.departemen d ON p.departemen_id = d.id
      LEFT JOIN public.bank_master b ON p.bank_id = b.id
      LEFT JOIN public.jemaat j ON p.jemaat_id = j.id
      WHERE p.id = $1
    `;
    const result = await pool.query(query, [parseInt(id)]);

    if (result.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Pegawai tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: result.rows[0] });
  } catch (error: any) {
    console.error('API /pegawai/[id] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('pegawai_approval')) {
    return NextResponse.json({ success: false, message: 'Akses Ditolak: Anda tidak memiliki izin approval pegawai' }, { status: 403 });
  }

  const unwrappedParams = await params;
  const id = unwrappedParams.id;
  try {
    const body = await request.json();

    // Cek IDOR: Wajib mastiin pegawainya emang peliharaan satelitnya si caller (kecuali super admin / multi_satelit_view)
    if (!caller.is_super_admin && !caller.permissions.includes('multi_satelit_view')) {
      const ownerCheck = await pool.query(
        `SELECT satelit_id FROM public.pegawai WHERE id = $1`, [parseInt(id)]
      );
      if (ownerCheck.rows.length === 0) {
        return NextResponse.json({ success: false, message: 'Pegawai tidak ditemukan' }, { status: 404 });
      }
      if (ownerCheck.rows[0].satelit_id !== caller.satelit_id) {
        return NextResponse.json({ success: false, message: 'Akses ditolak: pegawai bukan milik satelit Anda' }, { status: 403 });
      }
    }

    const allowedUpdates = [
      'status_approval', 'status_pegawai', 'tanggal_keluar', 'di_acc_oleh', 'tanggal_acc'
    ];
    
    // Mengandalkan dynamic builder biar update cepet santai tanpa ngetik manual panjang lebar
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const key of allowedUpdates) {
      if (body[key] !== undefined) {
        updates.push(`${key} = $${paramIndex}`);
        values.push(body[key]);
        paramIndex++;
      }
    }

    if (updates.length === 0) {
      return NextResponse.json({ success: false, message: 'Tidak ada data valid untuk diupdate' }, { status: 400 });
    }

    updates.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(parseInt(id)); // The $id is the last parameter

    const updateQuery = `
      UPDATE public.pegawai 
      SET ${updates.join(', ')} 
      WHERE id = $${paramIndex}
      RETURNING *
    `;

    const result = await pool.query(updateQuery, values);

    if (result.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Pegawai tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json({ 
      success: true, 
      message: 'Data pegawai berhasil diperbarui',
      data: result.rows[0] 
    });
  } catch (error: any) {
    if (error?.code === '23505') {
      const constraint = String(error?.constraint || '');
      if (constraint.includes('jemaat_id')) {
        return NextResponse.json(
          { success: false, message: 'Data Jemaat ini sudah tertaut pada pegawai aktif lain. Nonaktifkan/resign pegawai lama terlebih dahulu atau pilih jemaat lain.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ success: false, message: 'Terjadi duplikasi data unik pegawai.' }, { status: 409 });
    }
    console.error('API /pegawai/[id] PATCH error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!caller.is_super_admin && !caller.permissions.includes('pegawai_edit')) {
    return NextResponse.json({ success: false, message: 'Akses Ditolak: Anda tidak memiliki izin mengedit data pegawai' }, { status: 403 });
  }

  const unwrappedParams = await params;
  const id = unwrappedParams.id;
  try {
    const data = await request.json();

    if (data.nik && !isValid16Digits(data.nik)) {
      return NextResponse.json({ success: false, message: 'NIK harus tepat 16 digit angka.' }, { status: 400 });
    }
    if (data.no_kk && !isValid16Digits(data.no_kk)) {
      return NextResponse.json({ success: false, message: 'Nomor Kartu Keluarga (KK) harus tepat 16 digit angka.' }, { status: 400 });
    }
    if (data.no_npwp && !isValid16Digits(data.no_npwp)) {
      return NextResponse.json({ success: false, message: 'Nomor NPWP harus tepat 16 digit angka sesuai NIK tanpa tanda baca.' }, { status: 400 });
    }

    // Cek IDOR: Wajib mastiin pegawainya emang peliharaan satelitnya si caller (kecuali super admin / multi_satelit_view)
    if (!caller.is_super_admin && !caller.permissions.includes('multi_satelit_view')) {
      const ownerCheck = await pool.query(
        `SELECT satelit_id FROM public.pegawai WHERE id = $1`, [parseInt(id)]
      );
      if (ownerCheck.rows.length === 0) {
        return NextResponse.json({ success: false, message: 'Pegawai tidak ditemukan' }, { status: 404 });
      }
      if (ownerCheck.rows[0].satelit_id !== caller.satelit_id) {
        return NextResponse.json({ success: false, message: 'Akses ditolak: pegawai bukan milik satelit Anda' }, { status: 403 });
      }
    }

    // Resolve user_id: pakai yang dipilih HRD, atau auto-resolve dari jemaat_id jika belum diisi
    let resolvedUserId: number | null = data.user_id ? parseInt(data.user_id) : null;
    if (!resolvedUserId && data.jemaat_id) {
      const userByJemaat = await pool.query(
        `SELECT id FROM public.pengguna WHERE jemaat_id = $1 ORDER BY id ASC LIMIT 1`,
        [parseInt(data.jemaat_id)]
      );
      resolvedUserId = userByJemaat.rows[0]?.id ?? null;
    }

    // Jangan lupa ngubah konversi datanya (dari null pindah haluan ke tipenya yang bener)
    const updateQuery = `
      UPDATE public.pegawai SET
        jemaat_id = $1,
        user_id = $2,
        nama_lengkap = $3,
        no_kk = $4,
        status_pernikahan = $5,
        jumlah_anak = $6,
        tanggal_lahir = $7,
        jenis_kelamin = $8,
        no_hp = $9,
        email_pribadi = $10,
        kontak_darurat_nama = $11,
        kontak_darurat_nohp = $12,
        kontak_darurat_relasi = $13,
        jabatan_pegawai_id = $14,
        departemen_id = $15,
        tanggal_bergabung = $16,
        tipe_pekerja = $17,
        alamat_lengkap = $18,
        rt_rw = $19,
        kota = $20,
        kode_pos = $21,
        is_kena_pph21 = $22,
        no_npwp = $23,
        status_ptkp = $24,
        bank_id = $25,
        no_rekening = $26,
        atas_nama_rekening = $27,
        satelit_id = $28,
        url_ktp = $29,
        url_kartu_keluarga = $30,
        url_perjanjian_kerjasama = $31,
        nik = $32,
        shift_kerja = $33,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $34
      RETURNING id;
    `;

    const values = [
      data.jemaat_id ? parseInt(data.jemaat_id) : null,
      resolvedUserId,
      data.nama_lengkap, data.no_kk || null, data.status_pernikahan, 
      data.jumlah_anak || 0, data.tanggal_lahir || null, data.jenis_kelamin, 
      data.no_hp, data.email_pribadi, data.kontak_darurat_nama, 
      data.kontak_darurat_nohp, data.kontak_darurat_relasi,
      parseInt(data.jabatan_pegawai_id) || null,
      parseInt(data.departemen_id) || null,
      data.tanggal_bergabung || null,
      data.tipe_pekerja, data.alamat_lengkap, data.rt_rw, data.kota, data.kode_pos,
      data.is_kena_pph21, data.no_npwp || null, data.status_ptkp,
      parseInt(data.bank_id) || null,
      data.no_rekening, data.atas_nama_rekening,
      parseInt(data.satelit_id) || null,
      data.url_ktp || null,
      data.url_kartu_keluarga || null,
      data.url_perjanjian_kerjasama || null,
      data.nik || null,
      data.shift_kerja || null,
      parseInt(id)
    ];

    const result = await pool.query(updateQuery, values);

    if (result.rowCount === 0) {
      return NextResponse.json({ success: false, message: 'Pegawai tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: 'Data pegawai berhasil diupdate' });
  } catch (error: any) {
    if (error?.code === '23505') {
      const constraint = String(error?.constraint || '');
      if (constraint.includes('jemaat_id')) {
        return NextResponse.json(
          { success: false, message: 'Data Jemaat ini sudah tertaut pada pegawai aktif lain. Nonaktifkan/resign pegawai lama terlebih dahulu atau pilih jemaat lain.' },
          { status: 409 }
        );
      }
      if (constraint.includes('id_pegawai')) {
        return NextResponse.json({ success: false, message: 'ID Pegawai sudah digunakan.' }, { status: 409 });
      }
      return NextResponse.json({ success: false, message: 'Data unik (NIK/Jemaat/ID) sudah terdaftar pada pegawai aktif lain.' }, { status: 409 });
    }
    console.error('API /pegawai/[id] PUT error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
