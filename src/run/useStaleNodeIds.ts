import { useMemo } from 'react';
import { cacheNodeData, latestSucceededRun } from '../domain/graph/cacheKey';
import { computeStaleSet } from '../domain/graph/stale';
import { buildCacheContext } from '../domain/run/runtime';
import type { BoardDoc, ProviderProfile, RunRecord, StyleGuide } from '../domain/types';
import { useBoardStore } from '../stores/boardStore';
import { useProviderStore } from '../stores/providerStore';
import { useRunStore } from '../stores/runStore';
import { useStudioStore } from '../stores/studioStore';

/**
 * 只取影响缓存键与过期判定的画布结构，忽略 position 等纯布局字段。
 *
 * 拖动节点时 board 每次都是新对象，但结构签名不变，
 * 于是过期集合不用跟着每一帧重算。
 */
function boardStructureKey(board: BoardDoc | null): string {
  if (!board) return '';
  const nodes = Object.keys(board.nodes).sort().map((id) => {
    const node = board.nodes[id];
    return [id, node.type, node.typeVersion, cacheNodeData(node), node.ui?.pinned ? 1 : 0];
  });
  const edges = Object.keys(board.edges).sort().map((id) => {
    const edge = board.edges[id];
    return [id, edge.source, edge.sourcePort, edge.target, edge.targetPort];
  });
  return JSON.stringify([nodes, edges]);
}

interface CacheInputs {
  structure: string;
  runs: Record<string, RunRecord>;
  profiles: ProviderProfile[];
  hasKeys: Record<string, boolean>;
  styleGuide?: StyleGuide;
  loaded: boolean;
}

/** 画布和 Inspector 都要用过期集合：结构不变时共享同一份结果，只算一次。 */
let cached: { inputs: CacheInputs; value: Set<string> } | undefined;

export function useStaleNodeIds(): Set<string> {
  const board = useBoardStore((state) => state.board);
  const runs = useRunStore((state) => state.runs);
  const styleGuide = useStudioStore((state) =>
    state.projects.find((item) => item.id === state.currentProjectId)?.styleGuide);
  const profiles = useProviderStore((state) => state.profiles);
  const hasKeys = useProviderStore((state) => state.hasKeys);
  const loaded = useProviderStore((state) => state.loaded);

  const structure = useMemo(() => boardStructureKey(board), [board]);

  return useMemo(() => {
    const inputs: CacheInputs = { structure, runs, profiles, hasKeys, styleGuide, loaded };
    const hit = cached;
    if (
      hit
      && hit.inputs.structure === inputs.structure
      && hit.inputs.runs === inputs.runs
      && hit.inputs.profiles === inputs.profiles
      && hit.inputs.hasKeys === inputs.hasKeys
      && hit.inputs.styleGuide === inputs.styleGuide
      && hit.inputs.loaded === inputs.loaded
    ) {
      return hit.value;
    }

    let value: Set<string>;
    if (!board || !loaded) {
      value = new Set<string>();
    } else {
      const runList = Object.values(runs);
      const ctx = buildCacheContext({ doc: board, runs: runList, profiles, hasKeys, styleGuide });
      const pinned = new Set(Object.values(board.nodes).filter((node) => node.ui?.pinned).map((node) => node.id));
      const stale = computeStaleSet(board, ctx, pinned);
      // 只标记「跑过但结果已过期」；从未运行的节点用「未运行」状态表达，不叠加过期角标。
      value = new Set([...stale].filter((nodeId) => latestSucceededRun(runList, nodeId)));
    }
    cached = { inputs, value };
    return value;
  }, [board, structure, runs, profiles, hasKeys, loaded, styleGuide]);
}
