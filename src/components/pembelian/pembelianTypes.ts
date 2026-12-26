// Shared TypeScript interfaces & constants for the Pembelian (Procure-to-Pay) module.

export type PrStatus =
  | 'DRAFT'
  | 'DIAJUKAN'
  | 'MENUNGGU_REVIEW'
  | 'DISETUJUI_SEBAGIAN'
  | 'DISETUJUI_PENUH'
  | 'DITOLAK'
  | 'BATAL';

export type PoStatus =
  | 'DRAFT'
  | 'DIPESAN'
  | 'DITERIMA_SEBAGIAN'
  | 'DITERIMA'
  | 'DITUTUP'
  | 'BATAL';

export type GrnStatus = 'DRAFT' | 'DITERIMA_SEBAGIAN' | 'DITERIMA' | 'BATAL';

export type GrnKondisi = 'Baik' | 'Tidak Sesuai PO' | 'Rusak Ringan' | 'Rusak Berat';

export type DpStatus =
  | 'DRAFT'
  | 'MENUNGGU_KONFIRMASI'
  | 'DIKONFIRMASI'
  | 'SEBAGIAN_DIPERHITUNGKAN'
  | 'DIPERHITUNGKAN'
  | 'BATAL';

export type FakturStatus = 'DRAFT' | 'BELUM_LUNAS' | 'DIBAYAR_SEBAGIAN' | 'LUNAS' | 'BATAL';

export type PphJenis = 'NONE' | 'PPH_21' | 'PPH_23' | 'PPH_4_2' | 'PPH_FINAL';

export type PembayaranStatus = 'DRAFT' | 'MENUNGGU_VERIFIKASI' | 'SUKSES' | 'BATAL';

export type ReturStatus = 'DRAFT' | 'MENUNGGU_PICKUP' | 'SELESAI' | 'BATAL';

export type ReturResolusi = 'POTONG_HUTANG' | 'REFUND' | 'TUKAR_BARANG';

export const RETUR_ALASAN_OPTIONS = [
  'Rusak / Cacat Produksi',
  'Tidak Sesuai Spesifikasi',
  'Kelebihan Pengiriman',
  'Dokumen Tidak Lengkap',
  'Salah Kirim',
  'Lainnya',
] as const;

export type ReturAlasan = (typeof RETUR_ALASAN_OPTIONS)[number];

export const GRN_KONDISI_OPTIONS: readonly GrnKondisi[] = [
  'Baik',
  'Tidak Sesuai PO',
  'Rusak Ringan',
  'Rusak Berat',
] as const;

export const PPH_JENIS_OPTIONS: readonly { value: PphJenis; label: string; defaultPersen: number }[] = [
  { value: 'NONE', label: 'Tanpa PPh', defaultPersen: 0 },
  { value: 'PPH_21', label: 'PPh 21', defaultPersen: 2.5 },
  { value: 'PPH_23', label: 'PPh 23', defaultPersen: 2 },
  { value: 'PPH_4_2', label: 'PPh 4 (2)', defaultPersen: 10 },
  { value: 'PPH_FINAL', label: 'PPh Final', defaultPersen: 0.5 },
] as const;

export const METODE_PEMBAYARAN_OPTIONS = [
  'Transfer Bank',
  'Tunai / Kas',
  'Giro / Cek',
  'Virtual Account',
  'QRIS',
] as const;

export interface PembelianAuditLogRow {
  id: number;
  modul: string;
  ref_id: number;
  nomor_dokumen: string | null;
  aksi: string;
  user_id: number | null;
  user_name?: string | null;
  satelit_id: number | null;
  keterangan: string | null;
  created_at: string;
}

// ── PR ─────────────────────────────────────────────────────────
export interface PrDetailRow {
  id: number;
  pr_id: number;
  barang_id: number | null;
  barang_kode?: string | null;
  barang_nama_master?: string | null;
  coa_id: number | null;
  coa_kode?: string | null;
  coa_nama?: string | null;
  preferred_vendor_id: number | null;
  preferred_vendor_nama?: string | null;
  nama_barang: string;
  qty: number;
  qty_dipesan: number;
  satuan: string;
  estimasi_harga: number;
  subtotal: number;
  alasan: string | null;
  lampiran_url: string | null;
  is_approved: boolean;
  created_at: string;
}

