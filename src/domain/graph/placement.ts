import type { BoardDoc, BoardNode } from '../types';
import { absolutePosition } from './commands';

/** 节点卡片尺寸。 */
export interface PlacementSize {
  width: number;
  height: number;
}

/** 画布坐标里的矩形。 */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 未实测时的兜底尺寸。
 *
 * 卡片宽度取 264：节点卡片的 CSS 就是这个宽（`src/styles/studio.css` 的
 * `.flow-node`），写死比猜一个整数准。高度随内容变化，只能估 200。
 */
export const DEFAULT_NODE_SIZE: PlacementSize = { width: 264, height: 200 };

/** 卡片之间留的空隙。 */
const GAP = 28;

export interface PlaceOptions {
  doc: BoardDoc;
  /** 实测尺寸表：nodeId -> 宽高。没实测到的退回 node.size，再退回默认值。 */
  sizes?: Record<string, PlacementSize>;
  /** 新节点自己的尺寸。 */
  size?: PlacementSize;
  /** 期望落点：画布坐标里的**中心点**。附近有位置就放那儿。 */
  preferred?: { x: number; y: number };
}

function sizeOf(node: BoardNode, sizes?: Record<string, PlacementSize>): PlacementSize {
  return sizes?.[node.id] ?? node.size ?? DEFAULT_NODE_SIZE;
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

function childrenOf(doc: BoardDoc, nodeId: string): BoardNode[] {
  return Object.values(doc.nodes).filter((item) => item.parentId === nodeId);
}

/**
 * 节点的绝对矩形（含它的后代）。
 *
 * 组内成员的 position 是相对父节点的，绝对坐标要一路往上加。
 * 组的 size 是编组时算的包围盒，但成员之后还能被拖动、拖出框外，
 * 所以这里把后代的矩形也并进来：只看组自己的框会漏判重叠。
 */
export function rectOf(doc: BoardDoc, nodeId: string, sizes?: Record<string, PlacementSize>): Rect {
  const node = doc.nodes[nodeId];
  if (!node) return { x: 0, y: 0, width: 0, height: 0 };
  const position = absolutePosition(doc, nodeId);
  const size = sizeOf(node, sizes);
  let rect: Rect = { x: position.x, y: position.y, width: size.width, height: size.height };
  for (const child of childrenOf(doc, nodeId)) {
    rect = union(rect, rectOf(doc, child.id, sizes));
  }
  return rect;
}

/**
 * 顶层单元的矩形表。
 *
 * 只有顶层节点会单独摆动，组内成员跟着父组走，所以落位时只需避开顶层单元。
 */
export function unitRects(doc: BoardDoc, sizes?: Record<string, PlacementSize>): Map<string, Rect> {
  const result = new Map<string, Rect>();
  for (const node of Object.values(doc.nodes)) {
    if (node.parentId) continue;
    result.set(node.id, rectOf(doc, node.id, sizes));
  }
  return result;
}

function hits(candidate: Rect, obstacles: Rect[]): boolean {
  return obstacles.some((item) => (
    candidate.x < item.x + item.width
    && item.x < candidate.x + candidate.width
    && candidate.y < item.y + item.height
    && item.y < candidate.y + candidate.height
  ));
}

/**
 * 从期望点起往外找第一个不与现有卡片重叠的位置。
 *
 * 环形搜索：右、下、右下、左、上各试一圈，每圈步进一格。
 * 先试右下是因为「往下再往右」比「往左」更符合往流水线末尾延伸的习惯，
 * 而往左会撞上已经画好的上游。
 */
function findFree(start: { x: number; y: number }, size: PlacementSize, obstacles: Rect[]): { x: number; y: number } {
  const box = (x: number, y: number): Rect => ({ x, y, width: size.width, height: size.height });
  if (!hits(box(start.x, start.y), obstacles)) return { x: start.x, y: start.y };
  const stepX = size.width + GAP;
  const stepY = size.height + GAP;
  for (let ring = 1; ring <= 24; ring += 1) {
    const candidates = [
      { x: start.x + ring * stepX, y: start.y },
      { x: start.x, y: start.y + ring * stepY },
      { x: start.x + ring * stepX, y: start.y + ring * stepY },
      { x: start.x - ring * stepX, y: start.y },
      { x: start.x, y: start.y - ring * stepY },
    ];
    for (const candidate of candidates) {
      if (!hits(box(candidate.x, candidate.y), obstacles)) return candidate;
    }
  }
  // 画布塞满了：留在期望点，总比把已有卡片顶掉好。
  return { x: start.x, y: start.y };
}

/**
 * 新节点的落点。
 *
 * 目标很简单：**新节点不能压在已有卡片上**。
 * 之前工具栏加节点固定落在视口中心偏左一点、资产库添加固定落在 {120,120}，
 * 连点几次就是几张完全重叠的卡片，什么都看不见。
 *
 * 规则：
 * - 给了期望点（通常是视口中心）→ 就近找空位；
 * - 没给期望点 → 追加到整板内容的最右侧；
 * - 落点一律返回**左上角**，因为 BoardNode.position 就是左上角。
 */
export function placeNewNode(options: PlaceOptions): { x: number; y: number } {
  const { doc } = options;
  const size = options.size ?? DEFAULT_NODE_SIZE;
  const obstacles = [...unitRects(doc, options.sizes).values()];
  const start = options.preferred
    ? {
      x: options.preferred.x - size.width / 2,
      y: options.preferred.y - size.height / 2,
    }
    : appendRight(doc, obstacles, size);
  return findFree(start, size, obstacles);
}

/**
 * 追加到整板内容的最右侧。
 *
 * 没有期望点时（比如从资产库面板添加），画布上的东西用户不一定看得见，
 * 放到内容右边缘最容易被他自己找到。
 */
function appendRight(doc: BoardDoc, obstacles: Rect[], size: PlacementSize): { x: number; y: number } {
  if (!obstacles.length) return { x: 80, y: 80 };
  let right = -Infinity;
  let top = Infinity;
  for (const item of obstacles) {
    right = Math.max(right, item.x + item.width);
    top = Math.min(top, item.y);
  }
  return { x: right + GAP, y: top };
}

/**
 * 从某个左上角锚点起，找第一个不与现有卡片重叠的位置。
 *
 * 复制与粘贴用它：副本应该出现在原件旁边，而不是压在原件上。
 */
export function placeNear(
  doc: BoardDoc,
  anchor: { x: number; y: number },
  sizes?: Record<string, PlacementSize>,
  size?: PlacementSize,
): { x: number; y: number } {
  const obstacles = [...unitRects(doc, sizes).values()];
  return findFree(anchor, size ?? DEFAULT_NODE_SIZE, obstacles);
}

/**
 * 复制节点的落点：原节点右侧。
 *
 * 原来复制是固定 +40/+40，而卡片宽 264 —— 副本有一大半压在原节点上，
 * 看起来像没复制成功。
 */
export function placeCopy(doc: BoardDoc, sourceId: string, sizes?: Record<string, PlacementSize>): { x: number; y: number } {
  const source = doc.nodes[sourceId];
  if (!source) return { x: 80, y: 80 };
  const rect = rectOf(doc, sourceId, sizes);
  const size = sizeOf(source, sizes);
  return placeNear(doc, { x: rect.x + rect.width + GAP, y: rect.y }, sizes, size);
}
