// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NodeStylePicker } from './NodeStylePicker';
import { PresetPickerDialog } from './PresetPickerDialog';
import { slotPresetsOf } from '../domain/prompts/stylePresets';

describe('NodeStylePicker', () => {
  afterEach(cleanup);

  it('侧栏只列六个槽位的摘要，默认都是「未设置」', () => {
    const { container } = render(<NodeStylePicker slots={{}} onChange={() => {}} onNegative={() => {}} />);
    const names = [...container.querySelectorAll('.node-style-slot-name')].map((item) => item.textContent);
    expect(names).toEqual(['题材', '场景', '画面风格', '光线氛围', '镜头语言', '质感材质']);
    // 只数槽位行里的「未设置」：入口上还有一个同名提示。
    const empties = [...container.querySelectorAll('.node-style-slot-row b.empty')].map((item) => item.textContent);
    expect(empties).toHaveLength(6);
  });

  it('侧栏不摊开预设目录，只留一个入口', () => {
    render(<NodeStylePicker slots={{}} onChange={() => {}} onNegative={() => {}} />);
    // 目录里的条目不该常驻在侧栏里。
    expect(screen.queryByRole('button', { name: '西方奇幻' })).toBeNull();
    expect(screen.getByRole('button', { name: /浏览预设/ })).toBeTruthy();
  });

  it('已选中的槽位显示当前预设', () => {
    const { container } = render(
      <NodeStylePicker
        slots={{ visual: 'visual-cyber', lighting: 'light-neon' }}
        onChange={() => {}}
        onNegative={() => {}}
      />,
    );
    const values = [...container.querySelectorAll('.node-style-slot-row b')].map((item) => item.textContent);
    expect(values).toContain('赛博朋克');
    expect(values).toContain('霓虹反射');
  });

  it('入口上给出已设槽位计数', () => {
    render(
      <NodeStylePicker slots={{ visual: 'visual-cyber', theme: 'theme-western-fantasy' }} onChange={() => {}} onNegative={() => {}} />,
    );
    expect(screen.getByText('已设 2/6')).toBeTruthy();
  });

  it('清除按钮把该槽位置空', () => {
    const onChange = vi.fn();
    render(
      <NodeStylePicker slots={{ visual: 'visual-cyber' }} onChange={onChange} onNegative={() => {}} />,
    );
    screen.getByRole('button', { name: '清除画面风格' }).click();
    expect(onChange).toHaveBeenCalledWith('visual', undefined);
  });

  it('有项目风格时提示这一段已经由项目风格提供', () => {
    render(
      <NodeStylePicker
        slots={{}}
        projectPackId="pack-cinema"
        onChange={() => {}}
        onNegative={() => {}}
      />,
    );
    expect(screen.getByText(/项目风格「写实电影」/)).toBeTruthy();
  });

  it('节点题材与项目风格不是一路时给出冲突角标', () => {
    const { container } = render(
      <NodeStylePicker
        slots={{ theme: 'theme-cyberpunk' }}
        projectPackId="pack-western-fantasy"
        onChange={() => {}}
        onNegative={() => {}}
      />,
    );
    const badge = container.querySelector('.node-style-conflict');
    expect(badge?.textContent).toBe('与项目风格冲突');
    expect(badge?.getAttribute('title')).toContain('西方奇幻');
    // 说明里讲清楚项目哪几项不再注入。
    expect(screen.getByText(/的题材、画面风格、色彩、时代、约束不再注入/)).toBeTruthy();
  });

  it('同属一个大类时不标冲突', () => {
    const { container } = render(
      <NodeStylePicker
        slots={{ theme: 'theme-republic-era' }}
        projectPackId="pack-hk"
        onChange={() => {}}
        onNegative={() => {}}
      />,
    );
    expect(container.querySelector('.node-style-conflict')).toBeNull();
    // 同族不冲突，但项目的题材级字段照样让位给节点题材，说明得写清楚。
    expect(screen.getByText(/的题材、画面风格、色彩、时代、约束不再注入/)).toBeTruthy();
  });

  it('画面风格与项目画风不是一路时也给出冲突角标', () => {
    const { container } = render(
      <NodeStylePicker
        slots={{ visual: 'visual-cyber' }}
        projectPackId="pack-ink"
        onChange={() => {}}
        onNegative={() => {}}
      />,
    );
    const badge = container.querySelector('.node-style-conflict');
    expect(badge?.textContent).toBe('与项目风格冲突');
    expect(badge?.getAttribute('title')).toContain('国风');
  });

  it('题材 id 是脏数据时不算题材，也不吞掉项目风格', () => {
    const { container } = render(
      <NodeStylePicker
        slots={{ theme: 'theme-不存在' }}
        projectPackId="pack-western-fantasy"
        onChange={() => {}}
        onNegative={() => {}}
      />,
    );
    expect(container.querySelector('.node-style-conflict')).toBeNull();
    expect(screen.getByText(/项目风格「西方奇幻」已自动注入本节点/)).toBeTruthy();
  });
});

