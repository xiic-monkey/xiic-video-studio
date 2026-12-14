// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { confirmAction } from '../ui/confirmStore';
import { useTemplateStore } from '../stores/templateStore';
import { TemplateSection } from './TemplateSection';

vi.mock('../ui/confirmStore', () => ({ confirmAction: vi.fn() }));

describe('TemplateSection', () => {
  beforeEach(() => {
    useTemplateStore.setState({ loaded: true, loading: false, templates: [] });
    vi.mocked(confirmAction).mockReset();
    window.localStorage.clear();
  });
  afterEach(cleanup);

  /** 段落默认收起，先展开再断言内容。 */
  function expand(container: HTMLElement) {
    fireEvent.click(container.querySelector('.inspector-section-toggle') as HTMLElement);
  }

  it('没有模板时给出空态说明', () => {
    const { container } = render(<TemplateSection text="雨夜街道" onApply={() => {}} />);
    expand(container);
    expect(screen.getByText(/还没有模板/)).toBeTruthy();
  });

  it('正文为空时不能存为模板', () => {
    const { container } = render(<TemplateSection text="   " onApply={() => {}} />);
    expand(container);
    const button = screen.getByRole('button', { name: /存为模板/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('存为模板：默认名取正文前 12 字，保存后进入列表', async () => {
    const { container } = render(<TemplateSection text="雨夜街道，霓虹反光" onApply={() => {}} />);
    expand(container);
    fireEvent.click(screen.getByRole('button', { name: /存为模板/ }));
    const input = screen.getByLabelText('模板名称') as HTMLInputElement;
    expect(input.value).toBe('雨夜街道，霓虹反光');
    fireEvent.change(input, { target: { value: '雨夜' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.getByText('雨夜')).toBeTruthy());
    // 表单收起，回到列表。
    expect(screen.queryByLabelText('模板名称')).toBeNull();
    expect(useTemplateStore.getState().templates).toHaveLength(1);
    expect(useTemplateStore.getState().templates[0].body).toBe('雨夜街道，霓虹反光');
  });

  it('点模板条目把正文交出去', () => {
    useTemplateStore.setState({
      loaded: true,
      templates: [{ id: 't1', name: '雨夜', body: '雨夜街道', createdAt: '', updatedAt: '' }],
    });
    const onApply = vi.fn();
    const { container } = render(<TemplateSection text="已有正文" onApply={onApply} />);
    expand(container);
    fireEvent.click(screen.getByRole('button', { name: '雨夜' }));
    expect(onApply).toHaveBeenCalledWith('雨夜街道');
  });

  it('删除前确认，确认后从列表移除', async () => {
    useTemplateStore.setState({
      loaded: true,
      templates: [{ id: 't1', name: '雨夜', body: '雨夜街道', createdAt: '', updatedAt: '' }],
    });
    vi.mocked(confirmAction).mockResolvedValue(true);
    const { container } = render(<TemplateSection text="已有正文" onApply={() => {}} />);
    expand(container);
    fireEvent.click(screen.getByRole('button', { name: '删除模板 雨夜' }));
    await waitFor(() => expect(screen.queryByText('雨夜')).toBeNull());
    expect(useTemplateStore.getState().templates).toHaveLength(0);
  });

  it('确认框取消时不删除', async () => {
    useTemplateStore.setState({
      loaded: true,
      templates: [{ id: 't1', name: '雨夜', body: '雨夜街道', createdAt: '', updatedAt: '' }],
    });
    vi.mocked(confirmAction).mockResolvedValue(false);
    const { container } = render(<TemplateSection text="已有正文" onApply={() => {}} />);
    expand(container);
    fireEvent.click(screen.getByRole('button', { name: '删除模板 雨夜' }));
    await waitFor(() => expect(confirmAction).toHaveBeenCalled());
    expect(useTemplateStore.getState().templates).toHaveLength(1);
  });
});
