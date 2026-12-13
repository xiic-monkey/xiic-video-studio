// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NodeStylePicker } from './NodeStylePicker';
import { slotPresetsOf } from '../domain/prompts/stylePresets';

describe('NodeStylePicker', () => {
  afterEach(cleanup);

  it('列出全部六个槽位，未设置的显示「未设置」', () => {
    const { container } = render(<NodeStylePicker slots={{}} onChange={() => {}} onNegative={() => {}} />);
    const names = [...container.querySelectorAll('.node-style-slot-name')].map((item) => item.textContent);
    expect(names).toEqual(['题材', '场景', '画面风格', '光线氛围', '镜头语言', '质感材质']);
    expect(screen.getAllByText('未设置')).toHaveLength(6);
  });

  it('预设库按槽位分组列出自己那一档的预设', () => {
    render(<NodeStylePicker slots={{}} onChange={() => {}} onNegative={() => {}} />);
    const visualIds = slotPresetsOf('visual').map((preset) => preset.label);
    const cameraIds = slotPresetsOf('camera').map((preset) => preset.label);
    expect(visualIds).toContain('国风水墨');
    expect(cameraIds).toContain('手持跟拍');
    // 光线槽的预设不该出现在画面风格槽里。
    expect(screen.queryByRole('button', { name: '黄昏逆光' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: '黄昏逆光' }).length).toBe(1);
  });

  it('题材槽里有用户点名的西方奇幻与东方奇幻', () => {
    render(<NodeStylePicker slots={{}} onChange={() => {}} onNegative={() => {}} />);
    expect(screen.getByRole('button', { name: '西方奇幻' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '东方奇幻' })).toBeTruthy();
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

  it('点一个预设就把整条交出去（含槽位与 id）', () => {
    const onChange = vi.fn();
    render(<NodeStylePicker slots={{}} onChange={onChange} onNegative={() => {}} />);
    screen.getByRole('button', { name: '西方奇幻' }).click();
    expect(onChange).toHaveBeenCalledWith('theme', 'theme-western-fantasy');
  });

  it('改一个槽位只报那一个槽位', () => {
    const onChange = vi.fn();
    render(<NodeStylePicker slots={{ visual: 'visual-cyber' }} onChange={onChange} onNegative={() => {}} />);
    screen.getByRole('button', { name: '黄昏逆光' }).click();
    expect(onChange).toHaveBeenCalledWith('lighting', 'light-dusk');
  });

  it('搜索能按名字筛出预设', () => {
    render(<NodeStylePicker slots={{}} onChange={() => {}} onNegative={() => {}} />);
    const search = screen.getByLabelText('搜索预设') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '西方奇幻' } });
    expect(screen.getByRole('button', { name: '西方奇幻' })).toBeTruthy();
    // 没被搜到的预设从列表里消失。
    expect(screen.queryByRole('button', { name: '赛博朋克' })).toBeNull();
  });

  it('搜不到时给出提示而不是空白', () => {
    render(<NodeStylePicker slots={{}} onChange={() => {}} onNegative={() => {}} />);
    const search = screen.getByLabelText('搜索预设') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '不存在的预设' } });
    expect(screen.getByText('没有匹配的预设。')).toBeTruthy();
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
        projectPackLabel="写实电影"
        onChange={() => {}}
        onNegative={() => {}}
      />,
    );
    expect(screen.getByText(/项目风格「写实电影」/)).toBeTruthy();
  });

  it('负向预设点一下就填进负向约束', () => {
    const onNegative = vi.fn();
    render(<NodeStylePicker slots={{}} onChange={() => {}} onNegative={onNegative} />);
    screen.getByRole('button', { name: '文字水印' }).click();
    expect(onNegative).toHaveBeenCalledWith('文字、水印、字幕、logo、签名、印章');
  });
});
