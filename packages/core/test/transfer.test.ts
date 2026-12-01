import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createSeed, SEED_IDS } from '../src/seed';
import { collectStudy, buildStudyPack, StudyError, type StudyBundle } from '../src/study';
import { buildStudyArchive, bundleSessions, pickState, readStudyArchive, studyArchiveFileName, subsetStudyBundle, togglePick } from '../src/transfer';
import { descendantIds } from '../src/tree';

const NOW = new Date(2026, 9, 15, 12).getTime();

function seedBundle(): StudyBundle {
  const { sessions, messages } = createSeed(0);
  return collectStudy({ sessions, messages, annotations: {} }, SEED_IDS.root, NOW)!;
}

/** 같은 트리를 id만 바꿔 다른 학습으로 */
function renamed(b: StudyBundle, tag: string, title = b.title): StudyBundle {
  const map = (id: string) => `${id}-${tag}`;
  return {
    ...b,
    title,
    rootId: map(b.rootId),
    sessions: b.sessions.map((s) => ({ ...s, id: map(s.id), rootId: map(s.rootId), parentId: s.parentId && map(s.parentId), title: s.parentId ? s.title : title })),
    messages: b.messages.map((m) => ({ ...m, id: map(m.id), sessionId: map(m.sessionId) })),
    annotations: [],
  };
}

describe('고르기 (ADR-152)', () => {
  const { sessions } = createSeed(0);
  const all = descendantIds(sessions, SEED_IDS.root);
  const leaf = all.find((id) => id !== SEED_IDS.root && !Object.values(sessions).some((s) => s.parentId === id))!;

  it('켜면 자손과 조상까지, 끄면 자손만 뺀다', () => {
    const on = togglePick(sessions, new Set(), leaf, true);
    expect(on.has(SEED_IDS.root)).toBe(true);
    expect(on.has(leaf)).toBe(true);
    expect(pickState(sessions, on, SEED_IDS.root)).toBe('some');
    const full = togglePick(sessions, new Set(), SEED_IDS.root, true);
    expect(full.size).toBe(all.length);
    expect(pickState(sessions, full, SEED_IDS.root)).toBe('all');
    const off = togglePick(sessions, full, leaf, false);
    expect(off.has(leaf)).toBe(false);
    expect(pickState(sessions, off, SEED_IDS.root)).toBe('some');
    expect(pickState(sessions, new Set(), SEED_IDS.root)).toBe('none');
  });

  it('부분 꾸러미: 고른 세션과 그 메시지만, 루트가 빠지면 null', () => {
    const b = seedBundle();
    expect(subsetStudyBundle(b, new Set())).toBeNull();
    const sub = subsetStudyBundle(b, togglePick(sessions, new Set(), leaf, true))!;
    const ids = new Set(sub.sessions.map((s) => s.id));
    expect(ids.has(leaf)).toBe(true);
    expect(sub.sessions.length).toBeLessThan(b.sessions.length);
    expect(sub.messages.every((m) => ids.has(m.sessionId))).toBe(true);
    // 부모가 빠진 자식은 함께 빠진다
    const orphan = subsetStudyBundle(b, new Set([SEED_IDS.root, leaf]))!;
    const parentPicked = orphan.sessions.every((s) => s.parentId === null || orphan.sessions.some((p) => p.id === s.parentId));
    expect(parentPicked).toBe(true);
  });
});

describe('여러 학습 zip (ADR-152)', () => {
  it('하나면 기존 꾸러미와 같다', () => {
    const b = seedBundle();
    expect(readStudyArchive(buildStudyArchive([b])).bundles).toEqual([b]);
    expect(studyArchiveFileName([b], NOW)).toMatch(/\.zip$/);
  });

  it('여럿이면 학습마다 폴더, 같은 제목은 (2)', () => {
    const a = renamed(seedBundle(), 'a', '같은 제목');
    const b = renamed(seedBundle(), 'b', '같은 제목');
    const zip = buildStudyArchive([a, b]);
    const names = Object.keys(unzipSync(zip));
    expect(names).toContain('같은 제목/study.json');
    expect(names).toContain('같은 제목 (2)/study.json');
    const back = readStudyArchive(zip);
    expect(back.bundles.map((x) => x.rootId)).toEqual([a.rootId, b.rootId]);
    expect(back.skipped).toBe(0);
    expect(Object.keys(bundleSessions(back.bundles))).toHaveLength(a.sessions.length + b.sessions.length);
    expect(studyArchiveFileName([a, b], NOW)).toContain('2026-10-15');
  });

  it('깨진 것·id가 겹치는 것은 빼고, 모두 깨지면 오류', () => {
    const a = renamed(seedBundle(), 'a');
    const files = unzipSync(buildStudyArchive([a, renamed(seedBundle(), 'b')]));
    const dirs = Object.keys(files).filter((n) => n.endsWith('study.json'));
    const zip = zipSync({ ...files, 'x/study.json': strToU8('{'), 'dup/study.json': files[dirs[0]!]! });
    const r = readStudyArchive(zip);
    expect(r.bundles).toHaveLength(2);
    expect(r.skipped).toBe(2);
    expect(() => readStudyArchive(zipSync({ 'study.json': strToU8('{') }))).toThrow(StudyError);
    // 기존 단일 꾸러미도 읽힌다
    expect(readStudyArchive(buildStudyPack(a)).bundles[0]!.rootId).toBe(a.rootId);
  });
});
