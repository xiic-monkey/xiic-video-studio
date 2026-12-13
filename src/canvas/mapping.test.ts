import { beforeEach, describe, expect, it } from 'vitest';
import type { RunRecord } from '../domain/types';
import { computeStaleSet } from '../domain/graph/stale';
import type { CacheContext } from '../domain/graph/cacheKey';
import { edge, makeDoc, node } from '../domain/graph/testFixtures';
import { topoSort } from '../domain/graph/topo';
import { validateBoard } from '../domain/graph/validate';
import { danglingEdgeCount, pickDropPort, planDropConnection, recordMeasured, resetMappingCaches, toFlowEdges, toFlowNodes } from './mapping';
import { danglingEdgeIds } from '../domain/graph/dangling';
import { createNode, getNodeDefinition } from '../domain/nodes/definitions';

function run(nodeId: string, id: string): RunRecord {
  return {
    id, projectId: 'project_test', boardId: 'board_test', nodeId,
    action: 'generate', cacheKey: 'stale-on-purpose', status: 'succeeded',
    promptSnapshot: { text: '', segments: [], hash: 'h', locked: false },
    params: {}, inputAssetIds: [], outputAssetIds: ['asset_1'], selectedAssetId: 'asset_1',
    startedAt: '2026-10-31T00:00:00.000Z',
  };
}

function wideBoard(count: number) {
  const nodes = Array.from({ length: count }, (_, index) => {
    const type = index % 3 === 0 ? 'text' : index % 3 === 1 ? 'image' : 'video';
    const col = Math.floor(index / 25);
    return { ...node(`n${index}`, type, { prompt: `提示 ${index}` }), position: { x: col * 320, y: (index % 25) * 220 } };
  });
  const links = nodes.slice(1).map((item, index) => edge(`e${index}`, `n${index}`, item.id));
  const doc = makeDoc(nodes, links);
  const ctx: CacheContext = {
    runs: nodes.map((item, index) => run(item.id, `run_${index}`)),
    runtime: Object.fromEntries(nodes.map((item) => [item.id, { providerId: 'openai-compatible', model: 'm', params: {} }])),
    promptHashes: Object.fromEntries(nodes.map((item) => [item.id, `hash-${item.id}`])),
  };
  return { doc, ctx };
}

describe('canvas mapping', () => {
  it('maps domain nodes to React Flow nodes with parent and size', () => {
    const doc = makeDoc([
      { ...node('g', 'group'), size: { width: 400, height: 300 } },
      { ...node('t', 'text'), parentId: 'g', position: { x: 20, y: 30 }, size: { width: 260, height: 180 } },
    ], []);
    const flow = toFlowNodes(doc);
    const child = flow.find((item) => item.id === 't')!;
    expect(child.parentId).toBe('g');
    expect(child.position).toEqual({ x: 20, y: 30 });
    expect(child.style).toEqual({ width: 260, height: 180 });
    expect(child.data.domain.type).toBe('text');
  });

  it('maps edges with handles and a readable role label', () => {
    const doc = makeDoc([node('t', 'text'), node('i', 'image')], [edge('e1', 't', 'i')]);
    const [flowEdge] = toFlowEdges(doc);
    expect(flowEdge.sourceHandle).toBe('text');
    expect(flowEdge.targetHandle).toBe('prompt');
    expect(flowEdge.label).toBe('提示词');
  });

  it('hides dangling edges but counts them', () => {
    const doc = makeDoc([node('t', 'text')], [edge('e1', 't', 'missing')]);
    expect(toFlowEdges(doc)).toEqual([]);
    expect(danglingEdgeCount(doc)).toBe(1);
  });

  it('lists the dangling edge ids so they can be pruned', () => {
    const doc = makeDoc(
      [node('t', 'text'), node('i', 'image')],
      [edge('ok', 't', 'i'), edge('half', 't', 'missing'), edge('orphan', 'gone', 'gone')],
    );
    expect(danglingEdgeIds(doc)).toEqual(['half', 'orphan']);
    expect(danglingEdgeCount(doc)).toBe(2);
  });

  it('marks selected edges visually so the click is visible', () => {
    const doc = makeDoc([node('t', 'text'), node('i', 'image')], [edge('e1', 't', 'i'), edge('e2', 'i', 't')]);
    const [plain] = toFlowEdges(doc);
    const [selected] = toFlowEdges(doc, new Set(['e1']));
    expect(plain.className).toBeUndefined();
    expect(plain.selected).toBe(false);
    expect(plain.style?.strokeWidth).toBe(1.4);
    expect(selected.selected).toBe(true);
    expect(selected.className).toBe('is-selected');
    expect(selected.style?.strokeWidth).toBe(2.8);
  });
});

