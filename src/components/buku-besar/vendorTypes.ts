export interface VendorPicItem {
  nama: string;
  jabatan?: string;
  email?: string;
  no_hp?: string;
}

export interface VendorItem {
  id: number;
  kode_vendor: string;
  nama_vendor: string;
  kategori: string | null;
  nama_kontak: string | null;
  no_hp: string | null;
  email: string | null;
  alamat: string | null;
  kota: string | null;
  npwp: string | null;
  syarat_pembayaran: string | null;
  nama_bank: string | null;
  no_rekening: string | null;
  atas_nama_rekening: string | null;
  nama_npwp: string | null;
  alamat_faktur_pajak: string | null;
  tipe_ppn: string | null;
  default_pph: string | null;
  batas_hutang: number | string | null;
  mata_uang: string | null;
  tipe_vendor: string | null;
  akun_hutang_id: number | null;
  akun_hutang_kode?: string | null;
  akun_hutang_nama?: string | null;
  pic_list?: VendorPicItem[];
  catatan: string | null;
  status: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  jumlah_transaksi?: number;
  total_transaksi?: number | string;
}

export interface VendorHistoryRow {
  id: number;
  no_referensi: string;
  tanggal_transaksi: string;
  deskripsi_umum: string;
  status: string;
  total_debit: number | string;
  total_kredit: number | string;
  nama_satelit: string | null;
}

export interface VendorDetailData extends VendorItem {
  histori_transaksi: VendorHistoryRow[];
}

export interface CoaOption {
  id: number;
  kode_akun: string;
  nama_akun: string;
  tipe_akun?: string;
  is_active?: boolean;
}

export interface VendorFormState {
  id: number;
  kode_vendor: string;
  nama_vendor: string;
  kategori: string;
  nama_kontak: string;
  no_hp: string;
  email: string;
  alamat: string;
  kota: string;
  npwp: string;
  syarat_pembayaran: string;
  nama_bank: string;
  no_rekening: string;
  atas_nama_rekening: string;
  nama_npwp: string;
  alamat_faktur_pajak: string;
  tipe_ppn: string;
  default_pph: string;
  batas_hutang: string;
  mata_uang: string;
  tipe_vendor: string;
  akun_hutang_id: string;
  pic_list: VendorPicItem[];
  catatan: string;
  status: string;
}

export const EMPTY_VENDOR_FORM: VendorFormState = {
  id: 0,
  kode_vendor: '',
  nama_vendor: '',
  kategori: 'Elektronik & Maintenance',
  nama_kontak: '',
  no_hp: '',
  email: '',
  alamat: '',
  kota: '',
  npwp: '',
  syarat_pembayaran: 'Net 30',
  nama_bank: 'BCA',
  no_rekening: '',
  atas_nama_rekening: '',
  nama_npwp: '',
  alamat_faktur_pajak: '',
  tipe_ppn: 'Non-PKP / Tanpa PPN',
  default_pph: 'Tanpa PPh',
  batas_hutang: '0',
  mata_uang: 'IDR — Rupiah Indonesia',
  tipe_vendor: 'Supplier (Pemasok Barang)',
  akun_hutang_id: '',
  pic_list: [],
  catatan: '',
  status: 'AKTIF',
};

export const KATEGORI_OPTIONS = [
  'Elektronik & Maintenance',
  'ATK & Perlengkapan',
  'Konstruksi & Renovasi',
  'Konsumsi & Katering',
  'Jasa & Konsultasi',
  'Perlengkapan Ibadah',
  'Lainnya',
];

export const SYARAT_PEMBAYARAN_OPTIONS = [
  'COD / Tunai',
  'Net 7',
  'Net 14',
  'Net 30',
  'Net 45',
  'Net 60',
];

export const BANK_OPTIONS = [
  'BCA',
  'Mandiri',
  'BRI',
  'BNI',
  'CIMB Niaga',
  'BSI',
  'Permata',
  'Danamon',
  'OCBC NISP',
  'Lainnya',
];

export const TIPE_PPN_OPTIONS = [
  'Non-PKP / Tanpa PPN',
  'PPN 11% — Eksklusif',
  'PPN 11% — Inklusif',
];

export const DEFAULT_PPH_OPTIONS = [
  'Tanpa PPh',
  'PPh 21',
  'PPh 22',
  'PPh 23 — 2% (Jasa)',
  'PPh 4(2) Final',
];

export const MATA_UANG_OPTIONS = [
  'IDR — Rupiah Indonesia',
  'USD — US Dollar',
  'SGD — Singapore Dollar',
];

export const TIPE_VENDOR_OPTIONS = [
  'Supplier (Pemasok Barang)',
  'Vendor Jasa / Kontraktor',
  'Supplier & Jasa',
];

export const STATUS_VENDOR_OPTIONS = ['AKTIF', 'MENUNGGU', 'NON-AKTIF'];

export function formatRupiah(val: number | string | null | undefined): string {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return 'Rp 0';
  return `Rp ${num.toLocaleString('id-ID')}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
