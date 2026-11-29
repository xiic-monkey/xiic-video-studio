import { describe, expect, it } from 'vitest';
import type { CacheContext } from './cacheKey';
import { computeCacheKey } from './cacheKey';
import { computeStaleSet } from './stale';
import { edge, makeDoc, node } from './testFixtures';
import type { RunRecord } from '../types';

function run(nodeId: string, cacheKey: string): RunRecord {
  return {
    id: `run_${nodeId}`, projectId: 'project_test', boardId: 'board_test', nodeId,
    action: 'generate', cacheKey, status: 'succeeded',
    promptSnapshot: { text: '', segments: [], hash: 'h', locked: false },
    params: {}, inputAssetIds: [], outputAssetIds: [`asset_${nodeId}`], selectedAssetId: `asset_${nodeId}`,
    startedAt: '2026-10-31T00:00:00.000Z',
  };
}

describe('computeStaleSet', () => {
  it('marks nodes without successful runs stale', () => {
    const doc = makeDoc([node('a', 'text'), node('b', 'image')], [edge('e1', 'a', 'b')]);
    const ctx: CacheContext = { runs: [], runtime: {}, promptHashes: {} };
    expect([...computeStaleSet(doc, ctx, new Set())].sort()).toEqual(['a', 'b']);
  });

  it('keeps a node fresh when its cache key matches the last run and upstream is fresh', () => {
    const doc = makeDoc([node('a', 'text'), node('b', 'image')], [edge('e1', 'a', 'b')]);
    const ctx: CacheContext = { runs: [], runtime: {}, promptHashes: {} };
    const aKey = computeCacheKey(doc, 'a', ctx);
    const freshCtx: CacheContext = { ...ctx, runs: [run('a', aKey)] };
    const bKey = computeCacheKey(doc, 'b', freshCtx);
    freshCtx.runs.push(run('b', bKey));
    expect([...computeStaleSet(doc, freshCtx, new Set())]).toEqual([]);
  });

  it('propagates staleness downstream', () => {
    const doc = makeDoc([node('a', 'text'), node('b', 'image'), node('c', 'video')], [edge('e1', 'a', 'b'), edge('e2', 'b', 'c')]);
    const ctx: CacheContext = { runs: [], runtime: {}, promptHashes: {} };
    const aKey = computeCacheKey(doc, 'a', ctx);
    const staleCtx: CacheContext = { ...ctx, runs: [run('a', aKey)] };
    expect([...computeStaleSet(doc, staleCtx, new Set())].sort()).toEqual(['b', 'c']);
  });

  it('stops propagation at a pinned node', () => {
    const doc = makeDoc([node('a', 'text'), node('b', 'image'), node('c', 'video')], [edge('e1', 'a', 'b'), edge('e2', 'b', 'c')]);
    const seeded: CacheContext = { runs: [run('b', 'placeholder'), run('c', 'placeholder')], runtime: {}, promptHashes: {} };
    const bKey = computeCacheKey(doc, 'b', seeded);
    const cKey = computeCacheKey(doc, 'c', seeded);
    const ctx: CacheContext = { ...seeded, runs: [run('b', bKey), run('c', cKey)] };
    expect([...computeStaleSet(doc, ctx, new Set())].sort()).toEqual(['a', 'b', 'c']);
    expect([...computeStaleSet(doc, ctx, new Set(['b']))].sort()).toEqual(['a']);
  });

  /**
   * 有环画布上，锁定节点同样要豁免。
   *
   * topoSort 在有环时返回空 order，computeStaleSet 的第二层循环（另一条豁免路径）
   * 因此完全跳过，锁定只剩第一层那一道防线。
   * 只测无环图的话，这道防线坏了也看不出来：环里的锁定节点会被误标成「结果已过期」。
   */
  it('still honours pinned nodes on a board with a cycle', () => {
    const doc = makeDoc(
      [node('a', 'text'), node('b', 'image')],
      [edge('e1', 'a', 'b'), edge('e2', 'b', 'a')],
    );
    const ctx: CacheContext = { runs: [], runtime: {}, promptHashes: {} };
    // b 被锁定：无论画布有没有环，它都不该被标成过期。
    expect([...computeStaleSet(doc, ctx, new Set(['b']))].sort()).toEqual(['a']);
  });
});
