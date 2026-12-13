import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock('@tauri-apps/api/core', () => ({
  invoke,
  convertFileSrc: (path: string) => `file://${path}`,
}));

import { useAssetStore } from './assetStore';
import type { AssetRef } from '../domain/types';

function enableTauri() {
  (globalThis as unknown as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
}

function asset(id: string, projectId = 'p1'): AssetRef {
  return {
    id,
    kind: 'image',
    path: `assets/ab/${id}.png`,
    mime: 'image/png',
    bytes: 10,
    createdAt: '2026-12-01T00:00:00.000Z',
    provenance: { projectId, nodeId: 'n1', nodeType: 'image' },
  };
}

beforeEach(() => {
  invoke.mockReset();
  enableTauri();
  useAssetStore.setState({ assets: [], projectId: 'p1', loading: false });
});

describe('资产库实时同步', () => {
  it('新产物一落盘就进资产库，不用等重新加载', () => {
    useAssetStore.getState().upsert(asset('a1'));
    expect(useAssetStore.getState().assets.map((item) => item.id)).toEqual(['a1']);
  });

  it('同一个素材重复上报不会重复入库', () => {
    useAssetStore.getState().upsert(asset('a1'));
    useAssetStore.getState().upsert(asset('a1'));
    expect(useAssetStore.getState().assets).toHaveLength(1);
  });

  it('别的项目的素材不进当前项目的库', () => {
    useAssetStore.getState().upsert(asset('a2', 'p2'));
    expect(useAssetStore.getState().assets).toHaveLength(0);
  });

  it('已收录的素材被重新收录时更新成最新的那份', () => {
    useAssetStore.getState().upsert(asset('a1'));
    const updated = { ...asset('a1'), bytes: 999 };
    useAssetStore.getState().upsert(updated);
    expect(useAssetStore.getState().assets[0].bytes).toBe(999);
  });
});

describe('资产库分页', () => {
  it('一直翻到没有下一页，老素材不会凭空消失', async () => {
    invoke.mockImplementation(async (_cmd: string, args: { cursor: string | null }) => (
      args.cursor === null
        ? { items: [asset('a1')], nextCursor: 'cursor-1' }
        : { items: [asset('a2')], nextCursor: undefined }
    ));

    const assets = await useAssetStore.getState().load('p1').then(() => useAssetStore.getState().assets);

    expect(invoke).toHaveBeenCalledTimes(2);
    expect(assets.map((item) => item.id)).toEqual(['a1', 'a2']);
  });
});
