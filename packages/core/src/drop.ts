/**
 * 앱 바깥(브라우저·파인더 등)에서 끌어다 놓은 것을 페이지·캔버스에 넣을 형태로 읽는다 (ADR-150).
 * 파일은 UI가 직접 읽고, 여기서는 dataTransfer의 글 형식(text/uri-list·text/html·text/plain)만 해석한다.
 * DOM을 쓰지 않는 순수 함수 — HTML은 정규식으로 필요한 것만 뽑는다.
 */

/** 끌어다 놓은 글 형식 하나를 읽은 결과 */
export type DropEntry =
  | { kind: 'link'; url: string; title: string }
  | { kind: 'image'; url: string; name: string }
  | { kind: 'video'; url: string; name: string }
  | { kind: 'text'; text: string };

/** dataTransfer.getData로 꺼낸 글 형식들 (없으면 빈 문자열이어도 된다) */
export interface DropData {
  uriList?: string;
  html?: string;
  text?: string;
}

const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|avif|bmp)$/i;
const VIDEO_EXT = /\.(?:mp4|m4v|webm|ogv|mov)$/i;

/** 본문·캔버스에 넣을 수 있는 영상 data URL — 브라우저가 바로 재생하는 형식만 */
export const VIDEO_DATA_RE = /^data:video\/(?:mp4|webm|ogg|quicktime);base64,[A-Za-z0-9+/=]+$/;
/** 넣을 수 있는 영상 파일 MIME */
export const VIDEO_MIME_RE = /^video\/(?:mp4|webm|ogg|quicktime)$/i;

/** http(s) 주소만 받는다 (javascript:·file: 등은 버린다) */
export function httpUrl(raw: string | undefined): string | null {
  const s = raw?.trim();
  if (!s || /\s/.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

/** 주소의 경로 확장자로 이미지·영상을 가린다 */
export function mediaKindOfUrl(url: string): 'image' | 'video' | null {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return null;
  }
  if (IMAGE_EXT.test(path)) return 'image';
  if (VIDEO_EXT.test(path)) return 'video';
  return null;
}

/** 이미지·영상 src로 쓸 수 있는가: 영상 data URL이거나 영상 확장자의 http(s) 주소 */
export function isVideoSrc(src: string): boolean {
  if (src.startsWith('data:')) return /^data:video\/(?:mp4|webm|ogg|quicktime);/i.test(src);
  const url = httpUrl(src);
  return !!url && mediaKindOfUrl(url) === 'video';
}

/** 주소의 마지막 경로 조각(파일 이름). 없으면 호스트 */
export function urlName(url: string): string {
  try {
    const u = new URL(url);
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? '');
    return last || u.host;
  } catch {
    return url;
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodeEntities = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
const stripTags = (html: string): string =>
  decodeEntities(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (tag: string, name: string): string | undefined => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  const v = m?.[1] ?? m?.[2] ?? m?.[3];
  return v === undefined ? undefined : decodeEntities(v);
};

/** text/uri-list에서 주석(#)을 뺀 첫 주소 */
function firstUri(list: string | undefined): string | null {
  for (const line of (list ?? '').split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    return httpUrl(s);
  }
  return null;
}

/**
 * 끌어다 놓은 글 형식을 해석한다. 주소(uri-list)가 있으면 링크·이미지·영상, 없으면 글.
 * - 그림을 끌면(HTML에 글 없이 `<img>`만) 그 그림 주소를 이미지로
 * - 주소 확장자가 이미지·영상이면 그것으로
 * - 나머지 주소는 링크 — 제목은 HTML 링크 글, 없으면 주소
 * 넣을 것이 없으면 null.
 */
export function readDropData(d: DropData): DropEntry | null {
  const html = d.html ?? '';
  const uri = firstUri(d.uriList);
  const imgTag = /<img\b[^>]*>/i.exec(html)?.[0];
  if (imgTag && !stripTags(html)) {
    const src = httpUrl(attr(imgTag, 'src'));
    if (src) return { kind: 'image', url: src, name: attr(imgTag, 'alt')?.trim() || urlName(src) };
  }
  if (uri) {
    const media = mediaKindOfUrl(uri);
    if (media) return { kind: media, url: uri, name: urlName(uri) };
    const anchor = /<a\b[^>]*>([\s\S]*?)<\/a>/i.exec(html);
    const label = anchor ? stripTags(anchor[1]!) : html ? stripTags(html) : '';
    const plain = (d.text ?? '').trim();
    const title = label || (plain && plain !== uri && !/\n/.test(plain) ? plain : '') || uri;
    return { kind: 'link', url: uri, title: title.slice(0, 300) };
  }
  const text = (d.text ?? '').replace(/\r\n/g, '\n');
  if (text.trim()) {
    // 주소 하나만 글로 끈 경우(주소창 등)도 링크로
    const url = httpUrl(text);
    if (url) {
      const media = mediaKindOfUrl(url);
      return media ? { kind: media, url, name: urlName(url) } : { kind: 'link', url, title: url };
    }
    return { kind: 'text', text };
  }
  return null;
}

/** 마크다운 링크 주소에 그대로 넣으면 깨지는 글자(공백·괄호·꺾쇠)를 인코딩한다 */
const URL_ESC: Record<string, string> = { ' ': '%20', '(': '%28', ')': '%29', '<': '%3C', '>': '%3E' };
export const markdownUrl = (url: string): string => url.replace(/[ ()<>]/g, (c) => URL_ESC[c]!);

const escLabel = (s: string, fallback: string): string =>
  (s.replace(/\s+/g, ' ').trim() || fallback).replace(/[\\[\]]/g, (c) => `\\${c}`);

/** 바깥 링크 `[제목](주소)` */
export const externalLinkMarkdown = (title: string, url: string): string => `[${escLabel(title, url)}](${markdownUrl(url)})`;

/** 이미지·영상 `![이름](주소)` — 주소가 영상이면 편집기·읽기 화면이 영상으로 그린다 */
export const mediaMarkdown = (name: string, url: string, fallback: string): string =>
  `![${escLabel(name, fallback)}](${url.startsWith('data:') ? url : markdownUrl(url)})`;

/** 글 카드 제목: 첫 줄(최대 40자) */
export function dropTitle(text: string, fallback: string): string {
  const line = text.split('\n').find((l) => l.trim())?.trim() ?? '';
  const clean = line.replace(/^#+\s*/, '');
  if (!clean) return fallback;
  return clean.length > 40 ? `${clean.slice(0, 40)}…` : clean;
}
