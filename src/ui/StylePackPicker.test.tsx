// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StylePackPicker } from './StylePackPicker';
import { emptyStyleGuide } from '../domain/types';
import { stylePacks } from '../domain/prompts/stylePresets';

describe('StylePackPicker', () => {
  afterEach(cleanup);

  it('按分类列出全部风格包', () => {
    render(<StylePackPicker guide={emptyStyleGuide()} onApply={() => {}} onClear={() => {}} />);
    const packs = stylePacks();
    for (const pack of packs) {
      const card = screen.getByText(pack.label).closest('button');
      expect(card).toBeTruthy();
      expect(card?.getAttribute('aria-pressed')).toBe('false');
    }
    // 分类标题
    expect(screen.getByText('国风')).toBeTruthy();
    expect(screen.getByText('科幻')).toBeTruthy();
  });

  it('没选风格包时不显示清除按钮', () => {
    render(<StylePackPicker guide={emptyStyleGuide()} onApply={() => {}} onClear={() => {}} />);
    expect(screen.queryByRole('button', { name: '清除' })).toBeNull();
  });

  it('选中的包带勾，且能清除', () => {
    const onClear = vi.fn();
    render(
      <StylePackPicker
        guide={{ ...emptyStyleGuide(), presetId: 'pack-cinema' }}
        onApply={() => {}}
        onClear={onClear}
      />,
    );
    expect(screen.getByRole('button', { name: '清除' })).toBeTruthy();
    const active = screen.getByText('写实电影').closest('button');
    expect(active?.getAttribute('aria-pressed')).toBe('true');
  });

  it('点一个风格包就把整包交出去', () => {
    const onApply = vi.fn();
    render(<StylePackPicker guide={emptyStyleGuide()} onApply={onApply} onClear={() => {}} />);
    screen.getByText('国风水墨').closest('button')?.click();
    expect(onApply).toHaveBeenCalledTimes(1);
    const pack = onApply.mock.calls[0][0];
    expect(pack.id).toBe('pack-ink');
    expect(pack.guide.visualStyle).toContain('水墨');
  });
});
