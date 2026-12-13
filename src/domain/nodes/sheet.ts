import type { BoardDoc, BoardNode } from '../types';

/** 可以拆帧的节点类型（输出是「一张多格图」）。 */
export const SPLITTABLE_NODES = new Set([
  'character', 'expression', 'turnaround', 'coverage', 'continuity',
]);

/**
 * 设定图版式。
 *
 * 横版 = 面部特写 + 正/侧/背并排；竖版 = 2×2 四视图。
 */
export type SheetLayout = 'landscape' | 'portrait';

/** 设定图背景。 */
export type SheetBackground = 'white' | 'gray';

/** 一张设定图最终采用的版式与背景。 */
export interface SheetSpec {
  layout: SheetLayout;
  background: SheetBackground;
}

/** 版式归一：认不出的值按横版处理。 */
export function layoutOf(value: unknown): SheetLayout {
  return value === 'portrait' ? 'portrait' : 'landscape';
}

/** 背景归一：认不出的值按纯白处理。 */
export function backgroundOf(value: unknown): SheetBackground {
  return value === 'gray' ? 'gray' : 'white';
}

/**
 * 接在该节点参考图端口上的角色三视图。
 *
 * 换装节点要跟着母版走：画幅、版式、背景全部照抄，
 * 否则模型会把一张横版三视图重排成竖版拼贴，人物挤成一团。
 */
export function upstreamCharacterSheet(doc: BoardDoc, node: BoardNode): BoardNode | undefined {
  for (const edge of Object.values(doc.edges)) {
    if (edge.target !== node.id || edge.targetPort !== 'references') continue;
    const source = doc.nodes[edge.source];
    if (source?.type === 'character') return source;
  }
  return undefined;
}

/**
 * 这个节点最终采用的设定图版式与背景。
 *
 * 三视图用自己的 layout/background；
 * 换装默认跟随母版三视图（业内通行做法：换装稿与设定稿同版式，只换服装），
 * 用户显式选定了版式才用自己选的。
 *
 * 没有画布上下文时（单元测试等）退回到节点自己的设置。
 */
export function resolveSheetSpec(doc: BoardDoc | undefined, node: BoardNode): SheetSpec {
  const upstream = doc ? upstreamCharacterSheet(doc, node) : undefined;
  if (node.type === 'variant') {
    const picked = String(node.data.layout ?? 'follow');
    if (picked === 'landscape' || picked === 'portrait') {
      return { layout: picked, background: backgroundOf(upstream?.data.background) };
    }
    return {
      layout: layoutOf(upstream?.data.layout),
      background: backgroundOf(upstream?.data.background),
    };
  }
  return {
    layout: layoutOf(node.data.layout),
    background: backgroundOf(node.data.background),
  };
}

/** 拆帧用到的版式参数，与 Rust 侧 SheetLayout::parse 对齐。 */
export function splitLayoutFor(node: BoardNode): string | undefined {
  switch (node.type) {
    case 'character':
      return String(node.data.layout ?? 'landscape');
    case 'expression':
    case 'coverage':
      return String(node.data.grid ?? '3x3');
    // 关键帧固定 2×2：跑完自动裁成 4 张独立图。
    case 'continuity':
      return '2x2';
    case 'turnaround':
      return `strip:${Math.max(2, Math.min(24, Number(node.data.steps ?? 8)))}`;
    default:
      return undefined;
  }
}

export interface SheetView {
  view: string;
  label: string;
  assetId: string;
}

/** 节点上已拆出的视角。 */
export function viewsOf(node: BoardNode): SheetView[] {
  const raw = node.data.views;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is SheetView =>
    Boolean(item) && typeof (item as SheetView).assetId === 'string');
}

/** 节点级参考图。 */
export function referenceIdsOf(node: BoardNode): string[] {
  const raw = node.data.referenceAssetIds;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string' && item.length > 0);
}
