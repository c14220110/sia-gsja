-- Migration: Full Procure-to-Pay (Pembelian) Module for GSJA ERP
-- Target: Staging DB (unqbekiwjzaundmdlfxo) first; apply to Production before merging main.
-- All tables support satelit isolation, master_vendor, buku_besar_coa, buku_besar_jurnal, kas_bank_transaksi, and barang.

-- 1. Purchase Request (PR)
CREATE TABLE IF NOT EXISTS public.pembelian_pr (
  id SERIAL PRIMARY KEY,
  nomor_pr VARCHAR(40) NOT NULL UNIQUE,
  satelit_id INT NOT NULL REFERENCES public.satelit(id),
  komisi_id INT REFERENCES public.komisi(id),
  anggaran_id UUID REFERENCES public.anggaran_tahunan(id),
  tanggal_request DATE NOT NULL DEFAULT CURRENT_DATE,
  tanggal_dibutuhkan DATE,
  keterangan TEXT,
  total_estimasi NUMERIC(18,2) NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'DRAFT', -- DRAFT | DIAJUKAN | MENUNGGU_REVIEW | DISETUJUI_SEBAGIAN | DISETUJUI_PENUH | DITOLAK | BATAL
  pemohon_id INT REFERENCES public.pengguna(id),
  disetujui_oleh INT REFERENCES public.pengguna(id),
  disetujui_at TIMESTAMPTZ,
  catatan_approval TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pembelian_pr_detail (
  id SERIAL PRIMARY KEY,
  pr_id INT NOT NULL REFERENCES public.pembelian_pr(id) ON DELETE CASCADE,
  barang_id INT REFERENCES public.barang(id),
  coa_id INT REFERENCES public.buku_besar_coa(id),
  preferred_vendor_id INT REFERENCES public.master_vendor(id),
  nama_barang VARCHAR(250) NOT NULL,
  qty NUMERIC(14,2) NOT NULL DEFAULT 1,
  qty_dipesan NUMERIC(14,2) NOT NULL DEFAULT 0,
  satuan VARCHAR(40) NOT NULL DEFAULT 'Pcs',
  estimasi_harga NUMERIC(18,2) NOT NULL DEFAULT 0,
  subtotal NUMERIC(18,2) NOT NULL DEFAULT 0,
  alasan TEXT,
  lampiran_url TEXT,
  is_approved BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Purchase Order (PO)
CREATE TABLE IF NOT EXISTS public.pembelian_po (
  id SERIAL PRIMARY KEY,
  nomor_po VARCHAR(40) NOT NULL UNIQUE,
  vendor_id INT NOT NULL REFERENCES public.master_vendor(id),
  satelit_id INT NOT NULL REFERENCES public.satelit(id),
  komisi_id INT REFERENCES public.komisi(id),
  anggaran_id UUID REFERENCES public.anggaran_tahunan(id),
  tanggal_po DATE NOT NULL DEFAULT CURRENT_DATE,
  tanggal_kirim_diharapkan DATE,
  syarat_pembayaran VARCHAR(80),
  alamat_pengiriman TEXT,
  keterangan TEXT,
  catatan_vendor TEXT,
  subtotal NUMERIC(18,2) NOT NULL DEFAULT 0,
  diskon_nominal NUMERIC(18,2) NOT NULL DEFAULT 0,
  ppn_persen NUMERIC(5,2) NOT NULL DEFAULT 0,
  ppn_nominal NUMERIC(18,2) NOT NULL DEFAULT 0,
  ongkos_kirim NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_po NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_dp NUMERIC(18,2) NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'DRAFT', -- DRAFT | DIPESAN | DITERIMA_SEBAGIAN | DITERIMA | DITUTUP | BATAL
  created_by INT REFERENCES public.pengguna(id),
  approved_by INT REFERENCES public.pengguna(id),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pembelian_po_detail (
  id SERIAL PRIMARY KEY,
  po_id INT NOT NULL REFERENCES public.pembelian_po(id) ON DELETE CASCADE,
  pr_detail_id INT REFERENCES public.pembelian_pr_detail(id),
  barang_id INT REFERENCES public.barang(id),
  coa_id INT REFERENCES public.buku_besar_coa(id),
  nama_barang VARCHAR(250) NOT NULL,
  qty NUMERIC(14,2) NOT NULL DEFAULT 1,
  qty_diterima NUMERIC(14,2) NOT NULL DEFAULT 0,
  qty_ditagih NUMERIC(14,2) NOT NULL DEFAULT 0,
  satuan VARCHAR(40) NOT NULL DEFAULT 'Pcs',
  harga_satuan NUMERIC(18,2) NOT NULL DEFAULT 0,
  diskon_persen NUMERIC(5,2) NOT NULL DEFAULT 0,
  ppn_persen NUMERIC(5,2) NOT NULL DEFAULT 0,
  subtotal NUMERIC(18,2) NOT NULL DEFAULT 0,
  keterangan TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Goods Receipt Note / Penerimaan Barang (GRN)
CREATE TABLE IF NOT EXISTS public.pembelian_grn (
  id SERIAL PRIMARY KEY,
  nomor_grn VARCHAR(40) NOT NULL UNIQUE,
  po_id INT NOT NULL REFERENCES public.pembelian_po(id),
  vendor_id INT NOT NULL REFERENCES public.master_vendor(id),
  satelit_id INT NOT NULL REFERENCES public.satelit(id),
  sublokasi_id INT REFERENCES public.master_sublokasi(id),
  tanggal_terima DATE NOT NULL DEFAULT CURRENT_DATE,
  no_surat_jalan VARCHAR(100),
  lampiran_url TEXT,
  catatan_umum TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'DRAFT', -- DRAFT | DITERIMA_SEBAGIAN | DITERIMA | BATAL
  penerima_id INT REFERENCES public.pengguna(id),
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pembelian_grn_detail (
  id SERIAL PRIMARY KEY,
  grn_id INT NOT NULL REFERENCES public.pembelian_grn(id) ON DELETE CASCADE,
  po_detail_id INT NOT NULL REFERENCES public.pembelian_po_detail(id),
  barang_id INT REFERENCES public.barang(id),
  nama_barang VARCHAR(250) NOT NULL,
  satuan VARCHAR(40) NOT NULL DEFAULT 'Pcs',
  qty_dipesan NUMERIC(14,2) NOT NULL DEFAULT 0,
  qty_sebelumnya NUMERIC(14,2) NOT NULL DEFAULT 0,
  qty_diterima_baik NUMERIC(14,2) NOT NULL DEFAULT 0,
  qty_bermasalah NUMERIC(14,2) NOT NULL DEFAULT 0,
  kondisi VARCHAR(40) NOT NULL DEFAULT 'Baik', -- Baik | Tidak Sesuai PO | Rusak Ringan | Rusak Berat
  catatan_kondisi TEXT,
  foto_bukti_url TEXT,
  sync_inventaris BOOLEAN NOT NULL DEFAULT false,
  synced_barang_id INT REFERENCES public.barang(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Uang Muka Pembelian (DP)
CREATE TABLE IF NOT EXISTS public.pembelian_dp (
  id SERIAL PRIMARY KEY,
  nomor_dp VARCHAR(40) NOT NULL UNIQUE,
  po_id INT NOT NULL REFERENCES public.pembelian_po(id),
  vendor_id INT NOT NULL REFERENCES public.master_vendor(id),
  satelit_id INT NOT NULL REFERENCES public.satelit(id),
  tanggal_dokumen DATE NOT NULL DEFAULT CURRENT_DATE,
  tanggal_bayar DATE,
  kas_bank_coa_id INT NOT NULL REFERENCES public.buku_besar_coa(id),
  dp_coa_id INT NOT NULL REFERENCES public.buku_besar_coa(id),
  metode_pembayaran VARCHAR(40) NOT NULL DEFAULT 'Transfer Bank',
  bank_ref_no VARCHAR(100),
  nominal_dp NUMERIC(18,2) NOT NULL DEFAULT 0,
  nominal_teralokasi NUMERIC(18,2) NOT NULL DEFAULT 0,
  bukti_transfer_url TEXT,
  catatan TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'DRAFT', -- DRAFT | MENUNGGU_KONFIRMASI | DIKONFIRMASI | SEBAGIAN_DIPERHITUNGKAN | DIPERHITUNGKAN | BATAL
  jurnal_id INT REFERENCES public.buku_besar_jurnal(id),
  kas_bank_transaksi_id INT REFERENCES public.kas_bank_transaksi(id),
  created_by INT REFERENCES public.pengguna(id),
  confirmed_by INT REFERENCES public.pengguna(id),
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Faktur Pembelian (Vendor Bill / AP Invoice)
CREATE TABLE IF NOT EXISTS public.pembelian_faktur (
  id SERIAL PRIMARY KEY,
  nomor_faktur VARCHAR(40) NOT NULL UNIQUE,
  no_faktur_vendor VARCHAR(100),
  po_id INT REFERENCES public.pembelian_po(id),
  grn_id INT REFERENCES public.pembelian_grn(id),
  vendor_id INT NOT NULL REFERENCES public.master_vendor(id),
  satelit_id INT NOT NULL REFERENCES public.satelit(id),
  komisi_id INT REFERENCES public.komisi(id),
  anggaran_id UUID REFERENCES public.anggaran_tahunan(id),
  kegiatan_id INT REFERENCES public.kegiatan(id),
  ap_coa_id INT NOT NULL REFERENCES public.buku_besar_coa(id),
  tanggal_faktur DATE NOT NULL DEFAULT CURRENT_DATE,
  posting_date DATE NOT NULL DEFAULT CURRENT_DATE,
  syarat_pembayaran VARCHAR(80),
  jatuh_tempo DATE,
  nsfp VARCHAR(60),
  subtotal NUMERIC(18,2) NOT NULL DEFAULT 0,
  diskon_nominal NUMERIC(18,2) NOT NULL DEFAULT 0,
  ppn_persen NUMERIC(5,2) NOT NULL DEFAULT 0,
  ppn_nominal NUMERIC(18,2) NOT NULL DEFAULT 0,
  pph_jenis VARCHAR(40), -- NONE | PPH_21 | PPH_23 | PPH_4_2 | PPH_FINAL
  pph_persen NUMERIC(5,2) NOT NULL DEFAULT 0,
  pph_nominal NUMERIC(18,2) NOT NULL DEFAULT 0,
  pph_coa_id INT REFERENCES public.buku_besar_coa(id),
  total_dp_dialokasi NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_faktur NUMERIC(18,2) NOT NULL DEFAULT 0, -- gross (subtotal - diskon + ppn)
  total_net_hutang NUMERIC(18,2) NOT NULL DEFAULT 0, -- total_faktur - pph - dp_allocated
  total_terbayar NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_retur_potong NUMERIC(18,2) NOT NULL DEFAULT 0,
  sisa_hutang NUMERIC(18,2) NOT NULL DEFAULT 0,
  lampiran_url TEXT,
  catatan TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'DRAFT', -- DRAFT | BELUM_LUNAS | DIBAYAR_SEBAGIAN | LUNAS | BATAL
  jurnal_id INT REFERENCES public.buku_besar_jurnal(id),
  created_by INT REFERENCES public.pengguna(id),
  posted_by INT REFERENCES public.pengguna(id),
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pembelian_faktur_vendor_no
  ON public.pembelian_faktur(vendor_id, no_faktur_vendor)
  WHERE no_faktur_vendor IS NOT NULL AND no_faktur_vendor <> '' AND status <> 'BATAL';

CREATE TABLE IF NOT EXISTS public.pembelian_faktur_detail (
  id SERIAL PRIMARY KEY,
  faktur_id INT NOT NULL REFERENCES public.pembelian_faktur(id) ON DELETE CASCADE,
  po_detail_id INT REFERENCES public.pembelian_po_detail(id),
  grn_detail_id INT REFERENCES public.pembelian_grn_detail(id),
  barang_id INT REFERENCES public.barang(id),
  coa_id INT NOT NULL REFERENCES public.buku_besar_coa(id),
  nama_barang VARCHAR(250) NOT NULL,
  qty NUMERIC(14,2) NOT NULL DEFAULT 1,
  satuan VARCHAR(40) NOT NULL DEFAULT 'Pcs',
  harga_satuan NUMERIC(18,2) NOT NULL DEFAULT 0,
  diskon_persen NUMERIC(5,2) NOT NULL DEFAULT 0,
  subtotal NUMERIC(18,2) NOT NULL DEFAULT 0,
  is_fixed_asset BOOLEAN NOT NULL DEFAULT false,
  catatan TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pembelian_faktur_dp (
  id SERIAL PRIMARY KEY,
  faktur_id INT NOT NULL REFERENCES public.pembelian_faktur(id) ON DELETE CASCADE,
  dp_id INT NOT NULL REFERENCES public.pembelian_dp(id),
  nominal_dialokasi NUMERIC(18,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Pembayaran Pembelian (Vendor Payment)
CREATE TABLE IF NOT EXISTS public.pembelian_pembayaran (
  id SERIAL PRIMARY KEY,
  nomor_pembayaran VARCHAR(40) NOT NULL UNIQUE,
  vendor_id INT NOT NULL REFERENCES public.master_vendor(id),
  satelit_id INT NOT NULL REFERENCES public.satelit(id),
  kas_bank_coa_id INT NOT NULL REFERENCES public.buku_besar_coa(id),
  tanggal_bayar DATE NOT NULL DEFAULT CURRENT_DATE,
  metode_pembayaran VARCHAR(40) NOT NULL DEFAULT 'Transfer Bank',
  bank_ref_no VARCHAR(100),
  total_alokasi NUMERIC(18,2) NOT NULL DEFAULT 0,
  biaya_admin_bank NUMERIC(18,2) NOT NULL DEFAULT 0,
  admin_bank_coa_id INT REFERENCES public.buku_besar_coa(id),
  total_dibayar NUMERIC(18,2) NOT NULL DEFAULT 0,
  bukti_transfer_url TEXT,
  catatan TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'DRAFT', -- DRAFT | MENUNGGU_VERIFIKASI | SUKSES | BATAL
  jurnal_id INT REFERENCES public.buku_besar_jurnal(id),
  kas_bank_transaksi_id INT REFERENCES public.kas_bank_transaksi(id),
  created_by INT REFERENCES public.pengguna(id),
  verified_by INT REFERENCES public.pengguna(id),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pembelian_pembayaran_detail (
  id SERIAL PRIMARY KEY,
  pembayaran_id INT NOT NULL REFERENCES public.pembelian_pembayaran(id) ON DELETE CASCADE,
  faktur_id INT NOT NULL REFERENCES public.pembelian_faktur(id),
  nominal_alokasi NUMERIC(18,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Retur Pembelian (Purchase Return)
CREATE TABLE IF NOT EXISTS public.pembelian_retur (
  id SERIAL PRIMARY KEY,
  nomor_retur VARCHAR(40) NOT NULL UNIQUE,
  grn_id INT NOT NULL REFERENCES public.pembelian_grn(id),
  faktur_id INT REFERENCES public.pembelian_faktur(id),
  vendor_id INT NOT NULL REFERENCES public.master_vendor(id),
  satelit_id INT NOT NULL REFERENCES public.satelit(id),
  sublokasi_id INT REFERENCES public.master_sublokasi(id),
  tanggal_retur DATE NOT NULL DEFAULT CURRENT_DATE,
  resolusi VARCHAR(30) NOT NULL DEFAULT 'POTONG_HUTANG', -- POTONG_HUTANG | REFUND | TUKAR_BARANG
  kas_bank_coa_id INT REFERENCES public.buku_besar_coa(id),
  no_surat_jalan_retur VARCHAR(100),
  dokumen_credit_note VARCHAR(100),
  info_kurir VARCHAR(150),
  total_qty NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_nilai NUMERIC(18,2) NOT NULL DEFAULT 0,
  catatan TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'DRAFT', -- DRAFT | MENUNGGU_PICKUP | SELESAI | BATAL
  jurnal_id INT REFERENCES public.buku_besar_jurnal(id),
  kas_bank_transaksi_id INT REFERENCES public.kas_bank_transaksi(id),
  created_by INT REFERENCES public.pengguna(id),
  posted_by INT REFERENCES public.pengguna(id),
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pembelian_retur_detail (
  id SERIAL PRIMARY KEY,
  retur_id INT NOT NULL REFERENCES public.pembelian_retur(id) ON DELETE CASCADE,
  grn_detail_id INT NOT NULL REFERENCES public.pembelian_grn_detail(id),
  barang_id INT REFERENCES public.barang(id),
  coa_id INT REFERENCES public.buku_besar_coa(id),
  nama_barang VARCHAR(250) NOT NULL,
  satuan VARCHAR(40) NOT NULL DEFAULT 'Pcs',
  qty_diterima NUMERIC(14,2) NOT NULL DEFAULT 0,
  qty_retur NUMERIC(14,2) NOT NULL DEFAULT 0,
  harga_satuan NUMERIC(18,2) NOT NULL DEFAULT 0,
  subtotal NUMERIC(18,2) NOT NULL DEFAULT 0,
  alasan_retur VARCHAR(80) NOT NULL, -- Rusak / Cacat Produksi | Tidak Sesuai Spesifikasi | Kelebihan Pengiriman | Dokumen Tidak Lengkap | Salah Kirim | Lainnya
  catatan TEXT,
  foto_bukti_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Dedicated Audit Log for Pembelian P2P
CREATE TABLE IF NOT EXISTS public.pembelian_audit_log (
  id SERIAL PRIMARY KEY,
  modul VARCHAR(30) NOT NULL, -- PR | PO | GRN | DP | FAKTUR | PEMBAYARAN | RETUR
  ref_id INT NOT NULL,
  nomor_dokumen VARCHAR(60),
  aksi VARCHAR(40) NOT NULL,
  user_id INT REFERENCES public.pengguna(id),
  satelit_id INT REFERENCES public.satelit(id),
  keterangan TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helpful Indexes
CREATE INDEX IF NOT EXISTS idx_pembelian_pr_satelit_status ON public.pembelian_pr(satelit_id, status);
CREATE INDEX IF NOT EXISTS idx_pembelian_po_satelit_vendor ON public.pembelian_po(satelit_id, vendor_id, status);
CREATE INDEX IF NOT EXISTS idx_pembelian_grn_po_satelit ON public.pembelian_grn(po_id, satelit_id);
CREATE INDEX IF NOT EXISTS idx_pembelian_dp_po_vendor ON public.pembelian_dp(po_id, vendor_id, status);
CREATE INDEX IF NOT EXISTS idx_pembelian_faktur_vendor_status ON public.pembelian_faktur(vendor_id, satelit_id, status);
CREATE INDEX IF NOT EXISTS idx_pembelian_pembayaran_vendor ON public.pembelian_pembayaran(vendor_id, satelit_id, status);
CREATE INDEX IF NOT EXISTS idx_pembelian_retur_grn ON public.pembelian_retur(grn_id, satelit_id, status);
CREATE INDEX IF NOT EXISTS idx_pembelian_audit_ref ON public.pembelian_audit_log(modul, ref_id);

-- 9. Seed Permissions & Role Mappings
INSERT INTO public.permission (nama_permission, deskripsi) VALUES
  ('pembelian_view', 'Melihat daftar dan detail modul Pembelian (PR, PO, GRN, DP, Faktur, Pembayaran, Retur)'),
  ('pembelian_create', 'Membuat draft Purchase Request (PR) dan Purchase Order (PO)'),
  ('pembelian_approve', 'Menyetujui atau menolak PR/PO'),
  ('pembelian_receive', 'Mencatat penerimaan barang (GRN) dan retur barang'),
  ('pembelian_manage', 'Mengelola dan memposting DP, Faktur, Pembayaran, dan Retur Pembelian ke Jurnal')
ON CONFLICT (nama_permission) DO NOTHING;

-- SUPER_ADMIN & BENDAHARA_PUSAT: full pembelian permissions
INSERT INTO public.role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM public.role r
JOIN public.permission p ON p.nama_permission IN (
  'pembelian_view', 'pembelian_create', 'pembelian_approve', 'pembelian_receive', 'pembelian_manage'
)
WHERE r.nama_role IN ('SUPER_ADMIN', 'BENDAHARA_PUSAT')
ON CONFLICT DO NOTHING;

-- BENDAHARA_SATELIT & VOLUNTEER_BENDAHARA: view, create, receive, manage (scoped to own satelit unless multi_satelit_view)
INSERT INTO public.role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM public.role r
JOIN public.permission p ON p.nama_permission IN (
  'pembelian_view', 'pembelian_create', 'pembelian_receive', 'pembelian_manage'
)
WHERE r.nama_role IN ('BENDAHARA_SATELIT', 'VOLUNTEER_BENDAHARA')
ON CONFLICT DO NOTHING;

-- KETUA_SATELIT, GEMBALA_SIDANG, MAJELIS: view & approve
INSERT INTO public.role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM public.role r
JOIN public.permission p ON p.nama_permission IN ('pembelian_view', 'pembelian_approve')
WHERE r.nama_role IN ('KETUA_SATELIT', 'GEMBALA_SIDANG', 'MAJELIS')
ON CONFLICT DO NOTHING;

-- SEKRETARIS_PUSAT, SEKRETARIS_SATELIT, ADMIN_SATELIT: view, create, receive
INSERT INTO public.role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM public.role r
JOIN public.permission p ON p.nama_permission IN ('pembelian_view', 'pembelian_create', 'pembelian_receive')
WHERE r.nama_role IN ('SEKRETARIS_PUSAT', 'SEKRETARIS_SATELIT', 'ADMIN_SATELIT')
ON CONFLICT DO NOTHING;
