import { describe, expect, it } from 'vitest';
import { makeDoc, node, edge } from './testFixtures';
import { applyGraphCommand } from './commands';

describe('applyGraphCommand', () => {
  it('adds a node immutably', () => {
    const doc = makeDoc([], []);
    const next = applyGraphCommand(doc, { type: 'addNode', node: node('a', 'text', { prompt: 'hi' }) });
    expect(next.nodes.a).toBeDefined();
    expect(doc.nodes.a).toBeUndefined();
    expect(next.updatedAt).not.toBe(doc.updatedAt);
  });

  it('keeps incident edges when a node is removed', () => {
    const doc = makeDoc([node('a', 'text'), node('b', 'image')], [edge('e1', 'a', 'b')]);
    const next = applyGraphCommand(doc, { type: 'removeNode', nodeId: 'a' });
    expect(next.nodes.a).toBeUndefined();
    expect(next.edges.e1).toBeDefined();
  });

  it('promotes children when a group is removed', () => {
    const doc = makeDoc([node('a', 'note')], []);
    const grouped = applyGraphCommand(doc, { type: 'group', groupId: 'g1', childIds: ['a'], label: '组' });
    const next = applyGraphCommand(grouped, { type: 'removeNode', nodeId: 'g1' });
    expect(next.nodes.a.parentId).toBeUndefined();
    expect(next.nodes.a.position).toEqual({ x: 0, y: 0 });
  });

  it('groups and ungroups nodes while preserving absolute positions', () => {
    const doc = makeDoc([
      { ...node('a', 'note'), position: { x: 100, y: 100 } },
      { ...node('b', 'note'), position: { x: 300, y: 200 } },
    ], []);
    const grouped = applyGraphCommand(doc, { type: 'group', groupId: 'g1', childIds: ['a', 'b'], label: '镜头组' });
    expect(grouped.nodes.a.parentId).toBe('g1');
    expect(grouped.nodes.a.position).toEqual({ x: 24, y: 64 });
    expect(grouped.nodes.g1.position).toEqual({ x: 76, y: 36 });
    const ungrouped = applyGraphCommand(grouped, { type: 'ungroup', groupId: 'g1' });
    expect(ungrouped.nodes.a.position).toEqual({ x: 100, y: 100 });
    expect(ungrouped.nodes.a.parentId).toBeUndefined();
    expect(ungrouped.nodes.g1).toBeUndefined();
  });

  it('patches node data and ui without replacing the node', () => {
    const doc = makeDoc([node('a', 'image', { prompt: 'old' })], []);
    const next = applyGraphCommand(doc, { type: 'setNodeData', nodeId: 'a', patch: { prompt: 'new' } });
    expect(next.nodes.a.data.prompt).toBe('new');
    expect(next.nodes.a.id).toBe('a');
  });
});

/**
 * 嵌套分组：React Flow 里子节点的 position 是相对父节点的。
 * group / ungroup / removeNode 必须保留节点的**绝对**位置，否则一嵌套就跳到原点。
 */
