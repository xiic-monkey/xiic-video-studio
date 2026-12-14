import { getNodeDefinition } from '../domain/nodes/definitions';
import type { BoardNode } from '../domain/types';

/**
 * 这个节点的提示词写在哪个字段里。
 *
 * 大多数节点用 `prompt`，纯文本节点用 `text`；按节点定义的字段表判断，
 * 不按节点类型硬编码 —— 新节点类型只要带 prompt 字段就自动有模板功能。
 */
export function promptFieldKey(node: BoardNode): 'prompt' | 'text' {
  const fields = getNodeDefinition(node.type)?.fields ?? [];
  return fields.some((field) => field.key === 'prompt') ? 'prompt' : 'text';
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
