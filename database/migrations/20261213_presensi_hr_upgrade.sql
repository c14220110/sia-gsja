-- Migration: HR Presensi Portal Upgrade (Settings, Geofence Policies, R2 Zero-Orphan Support)
-- Target: Staging DB (unqbekiwjzaundmdlfxo) first; apply to Production before merging main.

CREATE TABLE IF NOT EXISTS public.presensi_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  face_match_threshold NUMERIC(4,2) NOT NULL DEFAULT 0.40,
  anti_fake_gps_enabled BOOLEAN NOT NULL DEFAULT true,
  late_cutoff_time VARCHAR(5) NOT NULL DEFAULT '08:15',
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  updated_by INT
);

INSERT INTO public.presensi_settings (id, face_match_threshold, anti_fake_gps_enabled, late_cutoff_time)
VALUES (1, 0.40, true, '08:15')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.pegawai
  ADD COLUMN IF NOT EXISTS presensi_lokasi_mode VARCHAR(20) NOT NULL DEFAULT 'ALL_SATELIT';

ALTER TABLE public.pegawai
  ADD COLUMN IF NOT EXISTS presensi_allowed_satelit_ids INTEGER[] NOT NULL DEFAULT '{}';