export interface PrHeaderRow {
  id: number;
  nomor_pr: string;
  satelit_id: number;
  nama_satelit?: string | null;
  komisi_id: number | null;
  nama_komisi?: string | null;
  anggaran_id: string | null;
  kode_anggaran?: string | null;
  nama_anggaran?: string | null;
  tanggal_request: string;
  tanggal_dibutuhkan: string | null;
  keterangan: string | null;
  total_estimasi: number;
  status: PrStatus;
  pemohon_id: number | null;
  pemohon_name?: string | null;
  disetujui_oleh: number | null;
  disetujui_name?: string | null;
  disetujui_at: string | null;
  catatan_approval: string | null;
  jumlah_item?: number;
  created_at: string;
  updated_at: string;
  details?: PrDetailRow[];
  audit_logs?: PembelianAuditLogRow[];
}

export interface PrDetailInput {
  barang_id?: number | null;
  coa_id?: number | null;
  preferred_vendor_id?: number | null;
  nama_barang: string;
  qty: number;
  satuan?: string;
  estimasi_harga: number;
  alasan?: string | null;
  lampiran_url?: string | null;
}

export interface PrUpsertInput {
  satelit_id: number;
  komisi_id?: number | null;
  anggaran_id?: string | null;
  tanggal_request: string;
  tanggal_dibutuhkan?: string | null;
  keterangan?: string | null;
  details: PrDetailInput[];
}

// ── PO ─────────────────────────────────────────────────────────
export interface PoDetailRow {
  id: number;
  po_id: number;
  pr_detail_id: number | null;
  nomor_pr?: string | null;
  barang_id: number | null;
  barang_kode?: string | null;
  coa_id: number | null;
  coa_kode?: string | null;
  coa_nama?: string | null;
  nama_barang: string;
  qty: number;
  qty_diterima: number;
  qty_ditagih: number;
  satuan: string;
  harga_satuan: number;
  diskon_persen: number;
  ppn_persen: number;
  subtotal: number;
  keterangan: string | null;
  created_at: string;
}

export interface PoHeaderRow {
  id: number;
  nomor_po: string;
  vendor_id: number;
  nama_vendor?: string | null;
  kode_vendor?: string | null;
  satelit_id: number;
  nama_satelit?: string | null;
  komisi_id: number | null;
  nama_komisi?: string | null;
  anggaran_id: string | null;
  kode_anggaran?: string | null;
  nama_anggaran?: string | null;
  tanggal_po: string;
  tanggal_kirim_diharapkan: string | null;
  syarat_pembayaran: string | null;
  alamat_pengiriman: string | null;
  keterangan: string | null;
  catatan_vendor: string | null;
  subtotal: number;
  diskon_nominal: number;
  ppn_persen: number;
  ppn_nominal: number;
  ongkos_kirim: number;
  total_po: number;
  total_dp: number;
  status: PoStatus;
  created_by: number | null;
  created_by_name?: string | null;
  approved_by: number | null;
  approved_by_name?: string | null;
  approved_at: string | null;
  jumlah_item?: number;
  total_qty?: number;
  total_qty_diterima?: number;
  created_at: string;
  updated_at: string;
  details?: PoDetailRow[];
  audit_logs?: PembelianAuditLogRow[];
}

export interface PoDetailInput {
  pr_detail_id?: number | null;
  barang_id?: number | null;
  coa_id?: number | null;
  nama_barang: string;
  qty: number;
  satuan?: string;
  harga_satuan: number;
  diskon_persen?: number;
  ppn_persen?: number;
  keterangan?: string | null;
}

export interface PoUpsertInput {
  vendor_id: number;
  satelit_id: number;
  komisi_id?: number | null;
  anggaran_id?: string | null;
  tanggal_po: string;
  tanggal_kirim_diharapkan?: string | null;
  syarat_pembayaran?: string | null;
  alamat_pengiriman?: string | null;
  keterangan?: string | null;
  catatan_vendor?: string | null;
  diskon_nominal?: number;
  ppn_persen?: number;
  ongkos_kirim?: number;
  details: PoDetailInput[];
}

