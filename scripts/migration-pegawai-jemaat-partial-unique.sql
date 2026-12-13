-- Migration: Fix pegawai_jemaat_id_key unique constraint blocking active employee linking
-- when a duplicate employee record has already been marked as 'Resign'.
-- Run on Production Supabase ONLY when deploying Batch 1 to main.

ALTER TABLE public.pegawai DROP CONSTRAINT IF EXISTS pegawai_jemaat_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS pegawai_jemaat_id_aktif_uidx
  ON public.pegawai (jemaat_id)
  WHERE status_pegawai = 'Aktif' AND jemaat_id IS NOT NULL;
