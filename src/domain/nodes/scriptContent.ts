import type { BoardNode } from '../types';

/**
 * 剧本节点的内容语义。
 *
 * 剧本节点是「内容节点」：它的输出就是节点里写着的正文与节拍，
 * 不需要先跑一次；跑一次的结果也会回填到这两个字段里。
 * 所以下游读到的永远是节点字段，而不是某次运行的产物。
 */

/** 剧本节点的两个输出端口。 */
export type ScriptPort = 'script' | 'beats';

/** 节点字段里的剧本内容。 */
export function scriptContent(node: BoardNode | undefined): { script: string; beats: string } {
  if (!node || node.type !== 'script') return { script: '', beats: '' };
  return {
    script: String(node.data.body ?? ''),
    beats: String(node.data.beats ?? ''),
  };
}

/**
 * 宽松解析 JSON。
 *
 * 模型偶尔会在 JSON 外面裹一层 ```json 代码块，先剥掉再解析。
 * 解析不出来（或不是对象）时返回 undefined，交给调用方决定兜底策略：
 * 剧本节点按纯文本兜底，角色拆解节点宁可不回填。
 */
export function parseJsonLoose(text: string): unknown | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  const fenced = trimmed.match(/^```[a-zA-Z]*\s*([\s\S]*?)\s*```$/);
  const candidate = fenced ? fenced[1] : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (!parsed || typeof parsed !== 'object') return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

/**
 * 宽松解析 JSON，但只接受对象。
 *
 * 数组不是对象（`typeof [] === 'object'` 会骗过类型判断）：
 * 模型偶尔把档案类结果返回成数组，
 * 那种产物不能当成「空的档案」——它会让回填把用户手写的内容抹掉。
 * 这里直接拒绝，调用方按「解析不出来」处理。
 */
export function parseJsonObjectLoose(text: string): Record<string, unknown> | undefined {
  const parsed = parseJsonLoose(text);
  if (!parsed || Array.isArray(parsed)) return undefined;
  return parsed as Record<string, unknown>;
}

/**
 * 解析运行产物。
 *
 * 模型按规范输出 JSON；解析不出 JSON 时按纯文本兜底：
 * 正文取全文，节拍留空（不猜，免得把正文当成节拍）。
 */
export function parseScriptPayload(text: string): { script: string; beats: string } | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  const parsed = parseJsonLoose(trimmed);
  if (!parsed) return { script: trimmed, beats: '' };
  const record = parsed as Record<string, unknown>;
  const script = typeof record.script === 'string' ? record.script : '';
  const beats = beatsToText(record.beats);
  if (!script && !beats) return { script: trimmed, beats: '' };
  return { script: script || trimmed, beats };
}

/** 节拍数组转成「每行一条」的文本。 */
export function beatsToText(value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
      .map((item, index) => `${index + 1}. ${item}`)
      .join('\n');
  }
  if (typeof value === 'string') return value.trim();
  return '';
}

/**
 * 从一段文本里取某个输出端口的内容。
 *
 * 只对剧本节点有意义：JSON 产物按端口取字段，纯文本产物按端口兜底。
 */
export function scriptTextForPort(text: string, portKey: string): string {
  const payload = parseScriptPayload(text);
  if (!payload) return '';
  return portKey === 'beats' ? payload.beats : payload.script;
}
