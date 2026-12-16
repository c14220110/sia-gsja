-- Migration: Add jenis_pemeliharaan column for Figma Maintenance Tidak Rutin tab
-- Target: Staging DB (unqbekiwjzaundmdlfxo) first; apply to Production before merging main.

ALTER TABLE public.maintenance_barang
  ADD COLUMN IF NOT EXISTS jenis_pemeliharaan VARCHAR(150);
