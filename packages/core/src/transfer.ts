import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { ID } from './model';
import { STUDY_LIMITS, StudyError, buildStudyPack, readStudyPack, safeFileName, studyPackFileName, studyPackFiles, validateStudyBundle, type StudyBundle } from './study';
import { descendantIds, pathToRoot, type SessionMap } from './tree';
import { t } from './i18n';

/**
 * 내보내기·가져오기 (ADR-152). 여러 학습(루트 세션 트리)과 그 안의 세션을 골라 zip 하나로 옮긴다.
 * - zip: 학습 하나면 기존 꾸러미(ADR-043)와 같고, 여럿이면 학습마다 폴더 하나(`<제목>/study.json` …)
 * - 가져오기: zip 안의 study.json을 모두 읽는다. 기존 꾸러미·study.json도 그대로 읽힌다
 * 순수 함수.
 */

export type PickState = 'all' | 'some' | 'none';

/**
 * 세션 고르기 토글. 켜면 그 세션·자손 전부와 조상(트리가 이어지도록)을 고르고,
 * 끄면 그 세션과 자손을 뺀다. 새 집합을 돌려준다
 */
export function togglePick(sessions: SessionMap, picked: ReadonlySet<ID>, id: ID, on: boolean): Set<ID> {
  const next = new Set(picked);
  if (!sessions[id]) return next;
  if (on) {
    for (const d of descendantIds(sessions, id)) next.add(d);
    for (const a of pathToRoot(sessions, id)) next.add(a.id);
  } else {
    for (const d of descendantIds(sessions, id)) next.delete(d);
  }
  return next;
}

/** 체크 상자 상태: 자신과 자손이 모두 골라졌으면 all, 일부면 some */
export function pickState(sessions: SessionMap, picked: ReadonlySet<ID>, id: ID): PickState {
  const ids = descendantIds(sessions, id);
  const n = ids.filter((d) => picked.has(d)).length;
  if (n === 0) return 'none';
  return n === ids.length ? 'all' : 'some';
}

/** 꾸러미에서 고른 세션만 남긴다. 루트를 고르지 않았으면 null. 부모가 빠진 세션은 함께 빠진다 */
export function subsetStudyBundle(bundle: StudyBundle, picked: ReadonlySet<ID>): StudyBundle | null {
  if (!picked.has(bundle.rootId)) return null;
  const byId = new Map(bundle.sessions.map((s) => [s.id, s]));
  const keep = new Set<ID>();
  const ok = (id: ID, seen = new Set<ID>()): boolean => {
    if (keep.has(id)) return true;
    const s = byId.get(id);
    if (!s || !picked.has(id) || seen.has(id)) return false;
    seen.add(id);
    if (s.parentId !== null && !ok(s.parentId, seen)) return false;
    keep.add(id);
    return true;
  };
  for (const s of bundle.sessions) ok(s.id);
  const messages = bundle.messages.filter((m) => keep.has(m.sessionId));
  const msgIds = new Set(messages.map((m) => m.id));
  return {
    ...bundle,
    sessions: bundle.sessions.filter((s) => keep.has(s.id)),
    messages,
    annotations: bundle.annotations.filter((a) => keep.has(a.sessionId) && msgIds.has(a.anchor.messageId)),
  };
}

/** 꾸러미 여럿 → zip 바이트. 하나면 기존 꾸러미와 같은 모양 */
export function buildStudyArchive(bundles: readonly StudyBundle[]): Uint8Array {
  if (bundles.length === 1) return buildStudyPack(bundles[0]!);
  const files: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  for (const b of bundles) {
    const base = safeFileName(b.title);
    let dir = base;
    for (let i = 2; used.has(dir.toLowerCase()); i++) dir = `${base} (${i})`;
    used.add(dir.toLowerCase());
    for (const f of studyPackFiles(b, dir)) files[f.path] = strToU8(f.content);
  }
  return zipSync(files, { level: 6 });
}

function ymd(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function studyArchiveFileName(bundles: readonly StudyBundle[], now = Date.now()): string {
  if (bundles.length === 1) return studyPackFileName(bundles[0]!.title, now);
  return `${t('llm.study.archiveName', { count: bundles.length })}${ymd(now)}.zip`;
}

export interface StudyArchive {
  bundles: StudyBundle[];
  /** 깨졌거나 앞 꾸러미와 id가 겹쳐 뺀 study.json 수 */
  skipped: number;
}

const isZip = (b: Uint8Array) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

/** zip(여러 학습 또는 기존 꾸러미)·study.json → 검증된 꾸러미들. 하나도 읽지 못하면 StudyError */
export function readStudyArchive(input: Uint8Array | string): StudyArchive {
  if (typeof input === 'string' || !isZip(input)) return { bundles: [readStudyPack(input)], skipped: 0 };
  let found: Record<string, Uint8Array>;
  let total = 0;
  try {
    found = unzipSync(input, {
      filter: (f) => {
        if (!/(^|\/)study\.json$/.test(f.name) || f.originalSize > STUDY_LIMITS.unzipBytes) return false;
        total += f.originalSize;
        if (total > STUDY_LIMITS.unzipBytes * 4) throw new StudyError('invalid');
        return true;
      },
    });
  } catch {
    throw new StudyError('invalid');
  }
  // 얕은 것 먼저, 같은 깊이는 zip에 담긴 순서(내보낸 순서) 그대로
  const names = Object.keys(found).sort((a, b) => a.split('/').length - b.split('/').length);
  if (!names.length) throw new StudyError('invalid');
  const bundles: StudyBundle[] = [];
  const ids = new Set<ID>();
  let skipped = 0;
  let firstError: unknown;
  for (const name of names) {
    let b: StudyBundle;
    try {
      b = validateStudyBundle(JSON.parse(strFromU8(found[name]!).replace(/^\uFEFF/, '')));
    } catch (e) {
      firstError ??= e instanceof StudyError ? e : new StudyError('invalid');
      skipped++;
      continue;
    }
    if (b.sessions.some((s) => ids.has(s.id))) {
      skipped++;
      continue;
    }
    for (const s of b.sessions) ids.add(s.id);
    bundles.push(b);
  }
  if (!bundles.length) throw firstError ?? new StudyError('invalid');
  return { bundles, skipped };
}

/** 꾸러미들의 세션을 한 맵으로 (가져오기 고르기 트리용) */
export function bundleSessions(bundles: readonly StudyBundle[]): SessionMap {
  const out: SessionMap = {};
  for (const b of bundles) for (const s of b.sessions) out[s.id] = s;
  return out;
}
