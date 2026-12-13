import type { BoardDoc, BoardNode } from '../types';
import { absolutePosition } from './commands';
import { rectOf, type PlacementSize, type Rect } from './placement';

/** 列与列之间的横向空隙。 */
const COLUMN_GAP = 80;
/** 同列节点之间的纵向空隙。 */
const ROW_GAP = 32;

/** 一键整理后每个顶层节点的新位置。 */
export interface LayoutPlacement {
  nodeId: string;
  position: { x: number; y: number };
}

/**
 * 顶层单元的依赖图。
 *
 * 只有顶层节点会单独摆动，组内成员跟着父组走，所以整理的单位是顶层节点。
 * 连线可能连在组内成员上（角色组 → 图片节点），所以先把两端换算成
 * 各自的顶层祖先，再连边 —— 否则组内成员会被当成顶层节点参与排布，
 * 而它的位置是相对父节点的，一排就飞了。
 */
interface UnitGraph {
  units: string[];
  /** unit -> 它依赖的上游 unit */
  preds: Map<string, string[]>;
}

function buildUnitGraph(doc: BoardDoc): UnitGraph {
  const units = Object.values(doc.nodes).filter((node) => !node.parentId).map((node) => node.id);
  const rootOf = (nodeId: string): string => {
    let current: string | undefined = nodeId;
    const seen = new Set<string>();
    while (current) {
      if (seen.has(current)) break;
      seen.add(current);
      // 这里必须显式标注类型：current 的类型要靠 node 推出（current = node.parentId），
      // 而 node 又要靠 current 索引出来，不标注就是循环推断，TS 直接报隐式 any。
      const node: BoardNode | undefined = doc.nodes[current];
      if (!node) break;
      if (!node.parentId) return current;
      current = node.parentId;
    }
    return nodeId;
  };
  const preds = new Map<string, string[]>();
  for (const unit of units) preds.set(unit, []);
  for (const edge of Object.values(doc.edges)) {
    if (!doc.nodes[edge.source] || !doc.nodes[edge.target]) continue;
    const from = rootOf(edge.source);
    const to = rootOf(edge.target);
    // 组内自环（同一个组里的成员互连）不影响分层。
    if (from === to) continue;
    const list = preds.get(to);
    if (!list) continue;
    if (!list.includes(from)) list.push(from);
  }
  return { units, preds };
}

/**
 * 最长路径分层：依赖越深的节点列得越靠右。
 *
 * 用记忆化 DFS 而不是拓扑排序：画布上出现环是常事（用户随手连回去），
 * DFS 遇到正在访问的节点就断开这条边，环不会让排序崩掉，也不会死循环。
 */
function assignLayers(graph: UnitGraph): Map<string, number> {
  const layers = new Map<string, number>();
  const visiting = new Set<string>();
  const depthOf = (unit: string): number => {
    const cached = layers.get(unit);
    if (cached !== undefined) return cached;
    if (visiting.has(unit)) return 0;
    visiting.add(unit);
    let best = 0;
    for (const pred of graph.preds.get(unit) ?? []) {
      best = Math.max(best, depthOf(pred) + 1);
    }
    visiting.delete(unit);
    layers.set(unit, best);
    return best;
  };
  for (const unit of graph.units) depthOf(unit);
  return layers;
}

/**
 * 一键整理：按依赖分列，同列自上而下排。
 *
 * 产出的是**顶层节点**的新位置。组内成员的 position 是相对父节点的，
 * 父组一挪它们就跟着走 —— 直接给成员算绝对坐标会把它从组里拽出去。
 */
export function layoutBoard(doc: BoardDoc, sizes?: Record<string, PlacementSize>): LayoutPlacement[] {
  const graph = buildUnitGraph(doc);
  if (!graph.units.length) return [];
  const layers = assignLayers(graph);
  const rects = new Map<string, Rect>();
  for (const id of graph.units) rects.set(id, rectOf(doc, id, sizes));

  // 按层归组，层内沿用原来的上下顺序：用户手摆的先后关系比算法重排更好认。
  const columns = new Map<number, string[]>();
  for (const unit of graph.units) {
    const layer = layers.get(unit) ?? 0;
    const list = columns.get(layer) ?? [];
    list.push(unit);
    columns.set(layer, list);
  }
  for (const list of columns.values()) {
    list.sort((left, right) => {
      const a = absolutePosition(doc, left).y;
      const b = absolutePosition(doc, right).y;
      return a - b;
    });
  }

  // 横向：列宽取该列最宽的节点，累加出每列的 x。
  const columnIndex = [...columns.keys()].sort((left, right) => left - right);
  const columnX = new Map<number, number>();
  let x = 0;
  for (const layer of columnIndex) {
    columnX.set(layer, x);
    const width = Math.max(...(columns.get(layer) ?? []).map((unit) => rects.get(unit)?.width ?? 0));
    x += width + COLUMN_GAP;
  }

  // 纵向：每列从上往下堆叠，短列相对最高列居中，避免一列顶天立地。
  const columnHeight = new Map<number, number>();
  for (const layer of columnIndex) {
    const list = columns.get(layer) ?? [];
    const height = list.reduce((sum, unit) => sum + (rects.get(unit)?.height ?? 0) + ROW_GAP, -ROW_GAP);
    columnHeight.set(layer, Math.max(height, 0));
  }
  const tallest = Math.max(...columnHeight.values(), 0);

  const placements: LayoutPlacement[] = [];
  for (const layer of columnIndex) {
    const list = columns.get(layer) ?? [];
    const own = columnHeight.get(layer) ?? 0;
    let cursor = (tallest - own) / 2;
    for (const unit of list) {
      const rect = rects.get(unit);
      placements.push({
        nodeId: unit,
        position: { x: columnX.get(layer) ?? 0, y: cursor },
      });
      cursor += (rect?.height ?? 0) + ROW_GAP;
    }
  }

  // 整体平移，让整理后的内容左上角还在原来的位置：画布不该「跳」一下。
  const before = boundsOf(graph.units.map((unit) => rects.get(unit)).filter((rect): rect is Rect => Boolean(rect)));
  const after = boundsOf(placements.map((item) => ({
    x: item.position.x,
    y: item.position.y,
    width: rects.get(item.nodeId)?.width ?? 0,
    height: rects.get(item.nodeId)?.height ?? 0,
  })));
  const offsetX = before.x - after.x;
  const offsetY = before.y - after.y;
  return placements.map((item) => ({
    nodeId: item.nodeId,
    position: { x: item.position.x + offsetX, y: item.position.y + offsetY },
  }));
}

function boundsOf(rects: Rect[]): Rect {
  if (!rects.length) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...rects.map((rect) => rect.x));
  const y = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x, y, width: right - x, height: bottom - y };
}
