import type { Edge, Node } from '@xyflow/react';
import type { BoardDoc, BoardNode, EdgeRole } from '../domain/types';
import { getNodeDefinition, visibleInputPorts, type VideoMode } from '../domain/nodes/definitions';
import { decideConnection } from '../domain/graph/connection';
import { validateConnection } from '../domain/graph/validate';
import { danglingEdgeIds } from '../domain/graph/dangling';
import type { NodeDefinition, PortDef } from '../domain/nodes/types';

export interface StudioNodeData extends Record<string, unknown> {
  domain: BoardNode;
  stale: boolean;
}

const ROLE_LABEL: Record<EdgeRole, string> = {
  script: '剧本', beat: '节拍', prompt: '提示词', character_ref: '角色',
  location_ref: '场景', prop_ref: '道具', style_ref: '风格',
  first_frame: '首帧', last_frame: '尾帧', middle_frame: '中间帧',
  reference_image: '参考图', reference_video: '参考视频', reference_audio: '参考音频',
  prev_shot: '前镜', source_image: '源图', storyboard: '分镜', video_clip: '视频', audio: '音频', timeline: '时间线',
  negative: '负向',
};

/**
 * 连线角色配色。
 *
 * 白底上要用中深色调，否则细线会糊在背景里看不清角色区分。
 * 这里只给 CSS 变量名，实际色值在 `src/ui/tokens.css` 里，改主题只改一处。
 */
const ROLE_COLOR: Record<EdgeRole, string> = {
  script: 'var(--edge-script)', beat: 'var(--edge-beat)', prompt: 'var(--edge-prompt)',
  character_ref: 'var(--edge-character-ref)',
  location_ref: 'var(--edge-location-ref)', prop_ref: 'var(--edge-prop-ref)', style_ref: 'var(--edge-style-ref)',
  first_frame: 'var(--edge-frame)', last_frame: 'var(--edge-frame)', middle_frame: 'var(--edge-frame)',
  reference_image: 'var(--edge-reference-image)', reference_video: 'var(--edge-reference-video)', reference_audio: 'var(--edge-reference-audio)',
  prev_shot: 'var(--edge-prev-shot)', source_image: 'var(--edge-source-image)', storyboard: 'var(--edge-storyboard)', video_clip: 'var(--edge-video-clip)', audio: 'var(--edge-audio)',
  timeline: 'var(--edge-timeline)',
  negative: 'var(--edge-negative)',
};

/**
 * 节点 `data` 的身份缓存。
 *
 * `data` 里只有两样东西：领域节点本身与 stale 标记。领域节点是不可变的
 * （applyGraphCommand 改一个节点时新建对象，没改的保持原引用），
 * 所以拿节点对象当 WeakMap 键是安全的：没动过的节点复用同一个 `data`，
 * 动过的节点自然换键。
 *
 * 这是 `memo` 生效的前提——`data` 每次都新建的话，节点卡片每次都会被
 * 判成「props 变了」，改一个节点就会重渲染整板。
 */
const dataCache = new WeakMap<BoardNode, { stale: boolean; data: StudioNodeData }>();

function nodeData(node: BoardNode, stale: boolean): StudioNodeData {
  const cached = dataCache.get(node);
  if (cached && cached.stale === stale) return cached.data;
  const data: StudioNodeData = { domain: node, stale };
  dataCache.set(node, { stale, data });
  return data;
}

/**
 * 节点外壳缓存。
 *
 * React Flow 用节点对象的**身份**判断是否要重建内部节点：
 * 同一对象复用时它保留已实测的 `measured`，换新对象则把尺寸清空、
 * 退回「未测量」状态。`measured` 没了，minimap 算不出节点包围盒，
 * 于是小地图空白。
 *
 * 所以这里按节点 id 缓存外壳对象：字段没变就原地复用（身份不变），
 * 变了才换新对象。位置变化是常见的（拖拽），换新对象是正确行为——
 * React Flow 会重新测量。
 */
const shellCache = new Map<string, Node<StudioNodeData>>();

/** 外壳缓存归属的画布，换画布就整体作废。 */
let shellBoardId: string | undefined;