// ── GRN ────────────────────────────────────────────────────────
export interface GrnDetailRow {
  id: number;
  grn_id: number;
  po_detail_id: number;
  barang_id: number | null;
  barang_kode?: string | null;
  coa_id?: number | null;
  harga_satuan?: number;
  nama_barang: string;
  satuan: string;
  qty_dipesan: number;
  qty_sebelumnya: number;
  qty_diterima_baik: number;
  qty_bermasalah: number;
  kondisi: GrnKondisi;
  catatan_kondisi: string | null;
  foto_bukti_url: string | null;
  sync_inventaris: boolean;
  synced_barang_id: number | null;
  synced_barang_kode?: string | null;
  created_at: string;
}

export interface GrnHeaderRow {
  id: number;
  nomor_grn: string;
  po_id: number;
  nomor_po?: string | null;
  vendor_id: number;
  nama_vendor?: string | null;
  satelit_id: number;
  nama_satelit?: string | null;
  sublokasi_id: number | null;
  nama_sublokasi?: string | null;
  tanggal_terima: string;
  no_surat_jalan: string | null;
  lampiran_url: string | null;
  catatan_umum: string | null;
  status: GrnStatus;
  penerima_id: number | null;
  penerima_name?: string | null;
  posted_at: string | null;
  jumlah_item?: number;
  total_qty_baik?: number;
  total_qty_bermasalah?: number;
  created_at: string;
  updated_at: string;
  details?: GrnDetailRow[];
  audit_logs?: PembelianAuditLogRow[];
}

export interface GrnDetailInput {
  po_detail_id: number;
  barang_id?: number | null;
  nama_barang?: string;
  satuan?: string;
  qty_diterima_baik: number;
  qty_bermasalah?: number;
  kondisi?: GrnKondisi;
  catatan_kondisi?: string | null;
  foto_bukti_url?: string | null;
  sync_inventaris?: boolean;
  kategori_barang_id?: number | null;
}

export interface GrnUpsertInput {
  po_id: number;
  sublokasi_id?: number | null;
  tanggal_terima: string;
  no_surat_jalan?: string | null;
  lampiran_url?: string | null;
  catatan_umum?: string | null;
  details: GrnDetailInput[];
}

// ── DP ─────────────────────────────────────────────────────────
export interface DpRow {
  id: number;
  nomor_dp: string;
  po_id: number;
  nomor_po?: string | null;
  total_po?: number;
  po_total_dp?: number;
  vendor_id: number;
  nama_vendor?: string | null;
  satelit_id: number;
  nama_satelit?: string | null;
  tanggal_dokumen: string;
  tanggal_bayar: string | null;
  kas_bank_coa_id: number;
  kas_bank_kode?: string | null;
  kas_bank_nama?: string | null;
  dp_coa_id: number;
  dp_coa_kode?: string | null;
  dp_coa_nama?: string | null;
  metode_pembayaran: string;
  bank_ref_no: string | null;
  nominal_dp: number;
  nominal_teralokasi: number;
  sisa_dp?: number;
  bukti_transfer_url: string | null;
  catatan: string | null;
  status: DpStatus;
  jurnal_id: number | null;
  jurnal_nomor_referensi?: string | null;
  kas_bank_transaksi_id: number | null;
  created_by: number | null;
  created_by_name?: string | null;
  confirmed_by: number | null;
  confirmed_by_name?: string | null;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
  audit_logs?: PembelianAuditLogRow[];
}

export interface DpUpsertInput {
  po_id: number;
  tanggal_dokumen: string;
  tanggal_bayar?: string | null;
  kas_bank_coa_id: number;
  dp_coa_id?: number | null;
  metode_pembayaran?: string;
  bank_ref_no?: string | null;
  nominal_dp: number;
  bukti_transfer_url?: string | null;
  catatan?: string | null;
}

// ── FAKTUR ─────────────────────────────────────────────────────
export interface FakturDetailRow {
  id: number;
  faktur_id: number;
  po_detail_id: number | null;
  grn_detail_id: number | null;
  barang_id: number | null;
  coa_id: number;
  coa_kode?: string | null;
  coa_nama?: string | null;
  nama_barang: string;
  qty: number;
  satuan: string;
  harga_satuan: number;
  diskon_persen: number;
  subtotal: number;
  is_fixed_asset: boolean;
  catatan: string | null;
  created_at: string;
}

export interface FakturDpRow {
  id: number;
  faktur_id: number;
  dp_id: number;
  nomor_dp?: string | null;
  dp_coa_id?: number;
  nominal_dp?: number;
  nominal_teralokasi?: number;
  nominal_dialokasi: number;
  created_at: string;
}

