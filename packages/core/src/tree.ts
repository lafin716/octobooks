import type { ID, Message, Session } from './model';

export type SessionMap = Record<ID, Session>;

/** 루트부터 대상까지의 경로 (대상 포함) */
export function pathToRoot(sessions: SessionMap, id: ID): Session[] {
  const path: Session[] = [];
  const seen = new Set<ID>();
  let cur: Session | undefined = sessions[id];
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.unshift(cur);
    cur = cur.parentId ? sessions[cur.parentId] : undefined;
  }
  return path;
}

export function childrenOf(sessions: SessionMap, parentId: ID | null): Session[] {
  return Object.values(sessions)
    .filter((s) => s.parentId === parentId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** 사이드바 정렬 키: 끌어서 정한 순서, 없으면 만든 시각 (ADR-149) */
const sortKey = (s: Session) => s.order ?? s.createdAt;

/** 사이드바에 보이는 하위 목록 순서: 끌어서 정한 순서를 따르고, 같으면 만든 순서 */
export function orderedChildrenOf(sessions: SessionMap, parentId: ID): Session[] {
  return childrenOf(sessions, parentId).sort((a, b) => sortKey(a) - sortKey(b) || a.createdAt - b.createdAt);
}

/**
 * 하위 항목 id를 같은 부모의 target 앞(before)·뒤(after)로 옮길 때 줄 새 order.
 * 이웃 둘 사이 가운데 값을 써서 다른 형제는 건드리지 않는다. 부모가 다르거나 제자리면 undefined (ADR-149)
 */
export function reorderValue(sessions: SessionMap, id: ID, targetId: ID, place: 'before' | 'after'): number | undefined {
  const s = sessions[id];
  const target = sessions[targetId];
  if (!s || !target || id === targetId || !s.parentId || s.parentId !== target.parentId) return undefined;
  const list = orderedChildrenOf(sessions, s.parentId).filter((c) => c.id !== id);
  const at = list.findIndex((c) => c.id === targetId) + (place === 'after' ? 1 : 0);
  const prev = list[at - 1];
  const next = list[at];
  const cur = orderedChildrenOf(sessions, s.parentId).findIndex((c) => c.id === id);
  if (cur === at) return undefined;
  if (prev && next) return (sortKey(prev) + sortKey(next)) / 2;
  if (prev) return sortKey(prev) + 1;
  if (next) return sortKey(next) - 1;
  return undefined;
}

/** 루트 정렬 키: 끌어서 정한 순서, 없으면 최근에 바뀐 것이 위로 (ADR-151) */
const rootKey = (s: Session) => s.order ?? -s.updatedAt;

/** 루트 세션 목록: 끌어서 정한 순서를 따르고, 순서가 없는 루트는 최근 순으로 위에 (ADR-151) */
export function rootSessions(sessions: SessionMap): Session[] {
  return childrenOf(sessions, null).sort((a, b) => rootKey(a) - rootKey(b) || b.updatedAt - a.updatedAt);
}

type MessageMap = Record<ID, readonly Message[] | undefined>;

/**
 * 아직 대화를 시작하지 않은 루트 대화(초안) id. 목록·검색에 보이지 않고 첫 메시지를 보내면 나타난다 (ADR-074).
 * 원격 모드처럼 메시지를 아직 불러오지 않은 세션은 초안으로 보지 않는다.
 */
export function draftSessionIds(sessions: SessionMap, messages: MessageMap): Set<ID> {
  const parents = new Set(Object.values(sessions).map((s) => s.parentId));
  const out = new Set<ID>();
  for (const s of Object.values(sessions)) {
    if (s.parentId === null && !s.kind && messages[s.id]?.length === 0 && !parents.has(s.id)) out.add(s.id);
  }
  return out;
}

/** 사이드바에 보이는 루트 세션 (초안 제외, 최근 순) */
export function listedRootSessions(sessions: SessionMap, messages: MessageMap): Session[] {
  const drafts = draftSessionIds(sessions, messages);
  return rootSessions(sessions).filter((r) => !drafts.has(r.id));
}

/**
 * 루트 id를 목록의 target 앞·뒤로 옮길 때 저장할 order들.
 * 아직 순서가 없는 목록 루트는 지금 보이는 자리(-updatedAt)로 굳혀 함께 돌려준다. 이후 새 루트는 맨 위에 나타난다.
 * 루트가 아니거나 제자리면 undefined (ADR-151)
 */
export function rootReorderPatch(
  sessions: SessionMap,
  messages: MessageMap,
  id: ID,
  targetId: ID,
  place: 'before' | 'after',
): Record<ID, number> | undefined {
  const s = sessions[id];
  const target = sessions[targetId];
  if (!s || !target || id === targetId || s.parentId !== null || target.parentId !== null) return undefined;
  const listed = listedRootSessions(sessions, messages);
  if (!listed.some((r) => r.id === id) || !listed.some((r) => r.id === targetId)) return undefined;
  const list = listed.filter((r) => r.id !== id);
  const at = list.findIndex((r) => r.id === targetId) + (place === 'after' ? 1 : 0);
  if (listed.findIndex((r) => r.id === id) === at) return undefined;
  const patch: Record<ID, number> = {};
  for (const r of list) if (r.order === undefined) patch[r.id] = rootKey(r);
  const prev = list[at - 1];
  const next = list[at];
  if (prev && next) patch[id] = (rootKey(prev) + rootKey(next)) / 2;
  else if (prev) patch[id] = rootKey(prev) + 1;
  else if (next) patch[id] = rootKey(next) - 1;
  else return undefined;
  return patch;
}

/** 다시 쓸 초안 (가장 최근에 만든 것) */
export function findDraftSession(sessions: SessionMap, messages: MessageMap): ID | undefined {
  const drafts = draftSessionIds(sessions, messages);
  return [...drafts].map((id) => sessions[id]!).sort((a, b) => b.createdAt - a.createdAt)[0]?.id;
}

/** 자기 자신을 포함한 모든 자손 id (DFS 순서) */
export function descendantIds(sessions: SessionMap, id: ID): ID[] {
  const out: ID[] = [];
  const walk = (cur: ID) => {
    out.push(cur);
    for (const c of childrenOf(sessions, cur)) walk(c.id);
  };
  if (sessions[id]) walk(id);
  return out;
}

export function depthOf(sessions: SessionMap, id: ID): number {
  return Math.max(0, pathToRoot(sessions, id).length - 1);
}

/** 특정 메시지에서 파생된 자식 가지들 */
export function branchesOfMessage(sessions: SessionMap, messageId: ID): Session[] {
  return Object.values(sessions)
    .filter((s) => s.anchor?.messageId === messageId)
    .sort((a, b) => (a.anchor!.startOffset - b.anchor!.startOffset) || a.createdAt - b.createdAt);
}

/** 직접 만든 하위 세션 제목: 질문 첫 줄 앞 24자 */
export function subSessionTitle(question: string): string {
  const line = question.trim().split('\n')[0]!.replace(/\s+/g, ' ');
  return line.length > 24 ? `${line.slice(0, 24)}…` : line;
}

/** 앵커 없이 직접 만든 하위 세션(각주). 만든 순서 */
export function footnoteChildren(sessions: SessionMap, parentId: ID): Session[] {
  return childrenOf(sessions, parentId).filter((s) => !s.anchor);
}

export interface BreadcrumbItem {
  id: ID;
  title: string;
  /** 생략 표시용 */
  ellipsis?: boolean;
}

/** 루트 > … > 현재. maxItems를 넘으면 루트와 마지막 (maxItems-2)개만 남기고 가운데를 생략 */
export function breadcrumb(sessions: SessionMap, id: ID, maxItems = 4): BreadcrumbItem[] {
  const path = pathToRoot(sessions, id).map((s) => ({ id: s.id, title: s.title }));
  if (path.length <= maxItems) return path;
  const tail = path.slice(path.length - (maxItems - 2));
  const hidden = path[path.length - tail.length - 1]!;
  return [path[0]!, { id: hidden.id, title: '…', ellipsis: true }, ...tail];
}
