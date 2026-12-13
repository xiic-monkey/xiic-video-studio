import { describe, expect, it } from 'vitest';
import { layoutBoard } from './layout';
import { makeDoc, node, edge } from './testFixtures';
import type { BoardNode } from '../types';

function at(id: string, type: string, x: number, y: number, size?: { width: number; height: number }): BoardNode {
  const base = node(id, type);
  return { ...base, position: { x, y }, ...(size ? { size } : {}) };
}

function spotOf(placements: { nodeId: string; position: { x: number; y: number } }[], nodeId: string) {
  return placements.find((item) => item.nodeId === nodeId)!.position;
}

describe('一键整理', () => {
  it('上游节点排在左边，下游排在右边', () => {
    const doc = makeDoc(
      [at('a', 'text', 900, 20), at('b', 'image', 10, 700), at('c', 'video', 500, 400)],
      [edge('e1', 'a', 'b'), edge('e2', 'b', 'c')],
    );
    const placements = layoutBoard(doc);
    expect(spotOf(placements, 'a').x).toBeLessThan(spotOf(placements, 'b').x);
    expect(spotOf(placements, 'b').x).toBeLessThan(spotOf(placements, 'c').x);
  });

  it('同一列的节点从上往下排，互不重叠', () => {
    // a 是上游，b、c 都从 a 出发，所以 b 和 c 同列。
    const doc = makeDoc(
      [at('a', 'text', 0, 0), at('b', 'image', 0, 500), at('c', 'video', 0, 900)],
      [edge('e1', 'a', 'b'), edge('e2', 'a', 'c')],
    );
    const placements = layoutBoard(doc);
    const b = spotOf(placements, 'b');
    const c = spotOf(placements, 'c');
    expect(b.x).toBe(c.x);
    expect(b.y).toBeLessThan(c.y);
    expect(c.y - b.y).toBeGreaterThanOrEqual(200);
    // 下游列在 a 的右边。
    expect(b.x).toBeGreaterThan(spotOf(placements, 'a').x);
  });

  it('整体平移：整理后内容左上角还在原处，画布不跳', () => {
    const doc = makeDoc(
      [at('a', 'text', 1000, 800), at('b', 'image', 1200, 1200)],
      [edge('e1', 'a', 'b')],
    );
    const placements = layoutBoard(doc);
    const minX = Math.min(...placements.map((item) => item.position.x));
    const minY = Math.min(...placements.map((item) => item.position.y));
    expect(minX).toBe(1000);
    expect(minY).toBe(800);
  });

  it('组整体搬动，成员相对位置不变', () => {
    const group = at('g', 'group', 400, 300, { width: 400, height: 300 });
    const child = { ...at('c', 'text', 20, 20), parentId: 'g' };
    const doc = { ...makeDoc([group], []), nodes: { g: group, c: child } };
    const placements = layoutBoard(doc);
    // 组内成员不在结果里：它跟着父组走，单独给它算绝对坐标会把它拽出组。
    expect(placements.map((item) => item.nodeId)).toEqual(['g']);
  });

  it('跨组的连线按组的祖先排布', () => {
    const group = at('g', 'group', 0, 0, { width: 400, height: 300 });
    const child = { ...at('c', 'text', 20, 20), parentId: 'g' };
    const doc = {
      ...makeDoc([group, at('v', 'video', 900, 600)], [edge('e1', 'c', 'v')]),
      nodes: { g: group, c: child, v: node('v', 'video') },
    };
    const placements = layoutBoard(doc);
    expect(spotOf(placements, 'g').x).toBeLessThan(spotOf(placements, 'v').x);
  });

  it('有环也不崩', () => {
    const doc = makeDoc(
      [at('a', 'text', 0, 0), at('b', 'image', 400, 0)],
      [edge('e1', 'a', 'b'), edge('e2', 'b', 'a')],
    );
    expect(() => layoutBoard(doc)).not.toThrow();
  });

  it('空画布返回空', () => {
    expect(layoutBoard(makeDoc([], []))).toEqual([]);
  });
});
