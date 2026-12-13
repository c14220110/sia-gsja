import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import pool from '@/lib/db';

const INVENTARIS_MAX_DIMENSION = 1280;
const INVENTARIS_JPEG_QUALITY = 80;
const OPTIMIZE_ALWAYS_OVER_BYTES = 500 * 1024;

export const r2Client = new S3Client({
  region: 'auto',
  endpoint: process.env.R2_ENDPOINT!,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

/** Extract and validate an `inventaris/...` object key from a stored `foto_url` or proxy URL. */
export function extractInventarisR2Key(fotoUrl?: string | null): string | null {
  if (!fotoUrl || typeof fotoUrl !== 'string') return null;
  const trimmed = fotoUrl.trim();
  if (!trimmed) return null;

  let candidate = '';
  if (trimmed.startsWith('inventaris/')) {
    candidate = trimmed;
  } else {
    try {
      const parsed = new URL(trimmed, 'http://localhost');
      const queryKey = parsed.searchParams.get('key');
      if (queryKey) {
        candidate = queryKey;
      } else {
        candidate = parsed.pathname.replace(/^\/+/, '');
      }
    } catch {
      return null;
    }
  }

  if (!candidate.startsWith('inventaris/') || candidate.includes('..') || candidate.includes('\\')) {
    return null;
  }
  return candidate;
}

/**
 * Guard against accidental R2 object deletion when staging/localhost shares the production bucket.
 * Deletes are permitted on live production (`gsja.vercel.app`), on any non-prod dedicated bucket,
 * or when `R2_ALLOW_DELETE=true` is set explicitly.
 */
export function isR2DeleteAllowed(): boolean {
  if (process.env.R2_ALLOW_DELETE === 'true') return true;

  const bucket = process.env.R2_BUCKET_NAME || '';
  if (bucket && bucket !== 'gsja-assets') return true;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || '';
  return (
    process.env.VERCEL_ENV === 'production' &&
    appUrl.includes('gsja.vercel.app') &&
    !appUrl.includes('gsja-staging')
  );
}

/**
 * Hard-delete an `inventaris/` object from R2 ONLY if no active (`is_deleted = false`) `barang` row
 * still references it. Never throws so DB mutations are never blocked by R2 network hiccups.
 */
export async function deleteR2InventarisIfUnused(
  fotoUrl?: string | null
): Promise<{ deleted: boolean; reason?: string }> {
  try {
    const key = extractInventarisR2Key(fotoUrl);
    if (!key) {
      return { deleted: false, reason: 'not_r2_inventaris' };
    }

    if (!isR2DeleteAllowed()) {
      return { deleted: false, reason: 'protected_shared_bucket' };
    }

    const refCheck = await pool.query(
      `SELECT 1 FROM barang
       WHERE is_deleted = false
         AND (foto_url = $1 OR foto_url = $2 OR foto_url LIKE $3)
       LIMIT 1`,
      [fotoUrl?.trim() || key, key, `%/${key}`]
    );

    if ((refCheck.rowCount ?? 0) > 0) {
      return { deleted: false, reason: 'still_referenced' };
    }

    await r2Client.send(
      new DeleteObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME!,
        Key: key,
      })
    );

    return { deleted: true };
  } catch (err) {
    console.error('[R2] deleteR2InventarisIfUnused error:', err);
    return { deleted: false, reason: 'error' };
  }
}

/**
 * Server-side safety net: normalize orientation, cap dimensions to 1280px, and compress to JPEG.
 * Falls back to the original buffer if sharp cannot process the input.
 */
export async function optimizeInventarisImage(
  buffer: Buffer,
  fallbackContentType: string,
  fallbackExt: string
): Promise<{ buffer: Buffer; contentType: string; ext: string }> {
  try {
    const sharp = (await import('sharp')).default;
    const optimized = await sharp(buffer)
      .rotate()
      .resize({
        width: INVENTARIS_MAX_DIMENSION,
        height: INVENTARIS_MAX_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: INVENTARIS_JPEG_QUALITY, mozjpeg: true })
      .toBuffer();

    if (
      optimized.length > 0 &&
      (optimized.length < buffer.length || buffer.length > OPTIMIZE_ALWAYS_OVER_BYTES)
    ) {
      return {
        buffer: optimized,
        contentType: 'image/jpeg',
        ext: 'jpg',
      };
    }
  } catch (err) {
    console.error('[R2] optimizeInventarisImage fallback:', err);
  }

  return {
    buffer,
    contentType: fallbackContentType,
    ext: fallbackExt,
  };
}
