const DEFAULT_MAX_DIMENSION = 1280;
const DEFAULT_JPEG_QUALITY = 0.8;
const FORCE_COMPRESSED_OVER_BYTES = 1024 * 1024;

/**
 * Compress and resize an image on the client into standard JPEG before upload.
 * Supports desktop, old/new Android (including empty MIME types), and iPhone (HEIC/HEIF).
 * Falls back safely to the original file if conversion/canvas fails on any device.
 */
export async function compressImageForUpload(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<File> {
  if (typeof window === 'undefined') return file;

  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options?.quality ?? DEFAULT_JPEG_QUALITY;
  const isHeic =
    /heic|heif/i.test(file.type || '') || /\.(heic|heif)$/i.test(file.name);

  if (!isHeic && file.type && !file.type.startsWith('image/')) {
    return file;
  }

  let objectUrl: string | null = null;
  let canvas: HTMLCanvasElement | null = null;

  try {
    let sourceBlob: Blob = file;
    if (isHeic) {
      const heic2any = (await import('heic2any')).default;
      const converted = await heic2any({
        blob: file,
        toType: 'image/jpeg',
        quality: 0.85,
      });
      sourceBlob = Array.isArray(converted) ? converted[0] : converted;
    }

    objectUrl = URL.createObjectURL(sourceBlob);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Gagal membaca gambar'));
      image.src = objectUrl!;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return file;

    let targetW = srcW;
    let targetH = srcH;
    if (srcW > maxDimension || srcH > maxDimension) {
      if (srcW >= srcH) {
        targetW = maxDimension;
        targetH = Math.max(1, Math.round((srcH * maxDimension) / srcW));
      } else {
        targetH = maxDimension;
        targetW = Math.max(1, Math.round((srcW * maxDimension) / srcH));
      }
    }

    canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas!.toBlob((result) => resolve(result), 'image/jpeg', quality);
    });

    if (!blob || blob.size === 0) return file;

    if (isHeic || blob.size < file.size || file.size > FORCE_COMPRESSED_OVER_BYTES) {
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'foto';
      return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
    }

    return file;
  } catch (err) {
    console.warn('[compressImageForUpload] fallback to original file:', err);
    return file;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
