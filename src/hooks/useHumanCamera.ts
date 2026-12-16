'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface FaceCaptureResult {
  photoBase64: string;
  descriptor: number[];
  detectionScore: number;
}

let cachedHumanPromise: Promise<any> | null = null;

async function getBrowserHuman() {
  if (!cachedHumanPromise) {
    cachedHumanPromise = (async () => {
      const HumanModule = await import('@vladmandic/human');
      const Human = HumanModule.Human || (HumanModule as any).default;
      const baseConfig = {
        modelBasePath: '/models/human/',
        async: true,
        warmup: 'none' as const,
        debug: false,
        face: {
          enabled: true,
          detector: { enabled: true, rotation: true, maxDetected: 5, minConfidence: 0.45 },
          mesh: { enabled: true },
          description: { enabled: true },
          iris: { enabled: false },
          emotion: { enabled: false },
        },
        body: { enabled: false },
        hand: { enabled: false },
        object: { enabled: false },
        gesture: { enabled: false },
        segmentation: { enabled: false },
      };

      try {
        const human = new Human({ ...baseConfig, backend: 'webgl' });
        await human.load();
        return human;
      } catch {
        // Fallback ke CPU backend untuk perangkat mobile lama / tanpa WebGL
        const humanCpu = new Human({ ...baseConfig, backend: 'cpu' });
        await humanCpu.load();
        return humanCpu;
      }
    })();
  }
  return cachedHumanPromise;
}

/**
 * Pick dominant foreground face when clearly larger (>= 2.2x area) than background faces.
 */
function pickSingleOrDominantFace(faces: any[]) {
  if (faces.length === 0) {
    throw new Error('Wajah tidak terdeteksi. Pastikan wajah terlihat jelas dan menghadap kamera.');
  }
  if (faces.length === 1) {
    return faces[0];
  }
  const scored = faces
    .map((f) => {
      const box = Array.isArray(f.box) ? f.box : [0, 0, 0, 0];
      const area = Math.max(0, Number(box[2]) || 0) * Math.max(0, Number(box[3]) || 0);
      return { face: f, area };
    })
    .sort((a, b) => b.area - a.area);

  if (scored.length >= 2 && scored[1].area > 0 && scored[0].area / scored[1].area >= 2.2) {
    return scored[0].face;
  }
  throw new Error('Terdeteksi lebih dari 1 wajah. Pastikan hanya 1 orang di dalam foto.');
}

export async function extractFaceFromCanvas(canvas: HTMLCanvasElement): Promise<FaceCaptureResult> {
  const photoBase64 = canvas.toDataURL('image/jpeg', 0.88);
  const human = await getBrowserHuman();
  const result = await human.detect(canvas);
  const face = pickSingleOrDominantFace(result?.face || []);

  if (!face.embedding || face.embedding.length !== 1024) {
    throw new Error('Gagal membaca fitur biometrik wajah. Coba pencahayaan lebih terang.');
  }

  return {
    photoBase64,
    descriptor: Array.from(face.embedding),
    detectionScore: Number(face.boxScore ?? face.score ?? 0.9),
  };
}

export async function extractFaceFromImageFile(file: File): Promise<FaceCaptureResult> {
  let blob: Blob = file;
  const lowerName = (file.name || '').toLowerCase();
  if (
    file.type === 'image/heic' ||
    file.type === 'image/heif' ||
    lowerName.endsWith('.heic') ||
    lowerName.endsWith('.heif')
  ) {
    const heic2any = (await import('heic2any')).default;
    const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 });
    blob = Array.isArray(converted) ? converted[0] : converted;
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      el.src = objectUrl;
    });

    const maxDim = 720;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 720) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 720) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Gagal membuat kanvas gambar.');
    ctx.drawImage(img, 0, 0, width, height);

    return await extractFaceFromCanvas(canvas);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function useHumanCamera(isOpen: boolean) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [modelLoading, setModelLoading] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setCameraReady(false);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Browser tidak mendukung akses kamera.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraReady(true);
    } catch (err: any) {
      setCameraError(err?.message || 'Kamera gagal dibuka. Pastikan izin kamera aktif.');
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, startCamera, stopCamera]);

  const captureFrameCanvas = useCallback((): HTMLCanvasElement => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      throw new Error('Kamera belum siap. Tunggu sebentar lalu coba lagi.');
    }
    const maxDim = 720;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Gagal memproses frame kamera.');
    ctx.drawImage(video, 0, 0, width, height);
    return canvas;
  }, []);

  const captureLiveSelfieOnly = useCallback((): string => {
    const canvas = captureFrameCanvas();
    return canvas.toDataURL('image/jpeg', 0.85);
  }, [captureFrameCanvas]);

  const captureAndExtractFace = useCallback(async (): Promise<FaceCaptureResult> => {
    const canvas = captureFrameCanvas();
    setModelLoading(true);
    try {
      return await extractFaceFromCanvas(canvas);
    } finally {
      setModelLoading(false);
    }
  }, [captureFrameCanvas]);

  return {
    videoRef,
    cameraReady,
    cameraError,
    modelLoading,
    restartCamera: startCamera,
    captureLiveSelfieOnly,
    captureAndExtractFace,
  };
}
