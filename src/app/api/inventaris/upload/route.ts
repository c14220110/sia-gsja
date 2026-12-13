import { NextResponse } from 'next/server';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { optimizeInventarisImage, r2Client } from '@/lib/r2';

export async function POST(request: Request) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  // inventaris_manage = bisa tambah/edit barang, termasuk upload foto
  if (!caller.is_super_admin && !caller.permissions.includes('inventaris_manage')) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const data = await request.formData();
    const file: File | null = data.get('file') as unknown as File;

    if (!file) {
      return NextResponse.json({ success: false, message: 'Tidak ada file yang diupload' }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ success: false, message: 'Ukuran file maksimal 10MB' }, { status: 400 });
    }

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
    const rawExt = (file.name.split('.').pop() || '').toLowerCase();
    const extToMime: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      heic: 'image/heic',
      heif: 'image/heif',
    };

    const mime = (file.type || '').toLowerCase();
    const isAllowedMime = allowedTypes.includes(mime);
    const isGenericWithImageExt = (!mime || mime === 'application/octet-stream') && rawExt in extToMime;

    if (!isAllowedMime && !isGenericWithImageExt) {
      return NextResponse.json({ success: false, message: 'Format file harus JPG, PNG, WebP, atau HEIC' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const rawBuffer = Buffer.from(bytes);

    const fallbackContentType = isAllowedMime ? (mime === 'image/jpg' ? 'image/jpeg' : mime) : extToMime[rawExt];
    const fallbackExt = rawExt in extToMime ? (rawExt === 'jpeg' ? 'jpg' : rawExt) : 'jpg';
    const { buffer, contentType, ext } = await optimizeInventarisImage(
      rawBuffer,
      fallbackContentType,
      fallbackExt
    );

    // Simpan di folder inventaris/ dengan nama unik
    const fileName = `inventaris/${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`;

    await r2Client.send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME!,
      Key: fileName,
      Body: buffer,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000',
    }));

    const publicUrl = `${process.env.NEXT_PUBLIC_R2_PUBLIC_URL}/${fileName}`;

    return NextResponse.json({
      success: true,
      url: publicUrl,
      message: 'Foto berhasil diupload',
    });

  } catch (error) {
    console.error('R2 upload error:', error);
    return NextResponse.json({ success: false, message: 'Gagal mengupload foto ke storage' }, { status: 500 });
  }
}
