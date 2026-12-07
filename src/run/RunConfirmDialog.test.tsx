// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock('@tauri-apps/api/core', () => ({
  invoke,
  convertFileSrc: (path: string) => `file://${path}`,
}));

import { RunConfirmDialog } from './RunConfirmDialog';
import { useRunController } from './controller';
import type { PendingRun } from './controller';

afterEach(cleanup);

function pending(patch: Partial<PendingRun> = {}): PendingRun {
  return {
    boardId: 'b1',
    nodeId: 'i',
    request: {
      schemaVersion: 1,
      projectId: 'p1',
      boardId: 'b1',
      nodeId: 'i',
      capability: 'image.generate',
      providerId: 'openai-compatible',
      model: 'gpt-image-2.6-flare',
      protocol: 'openai-images',
      promptSnapshot: { text: '海报', segments: [], hash: 'h', locked: false },
      params: { count: 1, size: '1024x1024' },
      inputs: [],
      inputAssetIds: [],
      cacheKey: 'k',
    },
    preview: {
      previewId: 'preview_1',
      fingerprint: 'f',
      projectId: 'p1',
      boardId: 'b1',
      cached: false,
      routes: [],
      estimates: {},
      warnings: [],
      expiresAt: '2030-01-01T00:00:00.000Z',
    },
    label: { nodeTitle: '图片', capability: 'image.generate', providerName: '中转', modelName: 'GPT Image' },
    warnings: [],
    inputCount: 0,
    ...patch,
  };
}

beforeEach(() => {
  invoke.mockReset();
  useRunController.setState({ busy: {}, pending: undefined });
});

describe('RunConfirmDialog', () => {
  it('普通运行说「运行」，按钮是「确认运行」', () => {
    useRunController.setState({ pending: pending() });
    render(<RunConfirmDialog />);
    expect(screen.getByText(/^运行「图片」$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '确认运行' })).toBeTruthy();
  });

  it('重新生成在标题和按钮上都说清是重新生成', () => {
    useRunController.setState({ pending: pending({ regenerate: true }) });
    render(<RunConfirmDialog />);
    expect(screen.getByText(/^重新生成「图片」$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '确认重新生成' })).toBeTruthy();
  });

  /**
   * 费用不重复强调：确认框下面已经有「预计费用」一栏，
   * 再写一句「会产生费用」只是把同一件事说两遍。
   */
  it('不再重复说明「会产生费用」', () => {
    useRunController.setState({ pending: pending() });
    render(<RunConfirmDialog />);
    // 弹窗挂在 body 上（Portal），所以查文档而不是 render 的容器。
    expect(document.body.textContent).not.toContain('会产生费用');
    expect(document.body.textContent).not.toContain('真实调用模型');
  });

  it('重新生成时保留「跳过缓存」这一条独有信息', () => {
    useRunController.setState({ pending: pending({ regenerate: true }) });
    render(<RunConfirmDialog />);
    expect(document.body.textContent).toContain('跳过缓存');
  });
});
