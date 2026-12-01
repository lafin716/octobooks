import { describe, expect, it } from 'vitest';
import { collectStudyCards } from '../src/notes';
import { createSeed } from '../src/seed';

function seedRoot() {
  const { sessions, messages } = createSeed(0);
  const root = Object.values(sessions).find((s) => s.parentId === null && Object.values(sessions).some((c) => c.parentId === s.id))!;
  return { sessions, messages, root };
}

describe('가지 카드 모으기', () => {
  it('가지를 DFS 순서로 계층 번호·경로·앵커 문맥과 함께 모은다', () => {
    const { sessions, messages, root } = seedRoot();
    const cards = collectStudyCards(sessions, messages, root.id);
    expect(cards.length).toBeGreaterThanOrEqual(4);
    expect(cards[0]!.number).toBe('1');
    expect(cards[0]!.path).toEqual([root.title]);
    // 3단계 깊이 가지: 번호와 경로가 부모를 따른다
    const deep = cards.find((c) => c.depth === 3)!;
    expect(deep.number.split('.')).toHaveLength(3);
    expect(deep.path).toHaveLength(3);
    const parent = cards.find((c) => c.number === deep.number.split('.').slice(0, 2).join('.'))!;
    expect(deep.path[2]).toBe(parent.title);
    for (const c of cards) {
      expect(c.context?.text, c.title).toBe(c.anchorText);
    }
    expect(cards.filter((c) => c.summary)).toHaveLength(2);
  });
});
