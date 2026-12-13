import { describe, expect, it } from 'vitest';
import { placeCopy, placeNear, placeNewNode } from './placement';
import { makeDoc, node } from './testFixtures';
import type { BoardDoc, BoardNode } from '../types';

function at(id: string, type: string, x: number, y: number, size?: { width: number; height: number }): BoardNode {
  const base = node(id, type);
  return { ...base, position: { x, y }, ...(size ? { size } : {}) };
}

function overlaps(a: { x: number; y: number }, b: BoardNode, aw = 264, ah = 200): boolean {
  const bx = b.position.x;
  const by = b.position.y;
  const bw = b.size?.width ?? 264;
  const bh = b.size?.height ?? 200;
  return a.x < bx + bw && bx < a.x + aw && a.y < by + bh && by < a.y + ah;
}

describe('新节点落位', () => {
  it('期望点空着时直接落在期望点', () => {
    const doc = makeDoc([at('a', 'text', 0, 0)], []);
    const spot = placeNewNode({ doc, preferred: { x: 800, y: 600 } });
    expect(spot.x).toBe(800 - 132);
    expect(spot.y).toBe(600 - 100);
  });

  it('期望点被压住时挪到旁边，不与已有卡片重叠', () => {
    const a = at('a', 'text', 100, 100);
    const doc = makeDoc([a], []);
    const spot = placeNewNode({ doc, preferred: { x: 232, y: 200 } });
    expect(overlaps(spot, a)).toBe(false);
  });

  it('连续加三个节点，三张卡片互不重叠', () => {
    const doc = makeDoc([], []);
    const spots = [{ x: 132, y: 100 }];
    for (let index = 1; index < 3; index += 1) {
      const working = { ...doc, nodes: Object.fromEntries(spots.map((position, i) => [`n${i}`, { ...at(`n${i}`, 'text', position.x, position.y) }])) };
      spots.push(placeNewNode({ doc: working, preferred: { x: 132, y: 100 } }));
    }
    for (let i = 0; i < spots.length; i += 1) {
      for (let j = i + 1; j < spots.length; j += 1) {
        expect(overlaps(spots[i], { ...at('x', 'text', spots[j].x, spots[j].y) })).toBe(false);
      }
    }
  });

  it('没给期望点时追加到内容最右侧', () => {
    const doc = makeDoc([at('a', 'text', 100, 100), at('b', 'text', 400, 100)], []);
    const spot = placeNewNode({ doc });
    expect(spot.x).toBeGreaterThanOrEqual(400 + 264);
  });

  it('空画布也有落点', () => {
    const doc = makeDoc([], []);
    expect(typeof placeNewNode({ doc }).x).toBe('number');
  });
});

describe('分组里的节点', () => {
  it('组内成员的绝对位置参与重叠判断', () => {
    const group = at('g', 'group', 0, 0, { width: 400, height: 400 });
    // 成员被拖到了组框外（局部 x=600 → 绝对 x=600），编组时算的盒子没跟着变。
    const child = { ...at('c', 'text', 600, 20), parentId: 'g' };
    const doc: BoardDoc = {
      ...makeDoc([group], []),
      nodes: { g: group, c: child },
    };
    const spot = placeNewNode({ doc, preferred: { x: 600 + 132, y: 20 + 100 } });
    expect(spot.x === 600 + 132 && spot.y === 20 + 100).toBe(false);
  });
});

describe('复制节点', () => {
  it('副本落在原节点右边，不压住原件', () => {
    const a = at('a', 'image', 100, 100);
    const doc = makeDoc([a], []);
    const spot = placeCopy(doc, 'a');
    expect(overlaps(spot, a)).toBe(false);
    expect(spot.x).toBeGreaterThan(a.position.x);
  });
});

describe('贴边落位', () => {
  it('锚点空着时保持锚点位置', () => {
    const doc = makeDoc([at('a', 'text', 0, 0)], []);
    expect(placeNear(doc, { x: 900, y: 900 })).toEqual({ x: 900, y: 900 });
  });
});