function shellOf(node: BoardNode, data: StudioNodeData, selected: boolean): Node<StudioNodeData> {
  const cached = shellCache.get(node.id);
  const style = node.size ? { width: node.size.width, height: node.size.height } : undefined;
  const measured = measuredCache.get(node.id);
  if (
    cached &&
    cached.type === node.type &&
    cached.data === data &&
    cached.parentId === node.parentId &&
    cached.zIndex === node.z &&
    cached.selected === selected &&
    cached.style?.width === style?.width &&
    cached.style?.height === style?.height &&
    cached.measured?.width === measured?.width &&
    cached.measured?.height === measured?.height &&
    cached.position.x === node.position.x &&
    cached.position.y === node.position.y
  ) {
    return cached;
  }
  const next: Node<StudioNodeData> = {
    id: node.id,
    type: node.type,
    position: { ...node.position },
    data,
    parentId: node.parentId,
    zIndex: node.z,
    style,
    measured: measured ? { ...measured } : undefined,
    draggable: true,
    selectable: true,
    selected,
  };
  shellCache.set(node.id, next);
  return next;
}

/**
 * 节点实测尺寸缓存。
 *
 * React Flow 用 ResizeObserver 量出节点尺寸后，只写进**内部**节点
 * （`nodeLookup`），而 MiniMap 读的却是 userNode——也就是我们传进去的
 * 那个对象。userNode 上没有 `measured`，`getNodeDimensions` 就返回 0，
 * minimap 于是判定「节点没有尺寸」而一个都不渲染，小地图全白。
 *
 * 所以这里开一个缓存：CanvasView 订阅内部 store 的实测尺寸写进来，
 * `toFlowNodes` 再把它作为 `measured` 透传给 userNode，minimap 就能算
 * 出节点包围盒。
 */
const measuredCache = new Map<string, { width: number; height: number }>();

/** measured 缓存归属的画布，换画布就整体作废。 */
let measuredBoardId: string | undefined;

/** measured 变化时的订阅者，用于让画布重建 userNode。 */
const measuredListeners = new Set<() => void>();

export function recordMeasured(id: string, width: number, height: number): void {
  const prev = measuredCache.get(id);
  if (prev && prev.width === width && prev.height === height) return;
  measuredCache.set(id, { width, height });
  for (const listener of measuredListeners) listener();
}

/**
 * 当前画布上所有已实测的节点尺寸。
 *
 * 落位与一键整理都要靠它判断「新节点会不会压在已有卡片上」。
 * 尺寸没量到的节点（还没渲染过）不在表里，调用方自己兜底。
 */
export function measuredSizes(): Record<string, { width: number; height: number }> {
  return Object.fromEntries(measuredCache);
}

/** 订阅 measured 变化，返回退订函数。 */
export function subscribeMeasured(listener: () => void): () => void {
  measuredListeners.add(listener);
  return () => measuredListeners.delete(listener);
}

/**
 * 每个节点已接上的输入端口，按 board 对象缓存。
 *
 * 节点卡片各自扫一遍全部连线是 O(节点数 × 连线数)；board 一变所有卡片
 * 都要重算。这里一次遍历按 target 建索引，之后每张卡片只查一次。
 */
let connectedPortsCache = new WeakMap<BoardDoc, Map<string, string>>();

export function connectedPortsOf(doc: BoardDoc): Map<string, string> {
  const cached = connectedPortsCache.get(doc);
  if (cached) return cached;
  const byTarget = new Map<string, string[]>();
  for (const edge of Object.values(doc.edges)) {
    const ports = byTarget.get(edge.target);
    if (ports) ports.push(edge.targetPort);
    else byTarget.set(edge.target, [edge.targetPort]);
  }
  const result = new Map<string, string>();
  for (const [target, ports] of byTarget) result.set(target, ports.sort().join(','));
  connectedPortsCache.set(doc, result);
  return result;
}

/** 清空全部缓存。仅供测试在用例之间隔离状态。 */
export function resetMappingCaches(): void {
  measuredCache.clear();
  shellCache.clear();
  connectedPortsCache = new WeakMap();
  measuredBoardId = undefined;
  shellBoardId = undefined;
}

