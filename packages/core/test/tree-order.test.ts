import { describe, expect, it } from 'vitest';
import type { Session } from '../src/model';
import { listedRootSessions, orderedChildrenOf, reorderValue, rootReorderPatch, type SessionMap } from '../src/tree';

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

describe('root order (ADR-151)', () => {
  const root = (id: string, updatedAt: number): Session => ({ ...mk(id, null, updatedAt), rootId: id });
  const roots = (): SessionMap => ({ p: root('p', 100), q: root('q', 200), s: root('s', 300) });
  const msgs = (m: SessionMap) => Object.fromEntries(Object.keys(m).map((id) => [id, [{} as never]]));
  const list = (m: SessionMap) => listedRootSessions(m, msgs(m)).map((s) => s.id);
  const apply = (m: SessionMap, patch: Record<string, number>): SessionMap => {
    const out = { ...m };
    for (const [id, order] of Object.entries(patch)) out[id] = { ...out[id]!, order };
    return out;
  };
  const moveRoot = (m: SessionMap, id: string, target: string, place: 'before' | 'after') => {
    const patch = rootReorderPatch(m, msgs(m), id, target, place);
    expect(patch).toBeTruthy();
    return apply(m, patch!);
  };

  it('defaults to most recently updated first', () => {
    expect(list(roots())).toEqual(['s', 'q', 'p']);
  });

  it('moves roots and freezes the rest so updates do not reshuffle them', () => {
    let m = moveRoot(roots(), 'p', 's', 'before');
    expect(list(m)).toEqual(['p', 's', 'q']);
    m = { ...m, q: { ...m.q!, updatedAt: 999 } };
    expect(list(m)).toEqual(['p', 's', 'q']);
    m = moveRoot(m, 'p', 'q', 'after');
    expect(list(m)).toEqual(['s', 'q', 'p']);
  });

  it('puts new unordered roots on top', () => {
    let m = moveRoot(roots(), 'p', 's', 'before');
    m = { ...m, n: root('n', 400) };
    expect(list(m)).toEqual(['n', 'p', 's', 'q']);
  });

  it('rejects children, no-op and unknown ids', () => {
    const m = { ...roots(), c: { ...mk('c', 'p', 50), rootId: 'p' } };
    expect(rootReorderPatch(m, msgs(m), 's', 'q', 'before')).toBeUndefined();
    expect(rootReorderPatch(m, msgs(m), 'c', 'q', 'before')).toBeUndefined();
    expect(rootReorderPatch(m, msgs(m), 'zz', 'q', 'before')).toBeUndefined();
  });
});
