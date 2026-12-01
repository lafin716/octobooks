import { dataUrl } from '../chat/attach';
import type { Attachment } from '@branch/core';
import { t } from '../i18n';

/** 캔버스에 넣는 이미지: 긴 변을 이 값 이하로 줄여 webp(브라우저가 못 쓰면 png)로 다시 인코딩한다 */
const MAX_SIDE = 1600;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

export interface CanvasPicture {
  src: string;
  /** 원본 픽셀 크기 — 배치 때 비율로 쓴다 */
  w: number;
  h: number;
}

function loadImage(url: string, cors = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(t('canvas.image.readFailed')));
    img.src = url;
  });
}

/** data URL·blob URL 이미지를 캔버스용 data URL로 바꾼다 */
export async function pictureFromUrl(url: string, cors = false): Promise<CanvasPicture> {
  const img = await loadImage(url, cors);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) throw new Error(t('canvas.image.readFailed'));
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(t('canvas.image.processFailed'));
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL('image/webp', 0.9), w, h };
}

export async function pictureFromFile(file: File): Promise<CanvasPicture> {
  if (!file.type.startsWith('image/')) throw new Error(t('canvas.image.notImage', { name: file.name }));
  if (file.size > MAX_FILE_BYTES) throw new Error(t('canvas.image.tooLarge', { name: file.name }));
  const url = URL.createObjectURL(file);
  try {
    return await pictureFromUrl(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 보관함 이미지 항목 */
export const pictureFromAttachment = (a: Attachment): Promise<CanvasPicture> => pictureFromUrl(dataUrl(a));

/**
 * 바깥에서 끈 그림 주소 (ADR-150). 캔버스는 data URL만 담으므로 CORS를 허락한 그림만 다시 인코딩해 넣는다.
 * 허락하지 않으면(그림이 더럽혀져 내보낼 수 없으면) 실패 — 부르는 쪽이 링크 카드로 넣는다.
 */
export const pictureFromRemote = (url: string): Promise<CanvasPicture> => pictureFromUrl(url, true);

/** 영상의 원본 크기. 메타데이터를 못 읽으면 16:9 기본값 */
export function videoSize(src: string): Promise<{ w: number; h: number }> {
  const fallback = { w: 480, h: 270 };
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const done = (r: { w: number; h: number }) => {
      clearTimeout(timer);
      v.removeAttribute('src');
      v.load();
      resolve(r);
    };
    const timer = setTimeout(() => done(fallback), 5000);
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = () => done(v.videoWidth && v.videoHeight ? { w: v.videoWidth, h: v.videoHeight } : fallback);
    v.onerror = () => done(fallback);
    v.src = src;
  });
}