export function toFlowNodes(doc: BoardDoc, selectedIds: string[] = [], stale?: Set<string>): Node<StudioNodeData>[] {
  const selected = new Set(selectedIds);
  const nodes = Object.values(doc.nodes);
  // 换画布就作废上一张的缓存，否则尺寸会错配到同 id 的节点上。
  if (measuredBoardId !== doc.id) {
    measuredBoardId = doc.id;
    measuredCache.clear();
  }
  if (shellBoardId !== doc.id) {
    shellBoardId = doc.id;
    shellCache.clear();
  }
  // 清掉已删除节点的缓存，避免长期使用后无限增长。
  const live = new Set(nodes.map((node) => node.id));
  for (const id of shellCache.keys()) {
    if (!live.has(id)) shellCache.delete(id);
  }
  for (const id of measuredCache.keys()) {
    if (!live.has(id)) measuredCache.delete(id);
  }
  return nodes
    .slice()
    .sort((a, b) => a.z - b.z)
    .map((node) => shellOf(node, nodeData(node, stale?.has(node.id) ?? false), selected.has(node.id)));
}

/**
 * 边必须自己画选中态。
 *
 * stroke / strokeWidth 走的是内联样式，会盖掉 React Flow 默认的
 * `.react-flow__edge.selected` 规则，点了连线也不会变色；
 * 所以按 selectedIds 直接把粗细和光晕算进 className 与 style。
 */
export function toFlowEdges(doc: BoardDoc, selectedIds?: ReadonlySet<string>): Edge[] {
  return Object.values(doc.edges)
    .filter((edge) => doc.nodes[edge.source] && doc.nodes[edge.target])
    .map((edge) => {
      const selected = selectedIds?.has(edge.id) ?? false;
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourcePort,
        targetHandle: edge.targetPort,
        label: ROLE_LABEL[edge.role],
        // selected 必须一起下发：React Flow 的边是受控的，缺了这个字段，
        // 内部选中态会被下一次 props 同步清掉，多选/取消选中都会错位。
        selected,
        className: selected ? 'is-selected' : undefined,
        labelStyle: { fill: selected ? 'var(--text)' : 'var(--text-muted)', fontSize: 9 },
        labelBgStyle: { fill: 'var(--panel)', fillOpacity: 0.92 },
        style: { stroke: ROLE_COLOR[edge.role], strokeWidth: selected ? 2.8 : 1.4 },
        data: { role: edge.role },
      };
    });
}

export function danglingEdgeCount(doc: BoardDoc): number {
  return danglingEdgeIds(doc).length;
}

/** 素材能接的输入端口，按优先级排（越小越优先）。 */
const PORT_PRIORITY: Record<string, number> = {
  references: 0, style: 1, start: 2, end: 3,
  referenceVideo: 0, referenceAudio: 0,
};

/**
 * 把素材拖到某个节点上时，自动接到它的哪个输入端口。
 *
 * 只在「当前模式接受的端口」里找：视频节点的参考端口随模式变化，
 * 连到模式不接受的端口上，这条边画布自己就判为非法——用户看到的是
 * 一个永远跑不了的节点，却不知道是哪一步错了。
 */
export function pickDropPort(
  def: NodeDefinition<any> | undefined,
  target: BoardNode,
  kind: string,
): PortDef | undefined {
  if (!def) return undefined;
  return visibleInputPorts(def, target)
    .filter((item) => item.dataType === kind || (kind === 'image' && item.dataType === 'frame'))
    .sort((left, right) => (PORT_PRIORITY[left.key] ?? 99) - (PORT_PRIORITY[right.key] ?? 99))[0];
}

export interface DropPlan {
  /** 要连的端口。undefined 表示这个节点不接受这类素材。 */
  port?: PortDef;
  /** 连之前要摘掉的旧边（单入端口换源）。 */
  replaceEdgeId?: string;
  /** 连线会被画布判为非法时的原因。 */
  blocked?: string;
  /** 要先切到这个视频模式，端口才收这类素材。 */
  switchMode?: VideoMode;
}