describe('拖素材落到节点上时自动接哪个端口', () => {
  function video(mode: string) {
    const base = createNode('video', { x: 0, y: 0 });
    return { ...base, data: { ...base.data, mode } };
  }

  it('文生视频模式不接受素材：不选端口，也不连一条必然报错的边', () => {
    const def = getNodeDefinition('video')!;
    expect(pickDropPort(def, video('t2v'), 'image')).toBeUndefined();
    expect(pickDropPort(def, video('t2v'), 'video')).toBeUndefined();
    expect(pickDropPort(def, video('t2v'), 'audio')).toBeUndefined();
  });

  it('全能参考模式接参考素材，首尾帧模式接首帧', () => {
    const def = getNodeDefinition('video')!;
    expect(pickDropPort(def, video('reference'), 'image')?.key).toBe('references');
    expect(pickDropPort(def, video('reference'), 'video')?.key).toBe('referenceVideo');
    expect(pickDropPort(def, video('reference'), 'audio')?.key).toBe('referenceAudio');
    expect(pickDropPort(def, video('firstLast'), 'image')?.key).toBe('start');
  });

  it('图片节点优先接参考图', () => {
    const def = getNodeDefinition('image')!;
    const target = createNode('image', { x: 0, y: 0 });
    expect(pickDropPort(def, target, 'image')?.key).toBe('references');
  });

  it('没有匹配端口时返回 undefined', () => {
    const def = getNodeDefinition('note')!;
    const target = createNode('note', { x: 0, y: 0 });
    expect(pickDropPort(def, target, 'image')).toBeUndefined();
    expect(pickDropPort(undefined, target, 'image')).toBeUndefined();
  });
});