export interface FakturHeaderRow {
  id: number;
  nomor_faktur: string;
  no_faktur_vendor: string | null;
  po_id: number | null;
  nomor_po?: string | null;
  grn_id: number | null;
  nomor_grn?: string | null;
  vendor_id: number;
  nama_vendor?: string | null;
  satelit_id: number;
  nama_satelit?: string | null;
  komisi_id: number | null;
  nama_komisi?: string | null;
  anggaran_id: string | null;
  kode_anggaran?: string | null;
  kegiatan_id: number | null;
  nama_kegiatan?: string | null;
  ap_coa_id: number;
  ap_coa_kode?: string | null;
  ap_coa_nama?: string | null;
  tanggal_faktur: string;
  posting_date: string;
  syarat_pembayaran: string | null;
  jatuh_tempo: string | null;
  nsfp: string | null;
  subtotal: number;
  diskon_nominal: number;
  ppn_persen: number;
  ppn_nominal: number;
  pph_jenis: PphJenis | null;
  pph_persen: number;
  pph_nominal: number;
  pph_coa_id: number | null;
  pph_coa_kode?: string | null;
  pph_coa_nama?: string | null;
  total_dp_dialokasi: number;
  total_faktur: number;
  total_net_hutang: number;
  total_terbayar: number;
  total_retur_potong: number;
  sisa_hutang: number;
  lampiran_url: string | null;
  catatan: string | null;
  status: FakturStatus;
  jurnal_id: number | null;
  jurnal_nomor_referensi?: string | null;
  created_by: number | null;
  created_by_name?: string | null;
  posted_by: number | null;
  posted_by_name?: string | null;
  posted_at: string | null;
  jumlah_item?: number;
  created_at: string;
  updated_at: string;
  details?: FakturDetailRow[];
  dp_allocations?: FakturDpRow[];
  audit_logs?: PembelianAuditLogRow[];
}

export interface FakturDetailInput {
  po_detail_id?: number | null;
  grn_detail_id?: number | null;
  barang_id?: number | null;
  coa_id: number;
  nama_barang: string;
  qty: number;
  satuan?: string;
  harga_satuan: number;
  diskon_persen?: number;
  is_fixed_asset?: boolean;
  catatan?: string | null;
}

export interface FakturDpInput {
  dp_id: number;
  nominal_dialokasi: number;
}

export interface FakturUpsertInput {
  no_faktur_vendor?: string | null;
  po_id?: number | null;
  grn_id?: number | null;
  vendor_id: number;
  satelit_id: number;
  komisi_id?: number | null;
  anggaran_id?: string | null;
  kegiatan_id?: number | null;
  ap_coa_id?: number | null;
  tanggal_faktur: string;
  posting_date?: string;
  syarat_pembayaran?: string | null;
  jatuh_tempo?: string | null;
  nsfp?: string | null;
  diskon_nominal?: number;
  ppn_persen?: number;
  pph_jenis?: PphJenis | null;
  pph_persen?: number;
  pph_coa_id?: number | null;
  lampiran_url?: string | null;
  catatan?: string | null;
  details: FakturDetailInput[];
  dp_allocations?: FakturDpInput[];
}

// ── PEMBAYARAN ─────────────────────────────────────────────────
export interface PembayaranDetailRow {
  id: number;
  pembayaran_id: number;
  faktur_id: number;
  nomor_faktur?: string | null;
  no_faktur_vendor?: string | null;
  tanggal_faktur?: string | null;
  jatuh_tempo?: string | null;
  total_faktur?: number;
  sisa_hutang?: number;
  nominal_alokasi: number;
  created_at: string;
}

export interface PembayaranHeaderRow {
  id: number;
  nomor_pembayaran: string;
  vendor_id: number;
  nama_vendor?: string | null;
  satelit_id: number;
  nama_satelit?: string | null;
  kas_bank_coa_id: number;
  kas_bank_kode?: string | null;
  kas_bank_nama?: string | null;
  tanggal_bayar: string;
  metode_pembayaran: string;
  bank_ref_no: string | null;
  total_alokasi: number;
  biaya_admin_bank: number;
  admin_bank_coa_id: number | null;
  admin_bank_kode?: string | null;
  admin_bank_nama?: string | null;
  total_dibayar: number;
  bukti_transfer_url: string | null;
  catatan: string | null;
  status: PembayaranStatus;
  jurnal_id: number | null;
  jurnal_nomor_referensi?: string | null;
  kas_bank_transaksi_id: number | null;
  created_by: number | null;
  created_by_name?: string | null;
  verified_by: number | null;
  verified_by_name?: string | null;
  verified_at: string | null;
  jumlah_faktur?: number;
  created_at: string;
  updated_at: string;
  details?: PembayaranDetailRow[];
  audit_logs?: PembelianAuditLogRow[];
}

