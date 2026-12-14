// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { PromptSection } from './PromptSection';
import type { BoardNode, PromptSnapshot } from '../domain/types';

describe('PromptSection', () => {
  afterEach(cleanup);

  const node: BoardNode = {
    id: 'n',
    type: 'image',
    typeVersion: 1,
    position: { x: 0, y: 0 },
    z: 0,
    data: {},
  };

  function snapshot(text: string, negative?: string): PromptSnapshot {
    return { text, negative, segments: [], hash: 'h', locked: false };
  }

  /** 预算行在一整句里，按文本节点查会散，取整行看。 */
  function budget(container: HTMLElement): string {
    return container.querySelector('.prompt-budget')?.textContent ?? '';
  }

  /** 段落默认是收起的，先展开再读内容。 */
  function expand(container: HTMLElement): void {
    const toggle = container.querySelector('.inspector-section-toggle');
    if (toggle) fireEvent.click(toggle);
  }

  it('字数预算把负向算进去，并给出还能再写多少字', () => {
    const { container } = render(
      <PromptSection
        node={node}
        preview={snapshot('x'.repeat(40), 'y'.repeat(10))}
        limit={100}
        onToggleLock={() => {}}
      />,
    );
    expand(container);
    // 口径必须与运行时一致：正向 40 + 负向 10 = 50。
    expect(budget(container)).toContain('50 字 / 上限 100');
    expect(budget(container)).toContain('含负向 10 字');
    expect(budget(container)).toContain('还能再写 50 字');
  });

  it('超限时说清超了多少', () => {
    const { container } = render(
      <PromptSection
        node={node}
        preview={snapshot('x'.repeat(120))}
        limit={100}
        onToggleLock={() => {}}
      />,
    );
    expand(container);
    expect(budget(container)).toContain('已超 20 字');
    expect(container.querySelector('.prompt-budget.over')).toBeTruthy();
  });

  it('没有上限时不提还剩多少', () => {
    const { container } = render(
      <PromptSection node={node} preview={snapshot('x'.repeat(40))} onToggleLock={() => {}} />,
    );
    expand(container);
    expect(budget(container)).toContain('40 字');
    expect(budget(container)).not.toContain('还能再写');
  });
});