describe('拖放连线决策', () => {
  function video(mode: string) {
    const base = createNode('video', { x: 0, y: 0 });
    return { ...base, data: { ...base.data, mode } };
  }

  it('文生视频模式：拖图片上去会切到全能参考，而不是丢一句「不接受」', () => {
    // 用户的意图很明确：把图当参考。模式应该跟着连线走。
    const target = video('t2v');
    const doc = makeDoc([node('src', 'image_source', { kind: 'image', assetId: 'a1' }), target], []);
    const plan = planDropConnection(doc, 'src', 'image', target, 'image');
    expect(plan.blocked).toBeUndefined();
    expect(plan.port?.key).toBe('references');
    expect(plan.switchMode).toBe('reference');
  });

  it('切换会断掉已有连线时不动手：只在连线模式里拒绝', () => {
    // 首尾帧模式下已经接了首帧，再拖一段视频素材进来就得切到全能参考——
    // 而切过去会把首帧断掉，这不是「顺手切一下」，得让人自己决定。
    const target = { ...video('firstLast'), id: 'v' };
    const doc = makeDoc(
      [node('src', 'video_source', { kind: 'video', assetId: 'a1' }), node('frame', 'image_source', { kind: 'image', assetId: 'a2' }), target],
      [edge('e1', 'frame', 'v', 'image', 'start', 'first_frame')],
    );
    const plan = planDropConnection(doc, 'src', 'video', target, 'video');
    // 不自动切模式，也不连：只把「为什么不能连、要怎么才能连」说清楚。
    expect(plan.switchMode).toBeUndefined();
    expect(plan.blocked).toContain('首尾帧');
    expect(plan.blocked).toContain('全能参考');
  });

  it('文生视频模式：拖视频素材上去会切到全能参考', () => {
    const target = { ...video('t2v'), id: 'v' };
    const doc = makeDoc([node('src', 'video_source', { kind: 'video', assetId: 'a1' }), target], []);
    const plan = planDropConnection(doc, 'src', 'video', target, 'video');
    expect(plan.port?.key).toBe('referenceVideo');
    expect(plan.switchMode).toBe('reference');
  });

  it('拒绝时把真实原因带出来，不含糊成「当前模式不接受」', () => {
    // 真实原因是「参考视频已经被占着」，跟模式无关：
    // 含糊成「当前模式下不接受这类素材」会把人引到改模式上，
    // 而改模式反而会断掉那条旧边。
    const target = { ...video('t2v'), id: 'v' };
    const doc = makeDoc(
      [node('src', 'video_source', { kind: 'video', assetId: 'a1' }), node('old', 'video_source', { kind: 'video', assetId: 'a2' }), target],
      [edge('e1', 'old', 'v', 'video', 'referenceVideo', 'reference_video')],
    );
    const plan = planDropConnection(doc, 'src', 'video', target, 'video');
    expect(plan.blocked).toContain('只能连接一个来源');
    expect(plan.switchMode).toBeUndefined();
  });

  it('单入端口换源：摘掉旧边再连，不被「只能连接一个来源」拦住', () => {
    // 局部重绘的「源图」是单入端口，拖新图上去应该换掉旧图。
    const target = node('ip', 'inpaint', { prompt: '换成红衣' });
    const doc = makeDoc(
      [node('src1', 'image_source', { kind: 'image', assetId: 'a1' }), node('src2', 'image_source', { kind: 'image', assetId: 'a2' }), target],
      [edge('e1', 'src1', 'ip', 'image', 'source', 'source_image')],
    );
    const plan = planDropConnection(doc, 'src2', 'image', target, 'image');
    expect(plan.blocked).toBeUndefined();
    expect(plan.port?.key).toBe('source');
    expect(plan.replaceEdgeId).toBe('e1');
  });

  it('多入端口不摘旧边', () => {
    const target = node('img', 'image', { prompt: '海报' });
    const doc = makeDoc(
      [node('src1', 'image_source', { kind: 'image', assetId: 'a1' }), node('src2', 'image_source', { kind: 'image', assetId: 'a2' }), target],
      [edge('e1', 'src1', 'img', 'image', 'references', 'reference_image')],
    );
    const plan = planDropConnection(doc, 'src2', 'image', target, 'image');
    expect(plan.replaceEdgeId).toBeUndefined();
    expect(plan.blocked).toBeUndefined();
  });

  it('目标节点没有能接这类素材的端口时，连线计划为空', () => {
    const target = node('t', 'text');
    const doc = makeDoc([node('src', 'image_source', { kind: 'image', assetId: 'a1' }), target], []);
    const plan = planDropConnection(doc, 'src', 'image', target, 'image');
    expect(plan.port).toBeUndefined();
    expect(plan.blocked).toBeUndefined();
  });

  it('连线被判为非法时给出原因，不连这条边', () => {
    // 防御网：源节点不在画布里时连线不成立，必须拦下来而不是默默连上。
    const target = node('img', 'image', { prompt: '海报' });
    const doc = makeDoc([target], []);
    const plan = planDropConnection(doc, 'ghost', 'image', target, 'image');
    expect(plan.blocked).toBeTruthy();
  });
});

