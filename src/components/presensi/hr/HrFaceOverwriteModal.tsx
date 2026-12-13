'use client';

import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, ShieldAlert, Upload, X } from 'lucide-react';
import {
  extractFaceFromImageFile,
  useHumanCamera,
  type FaceCaptureResult,
} from '@/hooks/useHumanCamera';
import { presensiMediaToProxy } from '@/lib/presensiMedia';

export interface HrFaceOverwriteModalProps {
  employee: {
    id: number;
    id_pegawai: string;
    nama_lengkap: string;
    face_photo_url?: string | null;
  };
  onClose: () => void;
  onSuccess: (message: string, newPhotoUrl?: string) => void;
  onError: (message: string) => void;
}

export const HrFaceOverwriteModal: React.FC<HrFaceOverwriteModalProps> = ({
  employee,
  onClose,
  onSuccess,
  onError,
}) => {
  const [sourceMode, setSourceMode] = useState<'UPLOAD' | 'CAMERA'>('UPLOAD');
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [extracted, setExtracted] = useState<FaceCaptureResult | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    videoRef,
    cameraReady,
    cameraError,
    modelLoading,
    restartCamera,
    captureAndExtractFace,
  } = useHumanCamera(sourceMode === 'CAMERA');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalError(null);
    setExtracted(null);
    setExtracting(true);
    try {
      const result = await extractFaceFromImageFile(file);
      setExtracted(result);
    } catch (err: any) {
      setLocalError(err?.message || 'Gagal mengekstrak wajah dari foto.');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const handleCameraCapture = async () => {
    setLocalError(null);
    setExtracted(null);
    setExtracting(true);
    try {
      const result = await captureAndExtractFace();
      setExtracted(result);
    } catch (err: any) {
      setLocalError(err?.message || 'Gagal memindai wajah dari kamera.');
    } finally {
      setExtracting(false);
    }
  };

  const handleSubmit = async () => {
    if (!extracted) return;
    setSaving(true);
    setLocalError(null);
    try {
      const res = await fetch('/api/pegawai/presensi/monitoring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'hr_overwrite_face',
          pegawaiId: employee.id,
          descriptor: extracted.descriptor,
          photoBase64: extracted.photoBase64,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setLocalError(json.message || 'Gagal menyimpan master wajah.');
        onError(json.message || 'Gagal menyimpan master wajah.');
        return;
      }
      onSuccess(
        json.message || 'Master foto wajah berhasil diperbarui.',
        json.data?.face_photo_url
      );
    } catch {
      setLocalError('Terjadi kesalahan jaringan saat menyimpan master wajah.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div>
            <h3 className="text-base font-bold text-slate-900">Timpa Master Foto Wajah</h3>
            <p className="text-xs text-slate-500">
              {employee.nama_lengkap} ({employee.id_pegawai})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="w-8 h-8 rounded-full hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
          {/* Current vs New Mode Switch */}
          <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setSourceMode('UPLOAD');
                setExtracted(null);
                setLocalError(null);
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                sourceMode === 'UPLOAD'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="w-3.5 h-3.5" /> Upload Foto
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceMode('CAMERA');
                setExtracted(null);
                setLocalError(null);
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                sourceMode === 'CAMERA'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera className="w-3.5 h-3.5" /> Ambil dari Kamera
            </button>
          </div>

          {sourceMode === 'UPLOAD' && (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={extracting}
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-6 px-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/40 transition-all flex flex-col items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-7 h-7 text-indigo-500" />
                <span className="text-xs font-bold text-slate-700">
                  {extracting ? 'Memindai wajah AI di browser...' : 'Klik untuk pilih foto wajah (JPG / PNG / HEIC)'}
                </span>
                <span className="text-[11px] text-slate-400">
                  Pastikan 1 wajah menghadap depan dengan pencahayaan terang
                </span>
              </button>
            </div>
          )}

          {sourceMode === 'CAMERA' && !extracted && (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-slate-900 aspect-[4/3] flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {!cameraReady && !cameraError && (
                  <span className="absolute text-xs font-semibold text-white">Membuka kamera...</span>
                )}
                {cameraError && (
                  <div className="absolute inset-0 bg-slate-900/90 flex flex-col items-center justify-center p-4 text-center gap-2">
                    <p className="text-xs text-rose-300 font-semibold">{cameraError}</p>
                    <button
                      type="button"
                      onClick={restartCamera}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-bold cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Coba Lagi
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={!cameraReady || extracting || modelLoading}
                onClick={handleCameraCapture}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                {extracting || modelLoading ? 'Mengekstrak Biometrik Wajah...' : 'Ambil Foto & Ekstrak Wajah'}
              </button>
            </div>
          )}

          {/* Side-by-side preview when extracted or existing photo */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Foto Saat Ini
              </span>
              {employee.face_photo_url ? (
                <img
                  src={presensiMediaToProxy(employee.face_photo_url) || employee.face_photo_url}
                  alt={`Foto master ${employee.nama_lengkap}`}
                  className="w-24 h-24 rounded-xl object-cover border border-slate-200"
                />
              ) : (
                <div className="w-24 h-24 rounded-xl bg-slate-200/70 flex items-center justify-center text-[11px] font-semibold text-slate-400 text-center px-2">
                  Belum Ada Foto
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Foto Master Baru
              </span>
              {extracted ? (
                <>
                  <img
                    src={extracted.photoBase64}
                    alt="Preview wajah baru"
                    className="w-24 h-24 rounded-xl object-cover border-2 border-emerald-500"
                  />
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                    <CheckCircle2 className="w-3 h-3" /> Wajah Terdeteksi (
                    {Math.round(extracted.detectionScore * 100)}%)
                  </span>
                </>
              ) : (
                <div className="w-24 h-24 rounded-xl bg-slate-200/70 flex items-center justify-center text-[11px] font-semibold text-slate-400 text-center px-2">
                  Menunggu Scan
                </div>
              )}
            </div>
          </div>

          {localError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{localError}</span>
            </div>
          )}

          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
            Master foto lama di Cloudflare R2 akan langsung <strong>dihapus permanen</strong> saat foto baru disimpan agar tidak menumpuk file sampah.
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!extracted || saving}
            onClick={handleSubmit}
            className="px-5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-40 cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Simpan & Timpa Wajah'}
          </button>
        </div>
      </div>
    </div>
  );
};
