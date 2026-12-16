-- Migration: Align master_vendor with Figma 7-section Vendor & Supplier specification
-- Target: Staging DB (unqbekiwjzaundmdlfxo) first; apply to Production before merging main.

ALTER TABLE public.master_vendor
  ADD COLUMN IF NOT EXISTS nama_kontak VARCHAR(150),
  ADD COLUMN IF NOT EXISTS kota VARCHAR(100),
  ADD COLUMN IF NOT EXISTS syarat_pembayaran VARCHAR(80),
  ADD COLUMN IF NOT EXISTS nama_npwp VARCHAR(200),
  ADD COLUMN IF NOT EXISTS alamat_faktur_pajak TEXT,
  ADD COLUMN IF NOT EXISTS tipe_ppn VARCHAR(80),
  ADD COLUMN IF NOT EXISTS default_pph VARCHAR(80),
  ADD COLUMN IF NOT EXISTS batas_hutang NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mata_uang VARCHAR(50) NOT NULL DEFAULT 'IDR — Rupiah Indonesia',
  ADD COLUMN IF NOT EXISTS tipe_vendor VARCHAR(80),
  ADD COLUMN IF NOT EXISTS akun_hutang_id INT REFERENCES public.buku_besar_coa(id),
  ADD COLUMN IF NOT EXISTS pic_list JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS catatan TEXT,
  ADD COLUMN IF NOT EXISTS status VARCHAR(30) NOT NULL DEFAULT 'AKTIF';

-- Sync status for existing rows based on is_active
UPDATE public.master_vendor
SET status = CASE WHEN is_active THEN 'AKTIF' ELSE 'NON-AKTIF' END
WHERE status IS NULL OR status = '';
