// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';

afterEach(cleanup);

/**
 * ErrorBoundary 是 class 组件，没有 DOM 环境时直接验证它的状态机：
 * 捕获错误后自动重试恢复，且重试次数有上限，永久错误不会无限循环。
 */
function makeBoundary() {
  const boundary = new ErrorBoundary({ children: '正常内容' });
  // class 组件的 setState 在未挂载时是空实现，这里替换成同步写入以便断言状态。
  boundary.setState = ((patch: unknown) => {
    const next = typeof patch === 'function'
      ? (patch as (s: unknown) => unknown)(boundary.state)
      : patch;
    boundary.state = { ...boundary.state, ...(next as object) };
    return undefined;
  }) as typeof boundary.setState;
  return boundary;
}

describe('ErrorBoundary', () => {
  it('未出错时直接渲染子树', () => {
    const boundary = new ErrorBoundary({ children: '正常内容' });
    expect(boundary.render()).toBe('正常内容');
  });

  it('捕获错误后展示崩溃页而不是抛给上层', () => {
    const boundary = makeBoundary();
    const error = new Error('渲染炸了');
    const next = ErrorBoundary.getDerivedStateFromError(error);
    expect(next.error).toBe(error);
    // 计数必须保留，否则永久错误会无限重试。
    expect(next.attempts).toBeUndefined();
  });

  /**
   * 崩溃页本身必须真的画出来。
   *
   * 只断言状态机的话，崩溃页渲染坏了（比如自己抛错、文案写错）完全看不出来 ——
   * 而崩溃页正是白屏时用户唯一能看到的东西。
   */
  it('真的渲染出崩溃页，带上错误信息', () => {
    const error = new Error('渲染炸了');
    const boundary = makeBoundary();
    boundary.state = { ...boundary.state, error, info: 'at Foo (src/foo.tsx:1)' };

    render(boundary.render() as React.ReactElement);

    // role=alert：无障碍读屏也能播报。
    const alert = screen.getByRole('alert');
    expect(alert).toBeTruthy();
    // 标题要说清是渲染崩溃，不是白屏 —— 用户照着截图反馈才有用。
    expect(screen.getByText('界面崩溃（不是白屏，是渲染报错）')).toBeTruthy();
    // 错误原文必须显示出来，否则用户没法把信息发给开发。
    expect(screen.getByText('渲染炸了')).toBeTruthy();
    // 错误栈也要显示：只有 message 定位不到具体是哪一行炸的。
    const stacks = Array.from(alert.querySelectorAll('pre')).map((item) => item.textContent ?? '');
    expect(stacks.some((text) => text.includes('渲染炸了') && text.includes('at '))).toBe(true);
    // 组件栈也在。
    expect(screen.getByText('at Foo (src/foo.tsx:1)')).toBeTruthy();
    // 兜底出口按钮。
    expect(screen.getByRole('button', { name: '重新加载' })).toBeTruthy();
  });

  it('没有错误时渲染子树而不是崩溃页', () => {
    const boundary = new ErrorBoundary({ children: '正常内容' });
    render(boundary.render() as React.ReactElement);
    expect(screen.getByText('正常内容')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('自动重试会清空错误状态恢复渲染', async () => {
    vi.useFakeTimers();
    const boundary = makeBoundary();
    const error = new Error('渲染炸了');
    boundary.state = { ...boundary.state, ...ErrorBoundary.getDerivedStateFromError(error) };
    expect(boundary.state.error).toBe(error);

    boundary.componentDidCatch(error, {});
    expect(boundary.state.attempts).toBe(1);

    await vi.runAllTimersAsync();
    expect(boundary.state.error).toBeUndefined();
    expect(boundary.render()).toBe('正常内容');
    vi.useRealTimers();
  });

  it('重试达到上限后不再自动恢复，停在崩溃页', async () => {
    vi.useFakeTimers();
    const boundary = makeBoundary();
    const error = new Error('渲染炸了');
    boundary.state = { ...boundary.state, ...ErrorBoundary.getDerivedStateFromError(error) };

    // 连续捕获三次：前两次会自愈，第三次达到上限。
    boundary.componentDidCatch(error, {});
    await vi.runAllTimersAsync();
    boundary.state = { ...boundary.state, ...ErrorBoundary.getDerivedStateFromError(error) };
    boundary.componentDidCatch(error, {});
    await vi.runAllTimersAsync();
    boundary.state = { ...boundary.state, ...ErrorBoundary.getDerivedStateFromError(error) };
    boundary.componentDidCatch(error, {});
    await vi.runAllTimersAsync();

    expect(boundary.state.attempts).toBe(3);
    // 达到上限后错误状态保留，界面停在崩溃页而不是无限重试。
    expect(boundary.state.error).toBe(error);
    vi.useRealTimers();
  });
});