describe('PresetPickerDialog', () => {
  afterEach(cleanup);
  // 「最近用过」存在 localStorage 里，会影响弹窗里的按钮数量：每个用例从干净状态开始。
  beforeEach(() => window.localStorage.clear());

  function renderDialog(overrides: Partial<React.ComponentProps<typeof PresetPickerDialog>> = {}) {
    const props = {
      open: true,
      onClose: vi.fn(),
      slots: {},
      onPick: vi.fn(),
      onPickNegative: vi.fn(),
      ...overrides,
    };
    render(<PresetPickerDialog {...props} />);
    return props;
  }

  it('按槽位分组列出全部预设', () => {
    renderDialog();
    const visualIds = slotPresetsOf('visual').map((preset) => preset.label);
    expect(visualIds).toContain('国风水墨');
    expect(screen.getByRole('button', { name: '黄昏逆光' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '手持跟拍' })).toBeTruthy();
  });

  it('题材槽里有用户点名的西方奇幻与东方奇幻', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: '西方奇幻' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '东方奇幻' })).toBeTruthy();
  });

  it('点一个预设就把整条交出去（含槽位与 id），并关掉弹窗', () => {
    const props = renderDialog();
    screen.getByRole('button', { name: '西方奇幻' }).click();
    expect(props.onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'theme-western-fantasy', slot: 'theme' }));
    expect(props.onClose).toHaveBeenCalled();
  });

  it('搜索能按名字筛出预设', () => {
    renderDialog();
    const search = screen.getByLabelText('搜索预设') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '西方奇幻' } });
    expect(screen.getByRole('button', { name: '西方奇幻' })).toBeTruthy();
    // 没被搜到的预设从列表里消失。
    expect(screen.queryByRole('button', { name: '赛博朋克' })).toBeNull();
  });

  it('搜不到时给出提示而不是空白', () => {
    renderDialog();
    const search = screen.getByLabelText('搜索预设') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '不存在的预设' } });
    expect(screen.getByText('没有匹配的预设。')).toBeTruthy();
  });

  it('按槽位筛选能只看一档', () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: '题材' }));
    expect(screen.getByRole('button', { name: '西方奇幻' })).toBeTruthy();
    // 其它槽位的预设不出现。
    expect(screen.queryByRole('button', { name: '手持跟拍' })).toBeNull();
  });

  it('负向预设点一下交出文本', () => {
    const props = renderDialog();
    screen.getByRole('button', { name: '文字水印' }).click();
    expect(props.onPickNegative).toHaveBeenCalledWith(expect.objectContaining({ id: 'neg-text' }));
    expect(props.onClose).toHaveBeenCalled();
  });

  it('已选中的预设带勾', () => {
    renderDialog({ slots: { theme: 'theme-western-fantasy' } });
    expect(screen.getByRole('button', { name: '西方奇幻' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('关掉再打开不带上次的搜索词与筛选', () => {
    // 这个组件一直挂载（Dialog 只在 open 时渲染内容），
    // 不清搜索词的话，下次打开会看到「雨夜」筛出 3 条，
    // 用户会以为目录里就这么几条。
    render(<NodeStylePicker slots={{}} onChange={() => {}} onNegative={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /浏览预设/ }));
    const search = document.querySelector('.preset-picker-search input') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '雨夜' } });
    // 关掉
    fireEvent.click(document.querySelector('.preset-picker-head button') as HTMLElement);
    expect(document.body.querySelectorAll('[role=dialog]')).toHaveLength(0);
    // 再打开
    fireEvent.click(screen.getByRole('button', { name: /浏览预设/ }));
    const reopened = document.querySelector('.preset-picker-search input') as HTMLInputElement;
    expect(reopened.value).toBe('');
    // 列表恢复全量，而不是上次的筛选结果。
    expect(document.querySelectorAll('.preset-picker-item').length).toBeGreaterThan(100);
  });

  it('用过的预设在下次打开时置顶成「最近用过」', () => {
    window.localStorage.clear();
    render(<NodeStylePicker slots={{}} onChange={() => {}} onNegative={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /浏览预设/ }));
    fireEvent.click(screen.getByRole('button', { name: '西方奇幻' }));
    // 选完就关了，重新打开才看得到置顶。
    fireEvent.click(screen.getByRole('button', { name: /浏览预设/ }));
    const recent = [...document.querySelectorAll('.preset-picker-group')]
      .find((group) => group.querySelector('h4')?.textContent === '最近用过');
    expect(recent).toBeTruthy();
    expect(recent?.querySelector('.preset-picker-item')?.textContent).toBe('西方奇幻');
    window.localStorage.clear();
  });

  it('搜东西的时候不显示「最近用过」，免得挡路', () => {
    window.localStorage.clear();
    render(<NodeStylePicker slots={{}} onChange={() => {}} onNegative={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /浏览预设/ }));
    fireEvent.click(screen.getByRole('button', { name: '西方奇幻' }));
    fireEvent.click(screen.getByRole('button', { name: /浏览预设/ }));
    const search = document.querySelector('.preset-picker-search input') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '赛博' } });
    expect(screen.queryByText('最近用过')).toBeNull();
    window.localStorage.clear();
  });
});