describe('toFlowNodes 的 data 身份缓存', () => {
  beforeEach(() => resetMappingCaches());

  it('reuses the same data object for unchanged nodes', () => {
    const { doc } = wideBoard(3);
    const first = toFlowNodes(doc);
    const second = toFlowNodes(doc);
    expect(second[0].data).toBe(first[0].data);
  });

  it('only replaces the data object of nodes whose stale flag changed', () => {
    const { doc } = wideBoard(3);
    const before = toFlowNodes(doc, [], new Set());
    const after = toFlowNodes(doc, [], new Set(['n1']));
    expect(after[0].data).toBe(before[0].data);
    expect(after[1].data).not.toBe(before[1].data);
    expect(after[1].data.stale).toBe(true);
    expect(after[1].data.domain).toBe(before[1].data.domain);
  });

  it('maps a 500 node board inside the regression budget', () => {
    const { doc, ctx } = wideBoard(500);
    const started = performance.now();
    const order = topoSort(doc);
    const issues = validateBoard(doc, { providers: [] });
    const stale = computeStaleSet(doc, ctx, new Set());
    const flow = toFlowNodes(doc, [], stale);
    const elapsed = performance.now() - started;

    expect(order.order).toHaveLength(500);
    expect(flow).toHaveLength(500);
    expect(stale.size).toBe(500);
    expect(Array.isArray(issues)).toBe(true);
    // 这是「别再退化成 O(n²)」的绊线，不是性能基准；真机手感在 Step 12 手工验收。
    expect(elapsed).toBeLessThan(1500);
  });
});

describe('toFlowNodes 的节点外壳身份缓存', () => {
  beforeEach(() => resetMappingCaches());

  it('keeps the same node object when nothing changed', () => {
    const { doc } = wideBoard(3);
    const first = toFlowNodes(doc);
    const second = toFlowNodes(doc);
    expect(second[0]).toBe(first[0]);
  });

  it('replaces the node object when its position moved', () => {
    const { doc } = wideBoard(3);
    const before = toFlowNodes(doc);
    const moved = { ...doc, nodes: { ...doc.nodes } };
    const target = Object.values(moved.nodes)[0];
    moved.nodes[target.id] = { ...target, position: { x: 999, y: 888 } };
    const after = toFlowNodes(moved);
    expect(after[0]).not.toBe(before[0]);
    expect(after[0].position).toEqual({ x: 999, y: 888 });
  });

  it('replaces the node object when its selection state flipped', () => {
    const { doc } = wideBoard(3);
    const before = toFlowNodes(doc, []);
    const after = toFlowNodes(doc, [Object.values(doc.nodes)[0].id]);
    expect(after[0]).not.toBe(before[0]);
    expect(after[0].selected).toBe(true);
  });
});

describe('实测尺寸透传给 userNode（minimap 依赖它算包围盒）', () => {
  beforeEach(() => resetMappingCaches());

  it('carries the measured size onto the node so the minimap can place it', () => {
    const { doc } = wideBoard(3);
    const id = Object.values(doc.nodes)[0].id;
    // 真实时序：React Flow 先量尺寸，再重建 userNode。
    toFlowNodes(doc);
    recordMeasured(id, 264, 189);
    const flow = toFlowNodes(doc);
    const target = flow.find((item) => item.id === id)!;
    expect(target.measured).toEqual({ width: 264, height: 189 });
  });

  it('refreshes the node object when the measured size changes', () => {
    const { doc } = wideBoard(3);
    const id = Object.values(doc.nodes)[0].id;
    toFlowNodes(doc);
    recordMeasured(id, 264, 189);
    const before = toFlowNodes(doc);
    recordMeasured(id, 264, 260);
    const after = toFlowNodes(doc);
    const target = after.find((item) => item.id === id)!;
    expect(target.measured).toEqual({ width: 264, height: 260 });
    expect(target).not.toBe(before.find((item) => item.id === id));
  });

  it('leaves nodes without a measured size untouched', () => {
    const { doc } = wideBoard(3);
    toFlowNodes(doc);
    const flow = toFlowNodes(doc);
    expect(flow.every((item) => item.measured === undefined)).toBe(true);
  });

  it('drops cached sizes when switching to another board', () => {
    const { doc } = wideBoard(3);
    const id = Object.values(doc.nodes)[0].id;
    toFlowNodes(doc);
    recordMeasured(id, 264, 189);
    expect(toFlowNodes(doc).find((item) => item.id === id)!.measured).toBeDefined();
    const other = { ...doc, id: 'board_other' };
    expect(toFlowNodes(other).find((item) => item.id === id)!.measured).toBeUndefined();
  });
});
