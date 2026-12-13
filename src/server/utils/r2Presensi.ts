import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { isR2DeleteAllowed, r2Client } from '@/lib/r2';
import pool from '@/lib/db';

/** Extract and validate a `presensi/...` object key from a stored R2 URL, proxy URL, or raw key. */
export function extractPresensiR2Key(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  let candidate = '';
  if (trimmed.startsWith('presensi/')) {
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

  if (!candidate.startsWith('presensi/') || candidate.includes('..') || candidate.includes('\\')) {
    return null;
  }
  return candidate;
}

/**
 * Hard-delete an unused `presensi/...` object from R2.
 * Guards against deleting files still referenced in DB or in protected shared staging buckets.
 * Never throws so primary DB mutations are never blocked by R2 network hiccups.
 */
export async function deletePresensiR2Object(
  url?: string | null
): Promise<{ deleted: boolean; reason?: string }> {
  try {
    const key = extractPresensiR2Key(url);
    if (!key) {
      return { deleted: false, reason: 'not_r2_presensi' };
    }

    if (!isR2DeleteAllowed()) {
      return { deleted: false, reason: 'protected_shared_bucket' };
    }

    if (key.startsWith('presensi/enroll/')) {
      const refCheck = await pool.query(
        `SELECT 1 FROM public.pegawai
         WHERE face_photo_url = $1 OR face_photo_url = $2 OR face_photo_url LIKE $3
         LIMIT 1`,
        [url?.trim() || key, key, `%/${key}`]
      );
      if ((refCheck.rowCount ?? 0) > 0) {
        return { deleted: false, reason: 'still_referenced' };
      }
    }

    await r2Client.send(
      new DeleteObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME!,
        Key: key,
      })
    );
    return { deleted: true };
  } catch (error) {
    console.error('[deletePresensiR2Object] error:', error);
    return { deleted: false, reason: 'r2_error' };
  }
}

export async function uploadBase64ImageToR2(
  base64DataUrl: string,
  folder: 'selfies' | 'enroll' | 'visits'
): Promise<string> {
  const match = base64DataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
  if (!match) {
    throw new Error('Format foto selfie tidak valid');
  }
  const contentType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const ext = contentType.split('/')[1] === 'jpeg' ? 'jpg' : contentType.split('/')[1];
  const buffer = Buffer.from(match[2], 'base64');

  if (buffer.byteLength > 5 * 1024 * 1024) {
    throw new Error('Ukuran foto melebihi batas 5MB');
  }

  const key = `presensi/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  await r2Client.send(
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME!,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000',
    })
  );

  return `${process.env.NEXT_PUBLIC_R2_PUBLIC_URL}/${key}`;
}

export async function uploadFileToR2(file: File, folder: 'attachments'): Promise<string> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran lampiran maksimal 5MB');
  }

  const allowedTypes = [
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'application/pdf',
  ];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Format lampiran harus JPG, PNG, WebP, atau PDF');
  }

  const bytes = await file.arrayBuffer();
  const buffer = Buffer.from(bytes);
  const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const key = `presensi/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  await r2Client.send(
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME!,
      Key: key,
      Body: buffer,
      ContentType: file.type,
      CacheControl: 'public, max-age=31536000',
    })
  );

  return `${process.env.NEXT_PUBLIC_R2_PUBLIC_URL}/${key}`;
}
