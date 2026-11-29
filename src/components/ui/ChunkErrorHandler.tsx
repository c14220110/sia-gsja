'use client';

/**
 * ChunkErrorHandler
 * =================
 * Menangani ChunkLoadError yang terjadi saat Service Worker (Serwist) update
 * di tengah sesi aktif. Ketika SW baru mengambil alih tab lama (skipWaiting+clientsClaim),
 * chunk JS lama sudah tidak ada di cache SW baru → ChunkLoadError.
 *
 * Fix: auto-reload halaman saat terdeteksi chunk gagal dimuat.
 * Ini aman karena reload akan memuat ulang semua chunk dari SW baru.
 */
import { useEffect } from 'react';

export default function ChunkErrorHandler() {
  useEffect(() => {
    const triggerSafeReload = (reason: string) => {
      console.warn(`[ChunkErrorHandler] ${reason}. Reload otomatis...`);
      const reloadKey = 'chunk_error_reloaded';
      if (!sessionStorage.getItem(reloadKey)) {
        sessionStorage.setItem(reloadKey, '1');
        window.location.reload();
      }
    };

    const handleError = (event: ErrorEvent) => {
      const target = event.target as HTMLElement | null;
      // Deteksi stylesheet / script gagal muat (mis. HTML cache SW lama meminta hash CSS/JS yang sudah diganti)
      if (target instanceof HTMLLinkElement && target.rel === 'stylesheet') {
        triggerSafeReload('Stylesheet gagal dimuat (kemungkinan cache SW lama)');
        return;
      }

      const msg = event.message || '';
      const isChunkError =
        msg.includes('Loading chunk') ||
        msg.includes('ChunkLoadError') ||
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('error loading dynamically imported module');

      if (isChunkError) {
        triggerSafeReload('Chunk load gagal (kemungkinan SW update)');
      }
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const msg = String(event?.reason?.message || event?.reason || '');
      const isChunkError =
        msg.includes('Loading chunk') ||
        msg.includes('ChunkLoadError') ||
        msg.includes('Failed to fetch dynamically imported module');

      if (isChunkError) {
        triggerSafeReload('Chunk promise rejection (SW update)');
      }
    };

    // Reset flag setelah 10 detik (sehingga reload kedua tetap bisa terjadi jika diperlukan)
    const timer = setTimeout(() => sessionStorage.removeItem('chunk_error_reloaded'), 10_000);

    window.addEventListener('error', handleError, true);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    return () => {
      window.removeEventListener('error', handleError, true);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
      clearTimeout(timer);
    };
  }, []);

  return null; // Tidak render apapun
}
