import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';

export async function GET(req: Request) {
  const caller = getCallerFromRequest(req);
  if (!caller) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });

  const canView = caller.is_super_admin || caller.permissions.includes('buku_besar_view') || caller.permissions.includes('buku_besar_manage');
  if (!canView) {
    return NextResponse.json({ success: false, message: 'Akses Ditolak: Butuh izin buku_besar_view' }, { status: 403 });
  }
  const canMultiSatelit = Boolean(caller.is_super_admin || caller.permissions.includes('multi_satelit_view'));

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (id) {
      const headerRes = await pool.query(
        `SELECT j.*, s.nama_satelit, s.kode_satelit, v.nama_vendor, v.kode_vendor
         FROM public.buku_besar_jurnal j
         LEFT JOIN public.satelit s ON s.id = j.satelit_id
         LEFT JOIN public.master_vendor v ON v.id = j.vendor_id
         WHERE j.id = $1`,
        [id]
      );
      if (headerRes.rows.length === 0) {
        return NextResponse.json({ success: false, message: 'Jurnal tidak ditemukan' }, { status: 404 });
      }
      const header = headerRes.rows[0];
      if (!canMultiSatelit && header.satelit_id && Number(header.satelit_id) !== Number(caller.satelit_id)) {
        return NextResponse.json({ success: false, message: 'Akses Ditolak: Jurnal milik satelit lain.' }, { status: 403 });
      }

      const detailRes = await pool.query(`
        SELECT d.*, c.kode_akun, c.nama_akun, v.nama_vendor
        FROM public.buku_besar_jurnal_detail d
        JOIN public.buku_besar_coa c ON d.coa_id = c.id
        LEFT JOIN public.master_vendor v ON v.id = d.vendor_id
        WHERE d.jurnal_id = $1
        ORDER BY d.id ASC
      `, [id]);

      return NextResponse.json({
        success: true,
        data: {
          ...header,
          details: detailRes.rows
        }
      });
    }

    const search = searchParams.get('search')?.trim() || '';
    const statusFilter = searchParams.get('status')?.trim() || '';
    const requestedSatelit = searchParams.get('satelit_id')?.trim() || '';
    const sortBy = searchParams.get('sort_by') || 'ref';
    const sortDir = searchParams.get('sort_dir') === 'asc' ? 'ASC' : 'DESC';

    const conditions: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (!canMultiSatelit) {
      conditions.push(`j.satelit_id = $${idx++}`);
      values.push(caller.satelit_id);
    } else if (requestedSatelit && Number(requestedSatelit) > 0) {
      conditions.push(`j.satelit_id = $${idx++}`);
      values.push(Number(requestedSatelit));
    }

    if (statusFilter === 'Draft' || statusFilter === 'Posted') {
      conditions.push(`j.status = $${idx++}`);
      values.push(statusFilter);
    }

    if (search) {
      conditions.push(
        `(j.nomor_referensi ILIKE $${idx} OR j.deskripsi ILIKE $${idx} OR COALESCE(v.nama_vendor, '') ILIKE $${idx})`
      );
      values.push(`%${search}%`);
      idx++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    let orderBySql = `j.nomor_referensi ${sortDir}, j.tanggal_transaksi DESC`;
    if (sortBy === 'date') orderBySql = `j.tanggal_transaksi ${sortDir}, j.nomor_referensi DESC`;
    else if (sortBy === 'nominal') orderBySql = `j.total_debit ${sortDir}, j.nomor_referensi DESC`;

    const res = await pool.query(
      `SELECT j.*, s.nama_satelit, s.kode_satelit, v.nama_vendor, v.kode_vendor
       FROM public.buku_besar_jurnal j
       LEFT JOIN public.satelit s ON s.id = j.satelit_id
       LEFT JOIN public.master_vendor v ON v.id = j.vendor_id
       ${where}
       ORDER BY ${orderBySql}
       LIMIT 200`,
      values
    );

    return NextResponse.json({
      success: true,
      data: res.rows
    });
  } catch (error: any) {
    console.error('Error fetching Jurnal:', error);
    return NextResponse.json({ success: false, message: 'Gagal mengambil data jurnal', error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const caller = getCallerFromRequest(req);
  if (!caller) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });

  const canManage = caller.is_super_admin || caller.permissions.includes('buku_besar_manage');
  if (!canManage) {
    return NextResponse.json({ success: false, message: 'Akses Ditolak: Butuh izin buku_besar_manage' }, { status: 403 });
  }
  const canMultiSatelit = Boolean(caller.is_super_admin || caller.permissions.includes('multi_satelit_view'));

  const client = await pool.connect();
  try {
    const body = await req.json();
    const { tanggal_transaksi, deskripsi, status, details, satelit_kode } = body;
    const headerSatelitId = canMultiSatelit
      ? (Number(body.satelit_id) || Number(caller.satelit_id) || 0)
      : Number(caller.satelit_id);
    const headerVendorId = body.vendor_id ? Number(body.vendor_id) : null;

    if (!headerSatelitId) {
      return NextResponse.json({ success: false, message: 'Satelit pada header jurnal wajib dipilih.' }, { status: 400 });
    }

    if (!details || details.length < 2) {
      return NextResponse.json({ success: false, message: 'Jurnal minimal harus memiliki 2 baris transaksi' }, { status: 400 });
    }

    for (let i = 0; i < details.length; i++) {
      const rowSat = details[i].satelit_id ? Number(details[i].satelit_id) : null;
      if (rowSat && rowSat !== headerSatelitId) {
        return NextResponse.json(
          { success: false, message: `1 Jurnal hanya boleh menggunakan 1 Satelit yang sama (Baris ${i + 1} berbeda dengan Satelit header).` },
          { status: 400 }
        );
      }
    }

    // Calculate Totals
    let totalDebit = 0;
    let totalKredit = 0;
    for (const d of details) {
      const nom = parseFloat(d.nominal);
      if (isNaN(nom) || nom <= 0) {
        return NextResponse.json({ success: false, message: 'Nominal harus lebih dari 0' }, { status: 400 });
      }
      if (d.posisi === 'Debit') totalDebit += nom;
      else if (d.posisi === 'Kredit') totalKredit += nom;
      else return NextResponse.json({ success: false, message: 'Posisi hanya boleh Debit atau Kredit' }, { status: 400 });
    }

    // Catat ya: Pengecekan balance itu HANYA berlaku kalau dia mau ke-POSTED
    if (status === 'Posted' && Math.abs(totalDebit - totalKredit) > 0.01) {
      return NextResponse.json({ success: false, message: 'Transaksi tidak seimbang! Jurnal yang diposting harus memiliki total Debit dan Kredit yang sama.' }, { status: 400 });
    }

    await client.query('BEGIN');

    // Generate Reference Number: JU-{Satelit}-{YYMM}-{0001}
    let resolvedKode = satelit_kode || 'PST';
    const satRes = await client.query(`SELECT kode_satelit FROM public.satelit WHERE id = $1 LIMIT 1`, [headerSatelitId]);
    if (satRes.rows[0]?.kode_satelit) {
      resolvedKode = String(satRes.rows[0].kode_satelit).toUpperCase();
    }
    const dateObj = new Date(tanggal_transaksi);
    const yy = dateObj.getFullYear().toString().slice(-2);
    const mm = (dateObj.getMonth() + 1).toString().padStart(2, '0');
    const prefix = `JU-${resolvedKode}-${yy}${mm}-`;

    const maxRefRes = await client.query(
      `SELECT nomor_referensi FROM public.buku_besar_jurnal WHERE nomor_referensi LIKE $1 ORDER BY nomor_referensi DESC LIMIT 1`,
      [`${prefix}%`]
    );

    let nextNum = 1;
    if (maxRefRes.rows.length > 0) {
      const lastRef = maxRefRes.rows[0].nomor_referensi;
      const lastNumStr = lastRef.split('-').pop();
      nextNum = parseInt(lastNumStr || '0') + 1;
    }
    const nomor_referensi = `${prefix}${nextNum.toString().padStart(4, '0')}`;

    const created_by = caller.user_id;

    // Insert Header (1 Jurnal = 1 Satelit + optional Vendor)
    const headerRes = await client.query(
      `INSERT INTO public.buku_besar_jurnal 
       (nomor_referensi, tanggal_transaksi, deskripsi, total_debit, total_kredit, status, satelit_id, vendor_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [nomor_referensi, tanggal_transaksi, deskripsi, totalDebit, totalKredit, status || 'Draft', headerSatelitId, headerVendorId, created_by]
    );
    const jurnalId = headerRes.rows[0].id;

    // Insert Details (all lines stamped with headerSatelitId)
    for (const d of details) {
      const coaRes = await client.query(`SELECT tipe_akun FROM public.buku_besar_coa WHERE id = $1`, [d.coa_id]);
      if (coaRes.rows.length === 0 || coaRes.rows[0].tipe_akun !== 'Detail') {
        throw new Error(`Akun yang dipilih harus bertipe Detail (ID: ${d.coa_id})`);
      }

      await client.query(
        `INSERT INTO public.buku_besar_jurnal_detail 
         (jurnal_id, coa_id, satelit_id, departemen_id, komisi_id, kegiatan_id, vendor_id, posisi, nominal, keterangan_baris)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [jurnalId, d.coa_id, headerSatelitId, d.departemen_id || null, d.komisi_id || null, d.kegiatan_id || null, d.vendor_id || headerVendorId || null, d.posisi, d.nominal, d.keterangan_baris || null]
      );
    }

    await client.query('COMMIT');

    return NextResponse.json({
      success: true,
      message: 'Jurnal berhasil disimpan',
      data: { id: jurnalId, nomor_referensi }
    });
  } catch (error: any) {
    await client.query('ROLLBACK');
    console.error('Error creating Jurnal:', error);
    return NextResponse.json({ success: false, message: error.message || 'Gagal menyimpan jurnal' }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function PUT(req: Request) {
  const caller = getCallerFromRequest(req);
  if (!caller) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });

  const canManage = caller.is_super_admin || caller.permissions.includes('buku_besar_manage');
  if (!canManage) {
    return NextResponse.json({ success: false, message: 'Akses Ditolak: Butuh izin buku_besar_manage' }, { status: 403 });
  }
  const canMultiSatelit = Boolean(caller.is_super_admin || caller.permissions.includes('multi_satelit_view'));

  const client = await pool.connect();
  try {
    const body = await req.json();
    const { id, tanggal_transaksi, deskripsi, status, details } = body;

    const checkRes = await client.query(`SELECT status, satelit_id FROM public.buku_besar_jurnal WHERE id = $1`, [id]);
    if (checkRes.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Jurnal tidak ditemukan' }, { status: 404 });
    }
    if (!canMultiSatelit && checkRes.rows[0].satelit_id && Number(checkRes.rows[0].satelit_id) !== Number(caller.satelit_id)) {
      return NextResponse.json({ success: false, message: 'Akses Ditolak: Jurnal milik satelit lain.' }, { status: 403 });
    }

    if (checkRes.rows[0].status === 'Posted') {
      return NextResponse.json({ success: false, message: 'Jurnal yang sudah diposting HARAM untuk diubah. Gunakan jurnal pembalik jika ada kesalahan.' }, { status: 403 });
    }

    const headerSatelitId = canMultiSatelit
      ? (Number(body.satelit_id) || Number(checkRes.rows[0].satelit_id) || Number(caller.satelit_id) || 0)
      : Number(caller.satelit_id);
    const headerVendorId = body.vendor_id ? Number(body.vendor_id) : null;

    if (!headerSatelitId) {
      return NextResponse.json({ success: false, message: 'Satelit pada header jurnal wajib dipilih.' }, { status: 400 });
    }

    if (!details || details.length < 2) {
      return NextResponse.json({ success: false, message: 'Jurnal minimal harus memiliki 2 baris transaksi' }, { status: 400 });
    }

    for (let i = 0; i < details.length; i++) {
      const rowSat = details[i].satelit_id ? Number(details[i].satelit_id) : null;
      if (rowSat && rowSat !== headerSatelitId) {
        return NextResponse.json(
          { success: false, message: `1 Jurnal hanya boleh menggunakan 1 Satelit yang sama (Baris ${i + 1} berbeda dengan Satelit header).` },
          { status: 400 }
        );
      }
    }

    // Calculate Totals
    let totalDebit = 0;
    let totalKredit = 0;
    for (const d of details) {
      const nom = parseFloat(d.nominal);
      if (isNaN(nom) || nom <= 0) return NextResponse.json({ success: false, message: 'Nominal harus lebih dari 0' }, { status: 400 });
      if (d.posisi === 'Debit') totalDebit += nom;
      else if (d.posisi === 'Kredit') totalKredit += nom;
      else return NextResponse.json({ success: false, message: 'Posisi hanya boleh Debit atau Kredit' }, { status: 400 });
    }

    // Catat ya: Pengecekan balance itu HANYA berlaku kalau dia mau ke-POSTED
    if (status === 'Posted' && Math.abs(totalDebit - totalKredit) > 0.01) {
      return NextResponse.json({ success: false, message: 'Transaksi tidak seimbang! Jurnal yang diposting harus memiliki total Debit dan Kredit yang sama.' }, { status: 400 });
    }

    await client.query('BEGIN');

    // Update Header
    let postedByQuery = '';
    const postedParams: any[] = [tanggal_transaksi, deskripsi, totalDebit, totalKredit, status, headerSatelitId, headerVendorId, id];
    const queryArgs = 8;

    if (status === 'Posted') {
      postedByQuery = `, posted_by = $${queryArgs + 1}, posted_at = CURRENT_TIMESTAMP`;
      postedParams.push(caller.user_id);
    }

    await client.query(
      `UPDATE public.buku_besar_jurnal 
       SET tanggal_transaksi = $1, deskripsi = $2, total_debit = $3, total_kredit = $4, status = $5, satelit_id = $6, vendor_id = $7, updated_at = CURRENT_TIMESTAMP ${postedByQuery}
       WHERE id = $8`,
      postedParams
    );

    // Delete old details
    await client.query(`DELETE FROM public.buku_besar_jurnal_detail WHERE jurnal_id = $1`, [id]);

    // Insert new details (stamped with headerSatelitId)
    for (const d of details) {
      const coaRes = await client.query(`SELECT tipe_akun FROM public.buku_besar_coa WHERE id = $1`, [d.coa_id]);
      if (coaRes.rows.length === 0 || coaRes.rows[0].tipe_akun !== 'Detail') {
        throw new Error(`Akun yang dipilih harus bertipe Detail (ID: ${d.coa_id})`);
      }

      await client.query(
        `INSERT INTO public.buku_besar_jurnal_detail 
         (jurnal_id, coa_id, satelit_id, departemen_id, komisi_id, kegiatan_id, vendor_id, posisi, nominal, keterangan_baris)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [id, d.coa_id, headerSatelitId, d.departemen_id || null, d.komisi_id || null, d.kegiatan_id || null, d.vendor_id || headerVendorId || null, d.posisi, d.nominal, d.keterangan_baris || null]
      );
    }

    await client.query('COMMIT');

    return NextResponse.json({ success: true, message: 'Jurnal berhasil diperbarui' });
  } catch (error: any) {
    await client.query('ROLLBACK');
    console.error('Error updating Jurnal:', error);
    return NextResponse.json({ success: false, message: error.message || 'Gagal memperbarui jurnal' }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function DELETE(req: Request) {
  const caller = getCallerFromRequest(req);
  if (!caller) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });

  const canManage = caller.is_super_admin || caller.permissions.includes('buku_besar_manage');
  if (!canManage) {
    return NextResponse.json({ success: false, message: 'Akses Ditolak: Butuh izin buku_besar_manage' }, { status: 403 });
  }
  const canMultiSatelit = Boolean(caller.is_super_admin || caller.permissions.includes('multi_satelit_view'));

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) return NextResponse.json({ success: false, message: 'ID tidak ditemukan' }, { status: 400 });

    const checkRes = await pool.query(`SELECT status, satelit_id FROM public.buku_besar_jurnal WHERE id = $1`, [id]);
    if (checkRes.rows.length === 0) return NextResponse.json({ success: false, message: 'Jurnal tidak ditemukan' }, { status: 404 });
    if (!canMultiSatelit && checkRes.rows[0].satelit_id && Number(checkRes.rows[0].satelit_id) !== Number(caller.satelit_id)) {
      return NextResponse.json({ success: false, message: 'Akses Ditolak: Jurnal milik satelit lain.' }, { status: 403 });
    }

    // Pantang Mundur Validation
    if (checkRes.rows[0].status === 'Posted') {
      return NextResponse.json({ success: false, message: 'Jurnal yang sudah diposting HARAM dihapus!' }, { status: 403 });
    }

    await pool.query(`DELETE FROM public.buku_besar_jurnal WHERE id = $1`, [id]);
    return NextResponse.json({ success: true, message: 'Jurnal berhasil dihapus' });
  } catch (error: any) {
    console.error('Error deleting Jurnal:', error);
    return NextResponse.json({ success: false, message: 'Gagal menghapus jurnal', error: error.message }, { status: 500 });
  }
}
