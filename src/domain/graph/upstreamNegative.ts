import { resolveInlineText } from './output';
import type { BoardDoc, BoardNode } from '../types';

/**
 * 上游负向约束（同步可取的那部分）。
 *
 * 负向端口的内容有两种来源：
 * - 内联：出片节点的负向就写在它自己的 `data.negative` 字段里，
 *   连过来时不必读文件，`resolveInlineText` 同步就能拿到；
 * - 运行产物：上游跑出来的文本资产，要读文件才有，是异步的。
 *
 * 预览是同步的，只能算内联那部分。少了的那部分（运行产物里的负向）
 * 在预览里显示不出来 —— 但它确实会发出去，所以预览的负向是**下限**，
 * 不是全部。这一点在 PromptSection 上标了出来，别让用户以为那就是全部。
 */
export function inlineUpstreamNegative(doc: BoardDoc | undefined, nodeId: string): string[] {
  if (!doc) return [];
  const result: string[] = [];
  for (const edge of Object.values(doc.edges)) {
    if (edge.target !== nodeId) continue;
    if (edge.targetPort !== 'negative') continue;
    const source: BoardNode | undefined = doc.nodes[edge.source];
    const text = resolveInlineText(source, edge.sourcePort)?.trim();
    if (text) result.push(text);
  }
  return result;
}