export interface PembayaranDetailInput {
  faktur_id: number;
  nominal_alokasi: number;
}

export interface PembayaranUpsertInput {
  vendor_id: number;
  satelit_id: number;
  kas_bank_coa_id: number;
  tanggal_bayar: string;
  metode_pembayaran?: string;
  bank_ref_no?: string | null;
  biaya_admin_bank?: number;
  admin_bank_coa_id?: number | null;
  bukti_transfer_url?: string | null;
  catatan?: string | null;
  details: PembayaranDetailInput[];
}

// ── RETUR ──────────────────────────────────────────────────────
export interface ReturDetailRow {
  id: number;
  retur_id: number;
  grn_detail_id: number;
  barang_id: number | null;
  coa_id: number | null;
  coa_kode?: string | null;
  coa_nama?: string | null;
  nama_barang: string;
  satuan: string;
  qty_diterima: number;
  qty_retur: number;
  harga_satuan: number;
  subtotal: number;
  alasan_retur: string;
  catatan: string | null;
  foto_bukti_url: string | null;
  created_at: string;
}

export interface ReturHeaderRow {
  id: number;
  nomor_retur: string;
  grn_id: number;
  nomor_grn?: string | null;
  faktur_id: number | null;
  nomor_faktur?: string | null;
  vendor_id: number;
  nama_vendor?: string | null;
  satelit_id: number;
  nama_satelit?: string | null;
  sublokasi_id: number | null;
  nama_sublokasi?: string | null;
  tanggal_retur: string;
  resolusi: ReturResolusi;
  kas_bank_coa_id: number | null;
  kas_bank_kode?: string | null;
  kas_bank_nama?: string | null;
  no_surat_jalan_retur: string | null;
  dokumen_credit_note: string | null;
  info_kurir: string | null;
  total_qty: number;
  total_nilai: number;
  catatan: string | null;
  status: ReturStatus;
  jurnal_id: number | null;
  jurnal_nomor_referensi?: string | null;
  kas_bank_transaksi_id: number | null;
  created_by: number | null;
  created_by_name?: string | null;
  posted_by: number | null;
  posted_by_name?: string | null;
  posted_at: string | null;
  jumlah_item?: number;
  created_at: string;
  updated_at: string;
  details?: ReturDetailRow[];
  audit_logs?: PembelianAuditLogRow[];
}

export interface ReturDetailInput {
  grn_detail_id: number;
  barang_id?: number | null;
  coa_id?: number | null;
  nama_barang?: string;
  satuan?: string;
  qty_retur: number;
  harga_satuan?: number;
  alasan_retur: string;
  catatan?: string | null;
  foto_bukti_url?: string | null;
}

export interface ReturUpsertInput {
  grn_id: number;
  faktur_id?: number | null;
  sublokasi_id?: number | null;
  tanggal_retur: string;
  resolusi: ReturResolusi;
  kas_bank_coa_id?: number | null;
  no_surat_jalan_retur?: string | null;
  dokumen_credit_note?: string | null;
  info_kurir?: string | null;
  catatan?: string | null;
  details: ReturDetailInput[];
}

// ── OPTIONS / DEFAULTS ─────────────────────────────────────────
export interface PembelianDefaults {
  dp_coa_id: number | null;
  persediaan_coa_id: number | null;
  ap_coa_id: number | null;
  pph_21_coa_id: number | null;
  pph_23_coa_id: number | null;
  pph_4_2_coa_id: number | null;
  pph_final_coa_id: number | null;
  admin_bank_coa_id: number | null;
  coa_map: Record<string, { id: number; kode_akun: string; nama_akun: string }>;
}

export interface PembelianListMeta {
  total: number;
  limit: number;
  offset: number;
  summary?: Record<string, number>;
}
