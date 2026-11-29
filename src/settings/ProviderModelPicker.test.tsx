// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ProviderModelPicker } from './ProviderModelPicker';

afterEach(cleanup);

const MODELS = [
  { id: 'glm-4.6', displayName: 'GLM 4.6' },
  { id: 'glm-4.5-air' },
];

describe('模型选择弹窗', () => {
  it('列出供应商返回的模型，并标出已绑定的', () => {
    render(
      <ProviderModelPicker
        open
        models={MODELS}
        boundIds={['glm-4.5-air']}
        onClose={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(screen.getByText('glm-4.6')).toBeTruthy();
    expect(screen.getByText('已绑定')).toBeTruthy();
  });

  it('搜索过滤模型', () => {
    render(
      <ProviderModelPicker
        open
        models={MODELS}
        boundIds={[]}
        onClose={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    fireEvent.change(screen.getByLabelText('搜索模型'), { target: { value: '4.6' } });
    expect(screen.queryByText('glm-4.5-air')).toBeNull();
    expect(screen.getByText('glm-4.6')).toBeTruthy();
  });

  it('确认时只交出还没绑定的模型', () => {
    const onConfirm = vi.fn();
    render(
      <ProviderModelPicker
        open
        models={MODELS}
        boundIds={['glm-4.5-air']}
        onClose={() => undefined}
        onConfirm={onConfirm}
      />,
    );
    // 勾上已绑定的那个：确认时不该重复提交。
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByText('添加 2 个'));
    expect(onConfirm).toHaveBeenCalledWith(['glm-4.6']);
  });

  it('没勾选时确认按钮不可用', () => {
    render(
      <ProviderModelPicker
        open
        models={MODELS}
        boundIds={[]}
        onClose={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    const confirm = screen.getByText('添加 0 个') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
  });
});
