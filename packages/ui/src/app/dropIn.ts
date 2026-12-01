import { readDropData, type DropEntry } from '@branch/core';
import { SESSION_DRAG_TYPE } from '../views/DropZone';

/**
 * 앱 바깥(브라우저·파인더)에서 끌어온 것인가 — 사이드바 세션 끌기(나누기)는 뺀다 (ADR-150).
 * withText가 false면 파일·주소가 있을 때만 (글만 끈 것은 편집기 기본 동작에 맡길 때)
 */
export function isOutsideDrag(dt: DataTransfer | null, withText = true): boolean {
  if (!dt) return false;
  const types = Array.from(dt.types);
  if (types.includes(SESSION_DRAG_TYPE)) return false;
  return types.includes('Files') || types.includes('text/uri-list') || (withText && types.includes('text/plain'));
}

/** 놓은 파일들과(있으면 그것만) 글 형식 하나를 읽는다 */
export function readDrop(dt: DataTransfer): { files: File[]; entry: DropEntry | null } {
  const files = Array.from(dt.files);
  if (files.length) return { files, entry: null };
  const get = (type: string) => {
    try {
      return dt.getData(type);
    } catch {
      return '';
    }
  };
  return { files, entry: readDropData({ uriList: get('text/uri-list'), html: get('text/html'), text: get('text/plain') }) };
}
