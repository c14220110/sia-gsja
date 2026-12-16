'use client';

import { useState, useEffect } from 'react';

const APPROVER_ROLES = new Set([
  'SUPER_ADMIN',
  'GEMBALA_SIDANG',
  'MAJELIS',
  'KETUA_SATELIT',
  'WAKIL_KETUA_SATELIT',
  'BENDAHARA_PUSAT',
  'SEKRETARIS_PUSAT',
]);

export function canApproveInventarisClient(userData: any): boolean {
  if (!userData) return false;
  if (userData.is_super_admin) return true;
  const normalized = (userData.role_name || '').trim().toUpperCase().replace(/\s+/g, '_');
  return APPROVER_ROLES.has(normalized);
}

export function fotoUrlToProxy(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, 'http://localhost');
    const key = parsed.searchParams.get('key') || parsed.pathname.replace(/^\/+/, '');
    if (!key.startsWith('inventaris/')) return null;
    return `/api/inventaris/image?key=${encodeURIComponent(key)}`;
  } catch {
    return null;
  }
}

export function formatTanggalId(val?: string | null): string {
  if (!val) return '-';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function WorkflowStatusBadge({ status }: { status?: string }) {
  const styles: Record<string, string> = {
    Menunggu: 'bg-amber-50 text-amber-700 border-amber-200',
    Diproses: 'bg-sky-50 text-sky-700 border-sky-200',
    Dipinjam: 'bg-purple-50 text-purple-700 border-purple-200',
    Dikembalikan: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Selesai: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Ditolak: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${styles[status || ''] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
      {status || '-'}
    </span>
  );
}

export interface PickedAsset {
  id: number;
  kode_barang: string;
  nama: string;
  merk?: string | null;
  kondisi?: string | null;
  status?: string | null;
  nama_kategori?: string | null;
  lokasi_nama_satelit?: string | null;
  lokasi_nama_sublokasi?: string | null;
}

export function AssetPicker({
  selectedItems,
  onAdd,
  onRemove,
  onlyTersedia = false,
  multiple = true,
  label = 'Pilih Aset',
}: {
  selectedItems: PickedAsset[];
  onAdd: (item: PickedAsset) => void;
  onRemove: (id: number) => void;
  onlyTersedia?: boolean;
  multiple?: boolean;
  label?: string;
}) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [results, setResults] = useState<PickedAsset[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let active = true;
    const fetchAssets = async () => {
      setLoading(true);
      try {
        const qp = new URLSearchParams({ limit: '25', offset: '0' });
        if (debounced.trim()) qp.set('search', debounced.trim());
        if (onlyTersedia) qp.set('status', 'Tersedia');
        const res = await fetch(`/api/inventaris?${qp.toString()}`);
        const json = await res.json();
        if (active && json.success) {
          const rows: PickedAsset[] = (json.data || []).filter((item: PickedAsset) => item.status !== 'Disposed');
          setResults(rows);
        }
      } catch (err) {
        console.error('[AssetPicker] fetch error:', err);
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchAssets();
    return () => { active = false; };
  }, [debounced, onlyTersedia]);

  const selectedIds = new Set(selectedItems.map((i) => i.id));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <label className="text-sm font-bold text-slate-700">{label} <span className="text-rose-500">*</span></label>
        <span className="text-xs font-semibold text-slate-500">{selectedItems.length} dipilih</span>
      </div>

      <div className="relative">
        <span className="material-icons-round text-slate-400 text-[18px] absolute left-3 top-1/2 -translate-y-1/2">search</span>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama, kode aset, merk, atau nomor seri..."
          className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
        />
      </div>

      <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white">
        {loading ? (
          <div className="p-3 text-xs text-slate-400 text-center">Mencari aset...</div>
        ) : results.length === 0 ? (
          <div className="p-3 text-xs text-slate-400 text-center">Tidak ada aset yang cocok</div>
        ) : (
          results.map((item) => {
            const isSelected = selectedIds.has(item.id);
            const disabled = isSelected || (!multiple && selectedItems.length >= 1);
            return (
              <div key={item.id} className="p-2.5 flex items-center justify-between gap-2 hover:bg-slate-50">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-800 truncate">{item.nama}</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {item.kode_barang} • {item.lokasi_nama_satelit || '-'} {item.lokasi_nama_sublokasi ? `(${item.lokasi_nama_sublokasi})` : ''} • {item.status}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onAdd(item)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold shrink-0 transition-colors ${
                    isSelected
                      ? 'bg-emerald-100 text-emerald-700 cursor-default'
                      : disabled
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-800 text-white hover:bg-slate-700'
                  }`}
                >
                  {isSelected ? 'Dipilih' : '+ Tambah'}
                </button>
              </div>
            );
          })
        )}
      </div>

      {selectedItems.length > 0 && (
        <div className="flex flex-col gap-1.5 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Daftar Aset Dipilih</div>
          <div className="flex flex-wrap gap-2">
            {selectedItems.map((item) => (
              <div key={item.id} className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-2.5 py-1 text-xs text-slate-700">
                <span className="font-semibold">{item.kode_barang}</span>
                <span className="text-slate-500 max-w-[180px] truncate">{item.nama}</span>
                <button type="button" onClick={() => onRemove(item.id)} className="text-rose-500 hover:text-rose-700 leading-none" title="Hapus">
                  <span className="material-icons-round text-[14px]">close</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function WorkflowDecisionModal({
  isOpen,
  title,
  subjectLabel,
  mode,
  note,
  onNoteChange,
  onConfirm,
  onClose,
}: {
  isOpen: boolean;
  title: string;
  subjectLabel: string;
  mode: 'approve' | 'reject';
  note: string;
  onNoteChange: (val: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  if (!isOpen) return null;
  const isApprove = mode === 'approve';
  return (
    <div className="fixed inset-0 z-[260] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <span className="material-icons-round text-[18px]">close</span>
          </button>
        </div>
        <div className="p-5 flex flex-col gap-4">
          <p className="text-sm text-slate-600">{subjectLabel}</p>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-700">Catatan Persetujuan / Penolakan (opsional)</label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => onNoteChange(e.target.value)}
              placeholder={isApprove ? 'Tambahkan catatan jika diperlukan...' : 'Jelaskan alasan penolakan...'}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>
        </div>
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-200/70">
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 rounded-lg text-sm font-bold text-white ${
              isApprove ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
            }`}
          >
            {isApprove ? 'Ya, Setujui' : 'Ya, Tolak'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function WorkflowPagination({
  currentPage,
  totalItems,
  limit,
  onPageChange,
}: {
  currentPage: number;
  totalItems: number;
  limit: number;
  onPageChange: (p: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  const start = totalItems === 0 ? 0 : (currentPage - 1) * limit + 1;
  const end = Math.min(totalItems, currentPage * limit);

  return (
    <div className="px-4 py-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
      <div>Menampilkan {start}–{end} dari {totalItems} data</div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600 disabled:opacity-40 hover:bg-slate-50"
        >
          Sebelumnya
        </button>
        <span className="font-semibold text-slate-700">Hal {currentPage} / {totalPages}</span>
        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600 disabled:opacity-40 hover:bg-slate-50"
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
}
