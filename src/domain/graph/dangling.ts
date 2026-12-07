import type { BoardDoc } from '../types';

/**
 * 断开的连线 id：至少有一端的节点已经被删除。
 *
 * 删节点时按设计保留连线（removeNode 不动 edges），这样用户能重新连回去；
 * 代价是画布里会攒下「孤儿边」：它们找不到端点，画出来是断的，
 * 也点不中（toFlowEdges 直接过滤掉），只能显式列出来清掉。
 */
export function danglingEdgeIds(doc: BoardDoc): string[] {
  return Object.values(doc.edges)
    .filter((edge) => !doc.nodes[edge.source] || !doc.nodes[edge.target])
    .map((edge) => edge.id);
}
