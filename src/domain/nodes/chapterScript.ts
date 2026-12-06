import type { BoardNode } from '../types';
import { parseScriptPayload } from './scriptContent';

/**
 * 章节改编节点的内容语义。
 *
 * 它和剧本节点一样是「内容节点」：改编后的正文写在节点里，
 * 不跑也能连给下游；跑一次（text.chat）则让模型按《章节改编规范》
 * 把一个章节压成一集短剧剧本，结果回填到正文里。
 *
 * 与剧本节点的区别只有三处：
 * - 输入是整章原文，不是「灵感」；
 * - 规范要求「每行一个动作或台词」，这样生产线的按行拆镜能直接用；
 * - 多一个「写入剧本库」动作，把正文存成生产线里的 script 实体。
 */

/** 提示词里要求模型输出的 JSON 形状。 */
export const CHAPTER_SCRIPT_JSON = '{"script": "剧本正文"}';

/** 节点字段里的改编结果。 */
export function chapterScriptBody(node: BoardNode | undefined): string {
  if (!node || node.type !== 'chapter_script') return '';
  return String(node.data.body ?? '').trim();
}

/**
 * 解析模型产物。
 *
 * 沿用剧本节点那套：JSON 里取正文；解析不出 JSON 就按纯文本兜底
 * （正文=全文）——用户可以在 Inspector 里改。
 */
export function parseChapterScript(text: string): string {
  return parseScriptPayload(text)?.script ?? '';
}

/** 写进剧本库时的剧本实体（与生产线里 script 实体的 payload 同形）。 */
export function buildScriptPayload(node: BoardNode | undefined): { title: string; body: string; displayName: string } {
  const title = String(node?.data.title ?? '').trim() || '未命名剧本';
  return { title, body: String(node?.data.body ?? ''), displayName: title };
}

/** 剧本实体在生产线里的样子（只取写回需要的字段）。 */
export interface ScriptEntityRef {
  id: string;
  revision: number;
  payload: Record<string, unknown>;
}

/** 写剧本库要用的外部能力，注入进来才方便测试。 */
export interface ChapterScriptWriteDeps {
  listScripts(projectId: string): Promise<ScriptEntityRef[]>;
  applyChange(projectId: string, changeId: string, expectedRevisions: Record<string, number>, operations: unknown[]): Promise<unknown>;
}

export interface ChapterScriptWriteResult {
  scriptId: string;
  /** 这次是新建剧本，还是覆盖之前写的那一个。 */
  created: boolean;
  /** 正文是不是真的变了。 */
  changed: boolean;
}

/**
 * 把改编结果写进生产线的剧本库。
 *
 * 第一次写建一个新剧本实体；节点记住 scriptId，之后再写就更新那一个，
 * 不重复建剧本（否则剧本库里会堆出一串同名剧本）。
 *
 * 覆盖已有剧本属于改写用户数据：调用方要先确认。
 */
export async function writeChapterScriptToLibrary(
  deps: ChapterScriptWriteDeps,
  projectId: string,
  node: BoardNode,
): Promise<ChapterScriptWriteResult> {
  const { title, body, displayName } = buildScriptPayload(node);
  if (!body.trim()) throw new Error('还没有剧本正文：先运行一次或手写，再写入剧本库。');
  const knownId = String(node.data.scriptId ?? '').trim();
  const existing = knownId
    ? (await deps.listScripts(projectId)).find((item) => item.id === knownId)
    : undefined;
  if (existing) {
    if (String(existing.payload.body ?? '').trim() === body.trim()) {
      return { scriptId: existing.id, created: false, changed: false };
    }
    await deps.applyChange(projectId, crypto.randomUUID(), { [existing.id]: existing.revision }, [{
      id: existing.id,
      kind: 'script',
      op: 'upsertEntity',
      payload: {
        ...existing.payload,
        title,
        body,
        displayName,
        revision: Number(existing.payload.revision ?? 1) + 1,
      },
    }]);
    return { scriptId: existing.id, created: false, changed: true };
  }
  const id = `script_${crypto.randomUUID()}`;
  await deps.applyChange(projectId, crypto.randomUUID(), { [id]: 0 }, [{
    id,
    kind: 'script',
    payload: { title, body, displayName, revision: 1 },
  }]);
  return { scriptId: id, created: true, changed: true };
}
