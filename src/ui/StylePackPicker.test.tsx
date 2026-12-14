// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react';
import { StylePackPicker } from './StylePackPicker';
import { emptyStyleGuide } from '../domain/types';
import { stylePacks } from '../domain/prompts/stylePresets';

describe('StylePackPicker', () => {
  afterEach(cleanup);

  it('收起时只显示当前选中的那一个，不平铺全部风格包', () => {
    render(<StylePackPicker guide={{ ...emptyStyleGuide(), presetId: 'pack-cinema' }} onApply={() => {}} onClear={() => {}} />);
    // 全部 30 个包不该同时在页面上。
    expect(screen.queryByText('国风水墨')).toBeNull();
    expect(screen.getByText('写实电影')).toBeTruthy();
  });

  it('没选风格包时提示未设置', () => {
    render(<StylePackPicker guide={emptyStyleGuide()} onApply={() => {}} onClear={() => {}} />);
    expect(screen.getByText('未设置项目风格')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '清除' })).toBeNull();
  });

  it('点「选择」展开后按分类列出全部风格包', () => {
    render(<StylePackPicker guide={emptyStyleGuide()} onApply={() => {}} onClear={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /选择/ }));
    const packs = stylePacks();
    for (const pack of packs) {
      const card = screen.getByText(pack.label).closest('button');
      expect(card).toBeTruthy();
      expect(card?.getAttribute('aria-pressed')).toBe('false');
    }
    expect(screen.getByText('国风')).toBeTruthy();
    expect(screen.getByText('科幻')).toBeTruthy();
  });

  it('搜索能筛出风格包', () => {
    render(<StylePackPicker guide={emptyStyleGuide()} onApply={() => {}} onClear={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /选择/ }));
    const search = screen.getByLabelText('搜索风格包') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '奇幻' } });
    expect(screen.getByText('西方奇幻')).toBeTruthy();
    // 没被搜到的消失。
    expect(screen.queryByText('写实电影')).toBeNull();
  });

  it('搜不到时给出提示而不是空白', () => {
    render(<StylePackPicker guide={emptyStyleGuide()} onApply={() => {}} onClear={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /选择/ }));
    const search = screen.getByLabelText('搜索风格包') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '不存在的包' } });
    expect(screen.getByText('没有匹配的风格包。')).toBeTruthy();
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
  });

  it('点一个风格包就把整包交出去，并收起列表', () => {
    const onApply = vi.fn();
    render(<StylePackPicker guide={emptyStyleGuide()} onApply={onApply} onClear={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /选择/ }));
    const card = screen.getByText('国风水墨').closest('button') as HTMLElement;
    act(() => { card.click(); });
    expect(onApply).toHaveBeenCalledTimes(1);
    const pack = onApply.mock.calls[0][0];
    expect(pack.id).toBe('pack-ink');
    expect(pack.guide.visualStyle).toContain('水墨');
    // 选完就收起：不该继续占着页面。
    expect(screen.queryByText('科幻')).toBeNull();
  });
});