describe('嵌套分组保持绝对位置', () => {
  // G 顶层 (100,100)；R 是 G 的子节点，局部 (10,20) → 绝对 (110,120)
  // C 是 R 的子节点，局部 (5,5) → 绝对 (115,125)
  function nestedChain() {
    const base = makeDoc([
      { ...node('G', 'group'), position: { x: 100, y: 100 } },
      { ...node('R', 'group'), position: { x: 10, y: 20 } },
      { ...node('C', 'note'), position: { x: 5, y: 5 } },
    ], []);
    return {
      ...base,
      nodes: {
        ...base.nodes,
        R: { ...base.nodes.R, parentId: 'G' },
        C: { ...base.nodes.C, parentId: 'R' },
      },
    };
  }

  it('删除嵌套的组时，被提升的子节点留在原来的绝对位置', () => {
    const next = applyGraphCommand(nestedChain(), { type: 'removeNode', nodeId: 'R' });
    expect(next.nodes.C.parentId).toBeUndefined();
    // 曾经的错误实现只加 R 的局部坐标，得到 (15,25)，节点直接跳到原点。
    expect(next.nodes.C.position).toEqual({ x: 115, y: 125 });
  });

  it('解散嵌套的组时，被提升的子节点留在原来的绝对位置', () => {
    const next = applyGraphCommand(nestedChain(), { type: 'ungroup', groupId: 'R' });
    expect(next.nodes.C.parentId).toBeUndefined();
    expect(next.nodes.C.position).toEqual({ x: 115, y: 125 });
  });

  it('把已有父节点的子节点重新分组时，所有节点留在原来的绝对位置', () => {
    // A 是 G 的子节点，局部 (10,20) → 绝对 (110,120)；B 顶层 (300,300)
    const base = makeDoc([
      { ...node('G', 'group'), position: { x: 100, y: 100 } },
      { ...node('A', 'note'), position: { x: 10, y: 20 } },
      { ...node('B', 'note'), position: { x: 300, y: 300 } },
    ], []);
    const doc = { ...base, nodes: { ...base.nodes, A: { ...base.nodes.A, parentId: 'G' } } };

    const next = applyGraphCommand(doc, { type: 'group', groupId: 'N', childIds: ['A', 'B'], label: '新组' });
    // 新组是顶层节点，坐标从两个子节点的绝对位置算出来：(110-24, 120-64) = (86,56)
    expect(next.nodes.N.position).toEqual({ x: 86, y: 56 });
    expect(next.nodes.A.position).toEqual({ x: 24, y: 64 });
    expect(next.nodes.B.position).toEqual({ x: 214, y: 244 });
    // 换算回绝对位置，二者都不能动。
    expect({ x: next.nodes.N.position.x + next.nodes.A.position.x, y: next.nodes.N.position.y + next.nodes.A.position.y }).toEqual({ x: 110, y: 120 });
    expect({ x: next.nodes.N.position.x + next.nodes.B.position.x, y: next.nodes.N.position.y + next.nodes.B.position.y }).toEqual({ x: 300, y: 300 });
  });
});

/**
 * 清理断开的引用。
 *
 * 删节点时连线故意留着，好让用户重新连回去；但有一端节点没了的边
 * 永远连不回去，只能一次性清掉。
 */
describe('pruneDanglingEdges', () => {
  it('删掉已断开的连线（任一端节点没了），留下还能用的', () => {
    const doc = makeDoc(
      [node('a', 'text'), node('b', 'image')],
      [edge('ok', 'a', 'b'), edge('half', 'a', 'gone'), edge('orphan', 'gone', 'gone')],
    );
    const next = applyGraphCommand(doc, { type: 'pruneDanglingEdges' });
    expect(Object.keys(next.edges)).toEqual(['ok']);
  });

  it('没有断开的连线时不动画布，也不更新时间戳', () => {
    const doc = makeDoc([node('a', 'text'), node('b', 'image')], [edge('ok', 'a', 'b')]);
    const next = applyGraphCommand(doc, { type: 'pruneDanglingEdges' });
    expect(next).toBe(doc);
  });

  it('节点与连线都在的画布不受影响', () => {
    const doc = makeDoc([node('a', 'text'), node('b', 'image')], [edge('ok', 'a', 'b')]);
    const next = applyGraphCommand(doc, { type: 'pruneDanglingEdges' });
    expect(next.edges.ok).toBeDefined();
    expect(next.nodes.a).toBeDefined();
  });
});

describe('视频模式命令', () => {
  it('切模式会断掉新模式不收的连线，提示词连线留着', () => {
    const doc = makeDoc(
      [node('t', 'text'), node('i', 'image'), node('v', 'video', { mode: 'reference', prompt: 'x' })],
      [
        edge('e1', 't', 'v'),
        edge('e2', 'i', 'v', 'image', 'references', 'reference_image'),
      ],
    );
    const next = applyGraphCommand(doc, { type: 'setVideoMode', nodeId: 'v', mode: 'firstLast' });
    expect(next.nodes.v.data.mode).toBe('firstLast');
    expect(next.edges.e2).toBeUndefined();
    expect(next.edges.e1).toBeDefined();
  });

  it('切模式 + 连线是一条命令：状态不会停在半路', () => {
    const doc = makeDoc(
      [node('i', 'image'), node('v', 'video', { mode: 't2v', prompt: 'x' })],
      [],
    );
    const link = edge('e1', 'i', 'v', 'image', 'references', 'reference_image');
    const next = applyGraphCommand(doc, { type: 'connectWithMode', targetId: 'v', mode: 'reference', edge: link });
    expect(next.nodes.v.data.mode).toBe('reference');
    expect(next.edges.e1).toBeDefined();
  });
});
