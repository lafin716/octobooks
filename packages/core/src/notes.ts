import { excerptAround } from './anchor';
import type { MessageMap } from './context';
import type { ID, Session } from './model';
import { childrenOf, type SessionMap } from './tree';

/**
 * 세션 트리의 가지(앵커 + 요약)를 트리 순서·계층 번호로 모은다 (ADR-022).
 * 학습 꾸러미(study.ts)가 쓴다. 순수 함수. (이해 노트 화면은 ADR-152로 없앴다)
 */
export interface StudyCard {
  sessionId: ID;
  /** 루트 바로 아래 가지 = 1 */
  depth: number;
  /** 계층 번호: "1", "1.2", … */
  number: string;
  title: string;
  /** 루트 → 부모 제목 */
  path: string[];
  /** 가지를 친 원문 텍스트 (앵커) */
  anchorText?: string;
  /** 앵커 주변 원문 (마크다운 기호 제거) */
  context?: { before: string; text: string; after: string };
  summary?: string;
}

export function collectStudyCards(sessions: SessionMap, messages: MessageMap, rootId: ID): StudyCard[] {
  const root = sessions[rootId];
  if (!root) return [];
  const out: StudyCard[] = [];
  const walk = (parent: Session, depth: number, prefix: string, path: string[]) => {
    childrenOf(sessions, parent.id).forEach((s, i) => {
      const number = prefix ? `${prefix}.${i + 1}` : String(i + 1);
      const a = s.anchor;
      const msg = a ? messages[parent.id]?.find((m) => m.id === a.messageId) : undefined;
      out.push({
        sessionId: s.id,
        depth,
        number,
        title: s.title,
        path,
        anchorText: a?.text,
        context: a && msg ? excerptAround(msg.content, a.startOffset, a.endOffset, 60) : undefined,
        summary: s.summary?.trim() || undefined,
      });
      walk(s, depth + 1, number, [...path, s.title]);
    });
  };
  walk(root, 1, '', [root.title]);
  return out;
}
