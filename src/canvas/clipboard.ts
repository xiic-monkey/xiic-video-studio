import { newId } from '../domain/ids';
import { absolutePosition } from '../domain/graph/commands';
import { placeNear, DEFAULT_NODE_SIZE } from '../domain/graph/placement';
import type { BoardDoc, BoardNode } from '../domain/types';

/**
 * 画布节点剪贴板。
 *
 * 只在应用内保存，不写系统剪贴板：节点定义里带资产 id 与提示词，
 * 写到系统剪贴板会让它们出现在别的应用里。
 *
 * 剪贴板按画布隔离：换画布后粘贴不会把上一个工程的节点带过来。
 */
interface Clipboard {
  boardId: string;
  nodes: BoardNode[];
}

let current: Clipboard | undefined;

/** 复制节点。`ids` 为空时什么都不做。 */
export function copyNodes(doc: BoardDoc, ids: string[]): number {
  const nodes = ids
    .map((id) => doc.nodes[id])
    .filter((node): node is BoardNode => Boolean(node))
    // 粘贴出来的是顶层节点，复制时就把它在组内的局部坐标换算成绝对坐标，
    // 否则粘贴后节点会跳到原点附近。
    .map((node) => ({ ...node, position: absolutePosition(doc, node.id), parentId: undefined }));
  if (!nodes.length) {
    current = undefined;
    return 0;
  }
  current = { boardId: doc.id, nodes };
  return nodes.length;
}

/**
 * 粘贴节点。
 *
 * 粘贴出的节点会拿到新 id，并落在原节点右侧的空位上。
 * 原来固定右移 40，而卡片宽 264 —— 副本有八成压在原节点上，看着像没粘贴。
 * 连线不在剪贴板范围内，粘贴后由用户重新连。
 */
export function pasteNodes(doc: BoardDoc): BoardNode[] | undefined {
  if (!current || current.boardId !== doc.id || !current.nodes.length) return undefined;
  const pasted: BoardNode[] = [];
  let working = doc;
  for (const node of current.nodes) {
    const width = node.size?.width ?? DEFAULT_NODE_SIZE.width;
    const copy: BoardNode = {
      ...node,
      id: newId('node'),
      position: placeNear(working, { x: node.position.x + width + 28, y: node.position.y }, undefined, node.size),
    };
    pasted.push(copy);
    // 后一个要避开前一个：逐个加进临时画布再算落点。
    working = { ...working, nodes: { ...working.nodes, [copy.id]: copy } };
  }
  return pasted;
}

/** 清空剪贴板（测试与切画布时用）。 */
export function resetClipboard(): void {
  current = undefined;
}
