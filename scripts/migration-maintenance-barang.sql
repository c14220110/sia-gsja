-- Migration: Create maintenance_barang table for Aset Maintenance module (Batch A)
-- Run on Production Supabase ONLY when deploying Batch A to main.

CREATE TABLE IF NOT EXISTS public.maintenance_barang (
  id SERIAL PRIMARY KEY,
  barang_id INTEGER NOT NULL REFERENCES public.barang(id),
  jenis_maintenance VARCHAR(30) NOT NULL,
  tanggal_pengajuan DATE NOT NULL DEFAULT CURRENT_DATE,
  tanggal_mulai DATE,
  tanggal_selesai DATE,
  vendor_teknisi VARCHAR(200),
  estimasi_biaya NUMERIC(15,2) DEFAULT 0,
  urgensi VARCHAR(30),
  deskripsi_masalah TEXT,
  rincian_aktivitas JSONB NOT NULL DEFAULT '[]'::jsonb,
  detail_kendaraan JSONB NOT NULL DEFAULT '{}'::jsonb,
  foto_bukti TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'Menunggu',
  dicatat_oleh INTEGER REFERENCES public.pengguna(id),
  disetujui_oleh INTEGER REFERENCES public.pengguna(id),
  catatan_approval TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_maintenance_barang_barang_id ON public.maintenance_barang(barang_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_barang_status ON public.maintenance_barang(status);
