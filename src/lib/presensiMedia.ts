/**
 * Converts stored Cloudflare R2 presensi media URLs (e.g. https://pub-*.r2.dev/presensi/...)
 * into our authenticated Next.js proxy URL (/api/pegawai/presensi/media?key=presensi/...)
 * so Indonesian ISPs blocking *.r2.dev can still display selfies and attachments.
 */
export function presensiMediaToProxy(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/api/pegawai/presensi/media')) return url;

  try {
    const key = new URL(url).pathname.replace(/^\/+/, '');
    if (key.startsWith('presensi/')) {
      return `/api/pegawai/presensi/media?key=${encodeURIComponent(key)}`;
    }
    return url;
  } catch {
    if (url.startsWith('presensi/')) {
      return `/api/pegawai/presensi/media?key=${encodeURIComponent(url)}`;
    }
    return url;
  }
}