/** 素材种类 → 当前模式下被藏起来的那个端口。 */
const HIDDEN_PORT_FOR_KIND: Record<string, string> = {
  image: 'references',
  video: 'referenceVideo',
  audio: 'referenceAudio',
};

/**
 * 拖素材落到节点上的完整决策。
 *
 * 和手动拖线走同一套校验（类型、单入端口、模式冲突），差别只有一处：
 * 校验时把「将被替换掉的那条旧边」排除在外——单入端口本来就允许换源，
 * 不排除的话每次拖素材都会撞上「只能连接一个来源」。
 *
 * 当前模式不收这类素材时，先看能不能靠切模式接上（视频节点的首尾帧 ↔ 全能参考）：
 * 能就一并把模式切了，不能才回一句「这个节点不接受这类素材」。
 */
export function planDropConnection(
  doc: BoardDoc,
  sourceId: string,
  sourcePortKey: string,
  target: BoardNode,
  kind: string,
): DropPlan {
  const def = getNodeDefinition(target.type);
  const port = pickDropPort(def, target, kind);
  if (!port) {
    const hiddenKey = HIDDEN_PORT_FOR_KIND[kind];
    const hidden = def?.inputs.find((item) => item.key === hiddenKey);
    if (!hidden) return {};
    const decision = decideConnection(doc, sourceId, sourcePortKey, target.id, hiddenKey);
    // 拒绝也要把真实原因带出去：吞成「这个节点不接受这类素材」的话，
    // 用户会去改模式，而真正的原因（比如参考视频已被占用）跟模式无关。
    if (decision.action === 'reject') return { port: hidden, blocked: decision.message };
    if (decision.action !== 'switchMode') return {};
    return { port: hidden, switchMode: decision.mode };
  }
  const existing = Object.values(doc.edges)
    .find((edge) => edge.target === target.id && edge.targetPort === port.key);
  const probe = existing
    ? {
      ...doc,
      edges: Object.fromEntries(Object.entries(doc.edges).filter(([id]) => id !== existing.id)),
    }
    : doc;
  const blocked = validateConnection(probe, sourceId, sourcePortKey, target.id, port.key)
    .find((issue) => issue.severity === 'error');
  if (blocked) return { port, blocked: blocked.message };
  return { port, replaceEdgeId: existing && !port.multi ? existing.id : undefined };
}

export function edgeColor(role: string): string {
  return ROLE_COLOR[role as EdgeRole] ?? 'var(--edge-timeline)';
}

/**
 * 节点类型色。
 *
 * 返回 CSS 变量名而不是字面色值：颜色只在 `src/ui/tokens.css` 里定义，
 * 换主题时改一处即可，画布、小地图、节点卡片自动同步。
 */
export function nodeColor(type: string): string {
  switch (type) {
    case 'script': return 'var(--node-script)';
    case 'chapter_script': return 'var(--node-script)';
    case 'text': return 'var(--node-text)';
    case 'audio': return 'var(--node-audio)';
    case 'image_source': return 'var(--node-source)';
    case 'video_source': return 'var(--node-source)';
    case 'audio_source': return 'var(--node-source)';
    case 'text_source': return 'var(--node-text)';
    case 'image': return 'var(--node-image)';
    case 'video': return 'var(--node-video)';
    case 'character': return 'var(--node-character)';
    case 'character_profile': return 'var(--node-character)';
    case 'location_profile': return 'var(--node-coverage)';
    case 'location_variant': return 'var(--node-coverage)';
    case 'shot_breakdown': return 'var(--node-storyboard)';
    case 'shot_prompt': return 'var(--node-storyboard)';
    case 'expression': return 'var(--node-expression)';
    case 'variant': return 'var(--node-variant)';
    case 'turnaround': return 'var(--node-turnaround)';
    case 'coverage': return 'var(--node-coverage)';
    case 'scene': return 'var(--node-coverage)';
    case 'scene_cast': return 'var(--node-coverage)';
    case 'continuity': return 'var(--node-continuity)';
    case 'inpaint': return 'var(--node-inpaint)';
    case 'note': return 'var(--node-note)';
    case 'group': return 'var(--node-group)';
    default: return 'var(--node-note)';
  }
}
