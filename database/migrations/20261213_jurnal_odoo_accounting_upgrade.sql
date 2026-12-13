-- Migration: Odoo-style Accounting Upgrade (Master Vendor, Header Satelit Isolation on Jurnal Umum)
-- Target: Staging DB (unqbekiwjzaundmdlfxo) first; apply to Production before merging main.

CREATE TABLE IF NOT EXISTS public.master_vendor (
  id SERIAL PRIMARY KEY,
  kode_vendor VARCHAR(30),
  nama_vendor VARCHAR(200) NOT NULL,
  kategori VARCHAR(80),
  no_hp VARCHAR(40),
  email VARCHAR(120),
  alamat TEXT,
  nama_bank VARCHAR(80),
  no_rekening VARCHAR(60),
  atas_nama_rekening VARCHAR(120),
  npwp VARCHAR(40),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by INT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.buku_besar_jurnal
  ADD COLUMN IF NOT EXISTS satelit_id INT REFERENCES public.satelit(id);

ALTER TABLE public.buku_besar_jurnal
  ADD COLUMN IF NOT EXISTS vendor_id INT REFERENCES public.master_vendor(id);

ALTER TABLE public.buku_besar_jurnal_detail
  ADD COLUMN IF NOT EXISTS vendor_id INT REFERENCES public.master_vendor(id);

-- Backfill header satelit_id dari detail pertama yang memiliki satelit_id
UPDATE public.buku_besar_jurnal j
SET satelit_id = sub.satelit_id
FROM (
  SELECT DISTINCT ON (jurnal_id) jurnal_id, satelit_id
  FROM public.buku_besar_jurnal_detail
  WHERE satelit_id IS NOT NULL
  ORDER BY jurnal_id, id ASC
) sub
WHERE j.id = sub.jurnal_id
  AND j.satelit_id IS NULL;
