import { NextRequest, NextResponse } from 'next/server';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';

const r2Client = new S3Client({
  region: 'auto',
  endpoint: process.env.R2_ENDPOINT!,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

/**
 * GET /api/pegawai/presensi/media?key=presensi/...
 * Proxies presensi R2 objects (selfies, visits, overview attachments) through Next.js
 * so Indonesian ISPs blocking *.r2.dev still load photos and attachments cleanly.
 */
export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const key = searchParams.get('key');

  if (!key || !key.startsWith('presensi/') || key.includes('..')) {
    return NextResponse.json({ success: false, message: 'Media tidak ditemukan' }, { status: 404 });
  }

  try {
    const command = new GetObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME!,
      Key: key,
    });

    const r2Response = await r2Client.send(command);

    if (!r2Response.Body) {
      return NextResponse.json({ success: false, message: 'Media tidak ditemukan' }, { status: 404 });
    }

    const headers: Record<string, string> = {
      'Content-Type': r2Response.ContentType || 'application/octet-stream',
      'Cache-Control': 'private, max-age=86400',
    };
    if (r2Response.ContentLength) {
      headers['Content-Length'] = r2Response.ContentLength.toString();
    }

    return new NextResponse(r2Response.Body as ReadableStream, { headers });
  } catch (error: any) {
    if (error?.name === 'NoSuchKey' || error?.$metadata?.httpStatusCode === 404) {
      return NextResponse.json({ success: false, message: 'Media tidak ditemukan' }, { status: 404 });
    }
    console.error('[PresensiMediaProxy] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
