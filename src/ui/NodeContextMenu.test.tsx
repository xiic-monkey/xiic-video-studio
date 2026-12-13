// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const { addProjectAsset } = vi.hoisted(() => ({ addProjectAsset: vi.fn() }));

vi.mock('../services/tauri', () => ({
  addProjectAsset,
  assetThumbUrl: vi.fn(async () => ''),
  deleteProjectAsset: vi.fn(),
  destroyAsset: vi.fn(),
  importMedia: vi.fn(),
}));

import { NodeContextMenu } from './NodeContextMenu';
import { useAssetStore } from '../stores/assetStore';
import { useAssetLibraryStore } from '../stores/assetLibraryStore';
import { useRunStore } from '../stores/runStore';
import { useStudioStore } from '../stores/studioStore';
import { succeededRun } from '../domain/run/runFixtures';
import type { AssetRef } from '../domain/types';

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
  addProjectAsset.mockReset();
  addProjectAsset.mockImplementation(async (_projectId: string, assetId: string) => asset(assetId));
  useStudioStore.setState({ currentProjectId: 'p1' } as never);
  useAssetStore.setState({ assets: [], projectId: 'p1', loading: false });
  useAssetLibraryStore.setState({ open: false, focusAssetId: undefined });
  const run = succeededRun('n1', 'asset_out');
  useRunStore.setState({
    runs: { [run.id]: run },
    latestByNode: { n1: run.id },
    assets: {},
    boardId: 'board_test',
    loading: false,
  });
});

afterEach(cleanup);

describe('节点右键菜单', () => {
  it('节点没有产物时不给「保存到资产库」的入口', () => {
    useRunStore.setState({ runs: {}, latestByNode: {} });
    render(<NodeContextMenu x={10} y={10} nodeId="n1" onClose={() => undefined} />);
    expect(screen.getByText('这个节点还没有产物')).toBeTruthy();
  });

  it('产物不在资产库里时能收回来', async () => {
    render(<NodeContextMenu x={10} y={10} nodeId="n1" onClose={() => undefined} />);

    const button = screen.getByText('保存产物到资产库') as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(false));
    button.click();

    await waitFor(() => expect(addProjectAsset).toHaveBeenCalledWith('p1', 'asset_out'));
    await waitFor(() => expect(useAssetStore.getState().assets.map((item) => item.id)).toEqual(['asset_out']));
  });

  it('产物已经在资产库里时不再重复收录', () => {
    useAssetStore.setState({ assets: [asset('asset_out')], projectId: 'p1', loading: false });
    render(<NodeContextMenu x={10} y={10} nodeId="n1" onClose={() => undefined} />);
    expect(screen.getByText('产物已在资产库里')).toBeTruthy();
  });

  it('「在资产库中查看」会打开资产库并定位到那条素材', () => {
    render(<NodeContextMenu x={10} y={10} nodeId="n1" onClose={() => undefined} />);
    (screen.getByText('在资产库中查看') as HTMLButtonElement).click();
    expect(useAssetLibraryStore.getState().open).toBe(true);
    expect(useAssetLibraryStore.getState().focusAssetId).toBe('asset_out');
  });

  it('多产出的节点一次把全部产物收回资产库', async () => {
    const run = { ...succeededRun('n1', 'asset_out'), outputAssetIds: ['asset_out', 'asset_kf2'] };
    useRunStore.setState({ runs: { [run.id]: run }, latestByNode: { n1: run.id } });

    render(<NodeContextMenu x={10} y={10} nodeId="n1" onClose={() => undefined} />);
    const button = screen.getByText('把 2 个产物保存到资产库') as HTMLButtonElement;
    button.click();

    await waitFor(() => expect(addProjectAsset).toHaveBeenCalledTimes(2));
    expect(addProjectAsset).toHaveBeenCalledWith('p1', 'asset_kf2');
  });
});
