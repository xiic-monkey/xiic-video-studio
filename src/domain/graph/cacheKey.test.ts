import { describe, expect, it } from 'vitest';
import type { CacheContext } from './cacheKey';
import { computeCacheKey, latestSucceededRun, selectedAssetOf } from './cacheKey';
import { edge, makeDoc, node } from './testFixtures';
import type { BoardDoc, RunRecord } from '../types';

function run(partial: Partial<RunRecord>): RunRecord {
  return {
    id: 'run_1', projectId: 'project_test', boardId: 'board_test', nodeId: 'a',
    action: 'generate', cacheKey: 'old', status: 'succeeded', promptSnapshot: { text: '', segments: [], hash: 'h', locked: false },
    params: {}, inputAssetIds: [], outputAssetIds: ['asset_upstream'], selectedAssetId: 'asset_upstream',
    startedAt: '2026-10-31T00:00:00.000Z', ...partial,
  };
}

const ctx: CacheContext = {
  runs: [run({ nodeId: 'a' })],
  runtime: { b: { providerId: 'openai-compatible', model: 'gpt-image-2.6-flare', params: { size: '1024x1536' } } },
  promptHashes: { b: 'prompt-hash' },
};

describe('computeCacheKey', () => {
  it('is stable regardless of position and ui changes', () => {
    const doc = makeDoc([node('a', 'text'), node('b', 'image')], [edge('e1', 'a', 'b')]);
    const moved = { ...doc, nodes: { ...doc.nodes, b: { ...doc.nodes.b, position: { x: 999, y: 999 }, ui: { pinned: false } } } };
    expect(computeCacheKey(doc, 'b', ctx)).toBe(computeCacheKey(moved, 'b', ctx));
  });

  it('changes when the upstream selected asset changes', () => {
    const doc = makeDoc([node('a', 'text'), node('b', 'image')], [edge('e1', 'a', 'b')]);
    const before = computeCacheKey(doc, 'b', ctx);
    const changed: CacheContext = { ...ctx, runs: [run({ nodeId: 'a', selectedAssetId: 'asset_other', outputAssetIds: ['asset_upstream', 'asset_other'] })] };
    expect(computeCacheKey(doc, 'b', changed)).not.toBe(before);
  });

  it('changes when prompt hash changes', () => {
    const doc = makeDoc([node('a', 'text'), node('b', 'image')], [edge('e1', 'a', 'b')]);
    const before = computeCacheKey(doc, 'b', ctx);
    expect(computeCacheKey(doc, 'b', { ...ctx, promptHashes: { b: 'other-hash' } })).not.toBe(before);
  });

  it('selects the explicit candidate over the first output', () => {
    expect(selectedAssetOf(run({ selectedAssetId: 'asset_b', outputAssetIds: ['asset_a', 'asset_b'] }))).toBe('asset_b');
    expect(selectedAssetOf(run({ selectedAssetId: undefined, outputAssetIds: ['asset_a'] }))).toBe('asset_a');
  });

  it('survives a dangling edge whose source node was deleted', () => {
    const doc = makeDoc([node('b', 'image')], [edge('e1', 'a', 'b')]);
    // 悬空边按「缺输入」处理，不能让整块画布崩掉。
    expect(() => computeCacheKey(doc, 'b', ctx)).not.toThrow();
    expect(typeof computeCacheKey(doc, 'b', ctx)).toBe('string');
  });

  it('changes the downstream key when the script body changes', () => {
    const doc = makeDoc(
      [node('s', 'script', { body: '第一幕' }), node('i', 'image')],
      [edge('e1', 's', 'i', 'script', 'prompt', 'prompt')],
    );
    const before = computeCacheKey(doc, 'i', ctx);
    const edited: BoardDoc = {
      ...doc,
      nodes: { ...doc.nodes, s: { ...doc.nodes.s, data: { ...doc.nodes.s.data, body: '第一幕改' } } },
    };
    expect(computeCacheKey(edited, 'i', ctx)).not.toBe(before);
  });

  it('keeps the script node itself fresh after its body is written back', () => {
    const doc = makeDoc([node('s', 'script', { prompt: '写一场告别戏', body: '旧正文' })], []);
    const before = computeCacheKey(doc, 's', ctx);
    const written: BoardDoc = {
      ...doc,
      nodes: { ...doc.nodes, s: { ...doc.nodes.s, data: { ...doc.nodes.s.data, body: '新正文' } } },
    };
    // 正文是剧本节点的输出，不是它的输入：回填之后不该被判成「结果已过期」。
    expect(computeCacheKey(written, 's', ctx)).toBe(before);
  });

  /**
   * selectedAssetId / stale / pinned / draft 这些字段是「节点的产出与展示状态」，
   * 不是它的输入：它们变了不该让缓存键跟着变。
   *
   * 少了这个断言，把 EXCLUDED_NODE_KEYS 清空也能全绿 —— 那会让每次选中候选图
   * 都把节点判成「结果已过期」，用户会看到莫名其妙的过期角标。
   */
  it('ignores output and display fields when computing the key', () => {
    const doc = makeDoc([node('a', 'text')], []);
    const before = computeCacheKey(doc, 'a', ctx);
    const decorated: BoardDoc = {
      ...doc,
      nodes: {
        ...doc.nodes,
        a: {
          ...doc.nodes.a,
          data: {
            ...doc.nodes.a.data,
            selectedAssetId: 'asset_picked',
            previewUrl: 'blob:preview',
            stale: true,
            pinned: true,
            draft: { shots: [] },
          },
        },
      },
    };
    expect(computeCacheKey(decorated, 'a', ctx)).toBe(before);
  });

  /**
   * 换装稿的画幅跟着上游三视图走，所以上游改版式时换装节点必须失效重跑。
   *
   * 少了这条，上游从横版换成竖版后，换装节点会拿旧缓存交差：
   * 画幅已经对不上了，界面上却显示「结果新鲜」。
   */
  it('changes the outfit variant key when the upstream sheet layout changes', () => {
    const doc = makeDoc(
      [node('c', 'character', { layout: 'landscape' }), node('v', 'variant')],
      [edge('e1', 'c', 'v', 'image', 'references', 'reference_image')],
    );
    const variantCtx: CacheContext = {
      runs: [run({ nodeId: 'c', selectedAssetId: 'asset_sheet', outputAssetIds: ['asset_sheet'] })],
      runtime: { v: { providerId: 'p', model: 'm', params: { size: '1536x1024' } } },
      promptHashes: {},
    };
    const before = computeCacheKey(doc, 'v', variantCtx);
    const switched: BoardDoc = {
      ...doc,
      nodes: { ...doc.nodes, c: { ...doc.nodes.c, data: { ...doc.nodes.c.data, layout: 'portrait' } } },
    };
    const afterCtx: CacheContext = {
      ...variantCtx,
      runtime: { v: { providerId: 'p', model: 'm', params: { size: '1024x1536' } } },
    };
    expect(computeCacheKey(switched, 'v', afterCtx)).not.toBe(before);
  });
});

describe('latestSucceededRun', () => {
  /**
   * 只有 succeeded 的运行才算可用产出。
   *
   * 少了状态过滤，一次失败的运行会被当成成功结果：上游明明没出图，
   * 下游却以为有输入可以直接跑。
   */
  it('ignores runs that did not succeed', () => {
    const runs = [
      run({ id: 'r_failed', status: 'failed', cacheKey: 'k_failed' }),
      run({ id: 'r_queued', status: 'queued', cacheKey: 'k_queued' }),
      run({ id: 'r_running', status: 'running', cacheKey: 'k_running' }),
    ];
    expect(latestSucceededRun(runs, 'a')).toBeUndefined();
  });

  it('returns the successful run when one exists', () => {
    const runs = [
      run({ id: 'r_failed', status: 'failed', cacheKey: 'k_failed' }),
      run({ id: 'r_ok', status: 'succeeded', cacheKey: 'k_ok' }),
    ];
    expect(latestSucceededRun(runs, 'a')?.cacheKey).toBe('k_ok');
  });
});
