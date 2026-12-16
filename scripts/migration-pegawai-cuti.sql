-- Migration: Create pegawai_cuti table for HRD Form Cuti module (Batch B)
-- Run on Production Supabase ONLY when deploying Batch B to main.

CREATE TABLE IF NOT EXISTS public.pegawai_cuti (
  id SERIAL PRIMARY KEY,
  pegawai_id INTEGER NOT NULL REFERENCES public.pegawai(id),
  jenis_cuti VARCHAR(50) NOT NULL,
  tanggal_mulai DATE NOT NULL,
  tanggal_selesai DATE NOT NULL,
  jumlah_hari INTEGER NOT NULL DEFAULT 1,
  alasan TEXT NOT NULL,
  lampiran_url TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'Menunggu',
  diajukan_oleh INTEGER REFERENCES public.pengguna(id),
  disetujui_oleh INTEGER REFERENCES public.pengguna(id),
  catatan_approval TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pegawai_cuti_pegawai_id ON public.pegawai_cuti(pegawai_id);
CREATE INDEX IF NOT EXISTS idx_pegawai_cuti_status ON public.pegawai_cuti(status);
