'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Drawer } from 'vaul';
import { Image as ImageIcon, MapPin, X, Loader2, Trash2, Upload } from 'lucide-react';
import type { SatelitGeofence } from '@/lib/geofence';

export interface VisitDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  satelits: SatelitGeofence[];
  coords: { lat: number; lng: number; accuracy: number } | null;
  pegawaiIdOverride?: number | null;
  onSuccess: (message: string) => void;
}

const KATEGORI_OPTIONS = [
  'Doa & Ibadah Satelit',
  'Kunjungan Jemaat / RS',
  'Konseling Pastoral',
  'Kunjungan Kedukaan / Doa',
  'Pelayanan Lapangan Lainnya',
];

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

async function compressVisitImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  return new Promise((resolve) => {
    const img = new window.Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const MAX_DIM = 1600;
      let { width, height } = img;
      if (width > MAX_DIM || height > MAX_DIM) {
        const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(file);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) return resolve(file);
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'visit-photo';
          resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() }));
        },
        'image/jpeg',
        0.82
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export const VisitDrawer: React.FC<VisitDrawerProps> = ({
  isOpen,
  onClose,
  satelits,
  coords,
  pegawaiIdOverride,
  onSuccess,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [kategori, setKategori] = useState(KATEGORI_OPTIONS[0]);
  const [locationType, setLocationType] = useState<'satelit' | 'bebas'>('satelit');
  const [satelitTujuanId, setSatelitTujuanId] = useState<string>(
    satelits[0]?.id ? String(satelits[0].id) : ''
  );
  const [lokasiBebas, setLokasiBebas] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!satelitTujuanId && satelits[0]?.id) {
      setSatelitTujuanId(String(satelits[0].id));
    }
  }, [satelits, satelitTujuanId]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleClearPhoto = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const normalizedType = file.type.toLowerCase();
    if (!ALLOWED_IMAGE_TYPES.includes(normalizedType)) {
      setErrorMsg('Format foto harus JPG, PNG, atau WebP.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setErrorMsg('Ukuran foto maksimal 5MB.');
      e.target.value = '';
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!coords) {
      setErrorMsg('Koordinat GPS wajib aktif sebelum mengirim kunjungan.');
      return;
    }
    if (!notes.trim()) {
      setErrorMsg('Catatan aktivitas pelayanan wajib diisi.');
      return;
    }
    if (locationType === 'bebas' && !lokasiBebas.trim()) {
      setErrorMsg('Isi nama lokasi kunjungan (misal: RS Siloam / Rumah Jemaat).');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('kategori', kategori);
      if (locationType === 'satelit' && satelitTujuanId) {
        fd.append('satelitTujuanId', satelitTujuanId);
      }
      if (locationType === 'bebas' && lokasiBebas.trim()) {
        fd.append('lokasiBebas', lokasiBebas.trim());
      }
      fd.append('lat', String(coords.lat));
      fd.append('lng', String(coords.lng));
      fd.append('accuracy', String(coords.accuracy));
      fd.append('notes', notes.trim());
      if (pegawaiIdOverride) {
        fd.append('pegawaiId', String(pegawaiIdOverride));
      }

      if (selectedFile) {
        const readyFile = await compressVisitImage(selectedFile);
        if (readyFile.size > MAX_PHOTO_BYTES) {
          throw new Error('Ukuran foto melebihi batas 5MB.');
        }
        fd.append('photo', readyFile);
      }

      const res = await fetch('/api/pegawai/presensi/visit', {
        method: 'POST',
        body: fd,
      });
      if (res.status === 413) {
        throw new Error('Ukuran foto terlalu besar untuk server (maks. 4MB).');
      }
      const rawText = await res.text();
      let json: { success?: boolean; message?: string } | null = null;
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error(res.ok ? 'Respons server tidak valid.' : `Gagal menyimpan kunjungan (HTTP ${res.status}).`);
      }
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || 'Gagal menyimpan kunjungan.');
      }

      handleClearPhoto();
      setNotes('');
      setLokasiBebas('');
      onSuccess(json.message || 'Kunjungan berhasil dicatat!');
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan kunjungan.';
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50" />
        <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 mx-auto max-w-md bg-white rounded-t-3xl outline-none shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
          <div className="mx-auto w-12 h-1.5 rounded-full bg-slate-300 mt-3 mb-1" />

          <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
            <div>
              <Drawer.Title className="text-base font-extrabold text-slate-900">
                Tambah Visit / Kunjungan Pastoral
              </Drawer.Title>
              <p className="text-xs text-slate-500 mt-0.5">
                GPS otomatis + catatan kegiatan · foto dari album (opsional)
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-3.5 overflow-y-auto">
            <div>
              <label className="text-xs font-bold text-slate-600 uppercase tracking-wide block mb-1">
                Kategori Pelayanan
              </label>
              <select
                value={kategori}
                onChange={(e) => setKategori(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white outline-none focus:ring-2 focus:ring-[#3B1F3D]"
              >
                {KATEGORI_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-600 uppercase tracking-wide block mb-1">
                Tujuan Kunjungan
              </label>
              <div className="grid grid-cols-2 gap-2 mb-2">
                <button
                  type="button"
                  onClick={() => setLocationType('satelit')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                    locationType === 'satelit'
                      ? 'bg-[#3B1F3D] text-white border-[#3B1F3D]'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  Gereja / Satelit GSJA
                </button>
                <button
                  type="button"
                  onClick={() => setLocationType('bebas')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                    locationType === 'bebas'
                      ? 'bg-[#3B1F3D] text-white border-[#3B1F3D]'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  Lokasi Bebas (RS / Rumah)
                </button>
              </div>

              {locationType === 'satelit' ? (
                <select
                  value={satelitTujuanId}
                  onChange={(e) => setSatelitTujuanId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white outline-none focus:ring-2 focus:ring-[#3B1F3D]"
                >
                  {satelits.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nama_satelit}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={lokasiBebas}
                  onChange={(e) => setLokasiBebas(e.target.value)}
                  placeholder="Contoh: RS Premier Ruang 302 / Rumah Bpk. Santoso"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm outline-none focus:ring-2 focus:ring-[#3B1F3D]"
                />
              )}
            </div>

            {/* Optional Album / Gallery Photo Upload */}
            <div>
              <label className="text-xs font-bold text-slate-600 uppercase tracking-wide block mb-1">
                Foto Bukti Kunjungan (Opsional)
              </label>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />

              {previewUrl ? (
                <div className="space-y-2">
                  <div className="relative w-full h-48 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
                    <img
                      src={previewUrl}
                      alt="Preview Foto Kunjungan"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Ganti Foto</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearPhoto}
                      className="py-2 rounded-xl border border-rose-200 bg-rose-50 text-xs font-bold text-rose-700 flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Foto</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-5 px-4 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 transition-colors flex flex-col items-center justify-center gap-1.5 text-slate-600"
                >
                  <ImageIcon className="w-7 h-7 text-[#3B1F3D]" />
                  <span className="text-xs font-bold text-slate-800">
                    Pilih Foto dari Album / Galeri
                  </span>
                  <span className="text-[11px] text-slate-500">
                    JPG, PNG, atau WebP (maks. 5MB) · Boleh dikosongkan
                  </span>
                </button>
              )}
            </div>

            {/* GPS Metadata Pill */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-slate-700 font-medium">
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {coords
                    ? `GPS: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
                    : 'Menunggu kunci GPS...'}
                </span>
              </div>
              {coords && (
                <span className="text-[10px] font-bold text-slate-500">
                  ±{Math.round(coords.accuracy)}m
                </span>
              )}
            </div>

            <div>
              <label className="text-xs font-bold text-slate-600 uppercase tracking-wide block mb-1">
                Catatan Pekerjaan / Hasil Kunjungan *
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Misal: Memimpin doa siang di Satelit Elim dan mendoakan jemaat yang sakit..."
                className="w-full p-3 rounded-xl border border-slate-200 text-sm outline-none focus:ring-2 focus:ring-[#3B1F3D]"
              />
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-xl bg-[#3B1F3D] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menyimpan Kunjungan...</span>
                </>
              ) : (
                <span>Simpan Kunjungan</span>
              )}
            </button>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
};
