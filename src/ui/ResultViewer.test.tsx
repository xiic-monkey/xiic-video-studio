// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ResultViewer } from './ResultViewer';
import type { RunRecord } from '../domain/types';

afterEach(cleanup);

function runWith(count: number): RunRecord {
  return {
    id: 'run-1',
    projectId: 'p1',
    boardId: 'b1',
    nodeId: 'n1',
    action: 'generate',
    cacheKey: 'k',
    status: 'succeeded',
    promptSnapshot: { text: '', segments: [], hash: 'h', locked: false },
    params: {},
    inputAssetIds: [],
    outputAssetIds: Array.from({ length: count }, (_, index) => `asset-${index}`),
    startedAt: '2026-01-01T00:00:00.000Z',
  };
}

/** 舞台元素：缩放与拖动都挂在它身上。 */
function stage(): HTMLElement {
  return document.querySelector('.result-viewer-stage') as HTMLElement;
}

/** 缩放按帧提交，测试里要等一帧才能看到百分比。 */
async function flushFrame(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
}

/** 读出当前缩放百分比。 */
function zoomPercent(): number {
  return Number(screen.getByText(/^\d+%$/).textContent?.replace('%', ''));
}

/** 造一个带 scale 的 WebKit 手势事件。 */
function gestureEvent(type: string, scale: number): Event {
  const event = new Event(type);
  Object.defineProperty(event, 'scale', { value: scale });
  return event;
}

/**
 * 结果查看器的缩放。
 *
 * 图片预览要跟得上别的预览器的习惯：触控板双指捏合能放大，
 * 放大后能拖动平移，双击能还原。这里守住这三条。
 */
describe('ResultViewer 缩放', () => {
  it('默认是适应窗口', () => {
    render(<ResultViewer open run={runWith(1)} kind="image" onClose={() => undefined} />);
    expect(screen.getByText('100%')).toBeTruthy();
  });

  it('双击画面在适应窗口与 2 倍之间切换', async () => {
    render(<ResultViewer open run={runWith(1)} kind="image" onClose={() => undefined} />);
    fireEvent.doubleClick(stage());
    await flushFrame();
    expect(screen.getByText('200%')).toBeTruthy();
    fireEvent.doubleClick(stage());
    await flushFrame();
    expect(screen.getByText('100%')).toBeTruthy();
  });

  it('触控板捏合（ctrl + 滚轮）放大', async () => {
    render(<ResultViewer open run={runWith(1)} kind="image" onClose={() => undefined} />);
    fireEvent.wheel(stage(), { ctrlKey: true, deltaY: -100 });
    await flushFrame();
    expect(zoomPercent()).toBeGreaterThan(100);
  });

  it('缩到头不会小于适应窗口', async () => {
    render(<ResultViewer open run={runWith(1)} kind="image" onClose={() => undefined} />);
    fireEvent.wheel(stage(), { ctrlKey: true, deltaY: 600 });
    await flushFrame();
    expect(screen.getByText('100%')).toBeTruthy();
  });

  it('点百分比还原到适应窗口', async () => {
    render(<ResultViewer open run={runWith(1)} kind="image" onClose={() => undefined} />);
    fireEvent.wheel(stage(), { ctrlKey: true, deltaY: -100 });
    await flushFrame();
    expect(zoomPercent()).toBeGreaterThan(100);
    fireEvent.click(screen.getByText(/^\d+%$/));
    await flushFrame();
    expect(screen.getByText('100%')).toBeTruthy();
  });

  it('文本结果不给缩放控件', () => {
    render(<ResultViewer open run={runWith(1)} kind="text" onClose={() => undefined} />);
    expect(screen.queryByText(/^\d+%$/)).toBeNull();
  });

  /**
   * 捏合必须与手指 1:1。
   *
   * Chromium 把捏合合成为 deltaY = -100·ln(scale)，所以比例是 exp(-deltaY/100)：
   * 张开 1.5 倍（deltaY = -40.5）就该放大到 150%。早先用 1.2^(-deltaY/100)，
   * 同样的手势只放大 6%，捏半天也不见动静。
   */
  it('捏合比例与手指 1:1（Chromium 的换算式）', async () => {
    render(<ResultViewer open run={runWith(1)} kind="image" onClose={() => undefined} />);
    fireEvent.wheel(stage(), { ctrlKey: true, deltaY: -100 * Math.log(1.5) });
    await flushFrame();
    expect(zoomPercent()).toBeCloseTo(150, 0);
  });

  /**
   * WebKit 的手势事件给出真实倍数，捏合时它和滚轮事件会同时到达，
   * 只能算一次，否则放大两倍。
   */
  it('手势事件与滚轮事件同时到达时只放大一次', async () => {
    render(<ResultViewer open run={runWith(1)} kind="image" onClose={() => undefined} />);
    fireEvent(stage(), gestureEvent('gesturestart', 1));
    fireEvent(stage(), gestureEvent('gesturechange', 1.5));
    await flushFrame();
    expect(zoomPercent()).toBe(150);
    fireEvent.wheel(stage(), { ctrlKey: true, deltaY: -100 });
    await flushFrame();
    expect(zoomPercent()).toBe(150);
  });

  it('手势事件的 scale 直接作为缩放倍数', async () => {
    render(<ResultViewer open run={runWith(1)} kind="image" onClose={() => undefined} />);
    fireEvent(stage(), gestureEvent('gesturestart', 1));
    fireEvent(stage(), gestureEvent('gesturechange', 2));
    await flushFrame();
    expect(zoomPercent()).toBe(200);
  });
});
