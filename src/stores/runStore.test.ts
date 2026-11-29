import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock('@tauri-apps/api/core', () => ({
  invoke,
  convertFileSrc: (path: string) => `file://${path}`,
}));

import { runningRun, succeededRun } from '../domain/run/runFixtures';
import { useRunStore } from './runStore';

function enableTauri() {
  (globalThis as unknown as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
}

beforeEach(() => {
  invoke.mockReset();
  enableTauri();
  useRunStore.setState({
    runs: {}, latestByNode: {}, assets: {}, boardId: 'board_test', loading: false, error: undefined,
  });
});

describe('run store refresh', () => {
  it('把排队中的运行更新为服务端终态，且不清空本地其它运行', async () => {
    const local = runningRun('i');
    const other = succeededRun('j', 'asset_j');
    useRunStore.setState({
      runs: { [local.id]: local, [other.id]: other },
      latestByNode: { i: local.id, j: other.id },
    });
    invoke.mockResolvedValue([{
      ...local,
      status: 'failed',
      error: { code: 'TIMEOUT_PROVIDER', message: '请求超时', retryable: true },
    }]);

    await useRunStore.getState().refresh();

    expect(useRunStore.getState().runs[local.id].status).toBe('failed');
    expect(useRunStore.getState().runs[other.id]).toEqual(other);
  });

  it('服务端返回的旧状态不会把本地终态改回运行中', async () => {
    const done = succeededRun('i', 'asset_i');
    useRunStore.setState({ runs: { [done.id]: done }, latestByNode: { i: done.id } });
    invoke.mockResolvedValue([{ ...done, status: 'running' }]);

    await useRunStore.getState().refresh();

    expect(useRunStore.getState().runs[done.id].status).toBe('succeeded');
  });

  it('切换画布后忽略旧画布的刷新结果', async () => {
    const run = runningRun('i');
    useRunStore.setState({ runs: { [run.id]: run } });
    invoke.mockImplementation(async () => {
      useRunStore.setState({ boardId: 'board_other' });
      return [{ ...run, status: 'failed' }];
    });

    await useRunStore.getState().refresh();

    expect(useRunStore.getState().runs[run.id].status).toBe('running');
  });
});
