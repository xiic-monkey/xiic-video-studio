import { describe, expect, it, vi } from 'vitest';
import { createNode } from './definitions';
import {
  buildScriptPayload, chapterScriptBody, parseChapterScript,
  writeChapterScriptToLibrary, type ChapterScriptWriteDeps,
} from './chapterScript';

function node(data: Record<string, unknown>) {
  return createNode('chapter_script', { x: 0, y: 0 }, data);
}

function deps(existing: Array<{ id: string; revision: number; payload: Record<string, unknown> }> = []) {
  const applyChange = vi.fn(async () => undefined);
  const listScripts = vi.fn(async () => existing);
  return { deps: { listScripts, applyChange } satisfies ChapterScriptWriteDeps, applyChange, listScripts };
}

describe('章节改编正文', () => {
  it('从模型给的 JSON 里取出正文', () => {
    expect(parseChapterScript('{"script": "第1场 暗房\\n苏晚推开门。"}')).toBe('第1场 暗房\n苏晚推开门。');
  });

  it('模型不按 JSON 输出时按纯文本兜底，用户可以在检查器里改', () => {
    expect(parseChapterScript('第1场 暗房\n苏晚推开门。')).toBe('第1场 暗房\n苏晚推开门。');
  });

  it('节点字段里的正文就是它的产出，不用跑', () => {
    expect(chapterScriptBody(node({ body: '第1场 暗房' }))).toBe('第1场 暗房');
    expect(chapterScriptBody(node({}))).toBe('');
  });
});

describe('写进剧本库', () => {
  it('第一次写建一个新剧本实体', async () => {
    const { deps: wired, applyChange } = deps();
    const result = await writeChapterScriptToLibrary(wired, 'p1', node({ title: '第 3 集 暗房', body: '第1场 暗房\n苏晚推开门。' }));
    expect(result.created).toBe(true);
    expect(result.changed).toBe(true);
    expect(result.scriptId).toMatch(/^script_/);
    expect(applyChange).toHaveBeenCalledTimes(1);
    const [, , expected, operations] = applyChange.mock.calls[0] as unknown as [string, string, Record<string, number>, unknown[]];
    expect(expected[result.scriptId]).toBe(0);
    const operation = operations[0] as { id: string; kind: string; payload: Record<string, unknown> };
    expect(operation.kind).toBe('script');
    expect(operation.payload.title).toBe('第 3 集 暗房');
    expect(operation.payload.body).toBe('第1场 暗房\n苏晚推开门。');
    expect(operation.payload.revision).toBe(1);
  });

  it('同一个节点再写就更新那一个剧本，不重复建', async () => {
    const existing = [{ id: 'script_existing', revision: 3, payload: { title: '旧标题', body: '旧正文', revision: 2 } }];
    const { deps: wired, applyChange } = deps(existing);
    const result = await writeChapterScriptToLibrary(wired, 'p1', node({
      title: '新标题', body: '新正文', scriptId: 'script_existing',
    }));
    expect(result.created).toBe(false);
    expect(result.changed).toBe(true);
    expect(result.scriptId).toBe('script_existing');
    const [, , expected, operations] = applyChange.mock.calls[0] as unknown as [string, string, Record<string, number>, unknown[]];
    // 带上实际修订号，后端才能判断有没有被别人改过。
    expect(expected.script_existing).toBe(3);
    const operation = operations[0] as { id: string; op: string; payload: Record<string, unknown> };
    expect(operation.id).toBe('script_existing');
    expect(operation.op).toBe('upsertEntity');
    expect(operation.payload.body).toBe('新正文');
    expect(operation.payload.revision).toBe(3);
  });

  it('正文没变就什么都不做', async () => {
    const existing = [{ id: 'script_existing', revision: 1, payload: { title: '标题', body: '一样的正文' } }];
    const { deps: wired, applyChange } = deps(existing);
    const result = await writeChapterScriptToLibrary(wired, 'p1', node({ body: '一样的正文', scriptId: 'script_existing' }));
    expect(result.changed).toBe(false);
    expect(applyChange).not.toHaveBeenCalled();
  });

  it('没有正文时拒绝写入', async () => {
    const { deps: wired, applyChange } = deps();
    await expect(writeChapterScriptToLibrary(wired, 'p1', node({}))).rejects.toThrow();
    expect(applyChange).not.toHaveBeenCalled();
  });

  it('没有标题时给一个占位标题', () => {
    expect(buildScriptPayload(node({ body: '正文' })).title).toBe('未命名剧本');
  });
});
