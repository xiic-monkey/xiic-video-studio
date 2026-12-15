import { getNodeDefinition } from '../domain/nodes/definitions';
import type { BoardNode } from '../domain/types';

/**
 * 这个节点的提示词写在哪个字段里；没有合适的字段就没有模板入口。
 *
 * 大多数节点用 `prompt`，纯文本素材节点用 `text`；按节点定义的字段表判断，
 * 新节点类型只要带 prompt 字段就自动有模板功能。
 * 音频节点的 `text` 是「台词」不是提示词：模板插进去会被朗读/覆盖，
 * 所以不能像纯文本节点那样回退到 text。
 */
export function promptFieldKey(node: BoardNode): 'prompt' | 'text' | undefined {
  const fields = getNodeDefinition(node.type)?.fields ?? [];
  if (fields.some((field) => field.key === 'prompt')) return 'prompt';
  if (node.type === 'text_source') return 'text';
  return undefined;
}

/**
 * 把一段模板插进已有正文。
 *
 * 追加而不是覆盖：用户已经写的内容不能被点一下就抹掉。
 * 中间空一行分隔：模板通常是独立成段的一段描述，粘在一起读起来是糊的。
 */
export function appendTemplate(current: string, body: string): string {
  const base = current.trimEnd();
  const addition = body.trim();
  if (!addition) return current;
  if (!base) return addition;
  return `${base}\n\n${addition}`;
}

/**
 * 从正文取一个默认模板名。
 *
 * 取第一行前 12 个字：用户十有八九想用这个当名字，省得再想。
 */
export function defaultTemplateName(body: string): string {
  const firstLine = body.trim().split('\n')[0].trim();
  return [...firstLine].slice(0, 12).join('');
}
