-- Migration: Separate late cutoff time for Pastoral staff (default 09:00 vs non-pastoral 08:15)
-- Target: Staging DB (unqbekiwjzaundmdlfxo) first; apply to Production before merging main.

ALTER TABLE public.presensi_settings
  ADD COLUMN IF NOT EXISTS late_cutoff_time_pastoral VARCHAR(5) NOT NULL DEFAULT '09:00';

UPDATE public.presensi_settings
SET late_cutoff_time_pastoral = '09:00'
WHERE late_cutoff_time_pastoral IS NULL OR late_cutoff_time_pastoral = '';

-- Allow Visit photo to be optional (album upload or no photo)
ALTER TABLE public.pegawai_kunjungan
  ALTER COLUMN selfie_url DROP NOT NULL;
