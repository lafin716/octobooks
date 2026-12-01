import { describe, expect, it } from 'vitest';
import type { Session } from '../src/model';
import { orderedChildrenOf, reorderValue, type SessionMap } from '../src/tree';

const mk = (id: string, parentId: string | null, createdAt: number, order?: number): Session => ({
  id,
  parentId,
  rootId: 'r',
  title: id,
  createdAt,
  updatedAt: createdAt,
  ...(order !== undefined ? { order } : {}),
});

const base = (): SessionMap => ({
  r: mk('r', null, 0),
  a: mk('a', 'r', 10),
  b: mk('b', 'r', 20),
  c: mk('c', 'r', 30),
  x: mk('x', 'a', 40),
});

const ids = (m: SessionMap, p: string) => orderedChildrenOf(m, p).map((s) => s.id);
const move = (m: SessionMap, id: string, target: string, place: 'before' | 'after'): SessionMap => {
  const order = reorderValue(m, id, target, place);
  expect(order).toBeTypeOf('number');
  return { ...m, [id]: { ...m[id]!, order: order! } };
};

describe('sidebar sibling order (ADR-149)', () => {
  it('defaults to creation order', () => {
    expect(ids(base(), 'r')).toEqual(['a', 'b', 'c']);
  });

  it('moves to top, bottom and middle', () => {
    let m = move(base(), 'c', 'a', 'before');
    expect(ids(m, 'r')).toEqual(['c', 'a', 'b']);
    m = move(m, 'c', 'b', 'after');
    expect(ids(m, 'r')).toEqual(['a', 'b', 'c']);
    m = move(m, 'a', 'b', 'after');
    expect(ids(m, 'r')).toEqual(['b', 'a', 'c']);
    m = move(m, 'c', 'a', 'before');
    expect(ids(m, 'r')).toEqual(['b', 'c', 'a']);
  });

  it('keeps working after many moves between the same neighbours', () => {
    let m = base();
    for (let i = 0; i < 30; i++) m = move(m, i % 2 ? 'b' : 'c', 'a', 'after');
    expect(ids(m, 'r')[0]).toBe('a');
    expect(new Set(ids(m, 'r')).size).toBe(3);
  });

  it('rejects no-op, other parents and roots', () => {
    const m = base();
    expect(reorderValue(m, 'a', 'b', 'before')).toBeUndefined();
    expect(reorderValue(m, 'b', 'a', 'after')).toBeUndefined();
    expect(reorderValue(m, 'a', 'a', 'after')).toBeUndefined();
    expect(reorderValue(m, 'x', 'b', 'before')).toBeUndefined();
    expect(reorderValue(m, 'r', 'a', 'before')).toBeUndefined();
  });
});
