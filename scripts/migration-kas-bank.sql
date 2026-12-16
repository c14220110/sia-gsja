-- Migration: Create kas_bank_transaksi table for Kas & Bank module (Batch C)
-- Run on Production Supabase ONLY when deploying Batch C to main.

CREATE TABLE IF NOT EXISTS public.kas_bank_transaksi (
  id SERIAL PRIMARY KEY,
  nomor_dokumen VARCHAR(60) NOT NULL UNIQUE,
  jenis VARCHAR(30) NOT NULL,
  tanggal_transaksi DATE NOT NULL DEFAULT CURRENT_DATE,
  akun_kas_coa_id INTEGER NOT NULL REFERENCES public.buku_besar_coa(id),
  akun_tujuan_coa_id INTEGER REFERENCES public.buku_besar_coa(id),
  satelit_id INTEGER REFERENCES public.satelit(id),
  pihak_terkait VARCHAR(200),
  keterangan TEXT,
  rincian_baris JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_nominal NUMERIC(15,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'Posted',
  jurnal_id INTEGER REFERENCES public.buku_besar_jurnal(id),
  is_reconciled BOOLEAN NOT NULL DEFAULT false,
  reconciled_at TIMESTAMP WITHOUT TIME ZONE,
  reconciled_by INTEGER REFERENCES public.pengguna(id),
  created_by INTEGER REFERENCES public.pengguna(id),
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_kas_bank_transaksi_jenis ON public.kas_bank_transaksi(jenis);
CREATE INDEX IF NOT EXISTS idx_kas_bank_transaksi_tanggal ON public.kas_bank_transaksi(tanggal_transaksi);
CREATE INDEX IF NOT EXISTS idx_kas_bank_transaksi_akun_kas ON public.kas_bank_transaksi(akun_kas_coa_id);
