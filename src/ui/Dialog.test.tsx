// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Dialog } from './Dialog';

afterEach(cleanup);

/**
 * 共享 Dialog 负责三件以前分散实现的事：Esc 关闭、点遮罩关闭、焦点陷阱。
 * 焦点陷阱最容易在重构时退化（Tab 跑到背景内容上），所以单独立测试。
 */
describe('Dialog', () => {
  it('打开时把焦点移进面板', () => {
    render(
      <Dialog open onClose={() => undefined} label="测试">
        <button type="button">第一个</button>
        <button type="button">第二个</button>
      </Dialog>,
    );
    const panel = screen.getByLabelText('测试');
    expect(document.activeElement).toBe(panel);
  });

  it('Esc 触发 onClose', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} label="测试">
        <button type="button">按钮</button>
      </Dialog>,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Tab 在最后一个可聚焦元素处回到第一个', () => {
    render(
      <Dialog open onClose={() => undefined} label="测试">
        <button type="button">第一个</button>
        <button type="button">第二个</button>
      </Dialog>,
    );
    const [first, second] = Array.from(screen.getAllByRole('button')) as HTMLButtonElement[];
    second.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
  });

  it('Shift+Tab 在第一个可聚焦元素处回到最后一个', () => {
    render(
      <Dialog open onClose={() => undefined} label="测试">
        <button type="button">第一个</button>
        <button type="button">第二个</button>
      </Dialog>,
    );
    const [first, second] = Array.from(screen.getAllByRole('button')) as HTMLButtonElement[];
    first.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(second);
  });

  it('点遮罩关闭，点面板内部不关闭', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} label="测试">
        <button type="button">按钮</button>
      </Dialog>,
    );
    const backdrop = document.querySelector('.dialog-backdrop') as HTMLElement;
    fireEvent.mouseDown(screen.getByLabelText('测试'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closeOnBackdrop=false 时点遮罩不关闭', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} closeOnBackdrop={false} label="测试">
        <button type="button">按钮</button>
      </Dialog>,
    );
    const backdrop = document.querySelector('.dialog-backdrop') as HTMLElement;
    fireEvent.mouseDown(backdrop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('open=false 时不渲染', () => {
    render(
      <Dialog open={false} onClose={() => undefined} label="测试">
        <button type="button">按钮</button>
      </Dialog>,
    );
    expect(document.querySelector('.dialog-backdrop')).toBeNull();
  });

  it('placement=left 时渲染成左侧抽屉', () => {
    render(
      <Dialog open onClose={() => undefined} label="资产库" placement="left" className="asset-drawer">
        <button type="button">按钮</button>
      </Dialog>,
    );
    expect(document.querySelector('.dialog-backdrop.is-left')).not.toBeNull();
    expect(document.querySelector('.asset-drawer.is-left')).not.toBeNull();
  });

  /**
   * 弹窗必须挂到 body 上。
   *
   * 画布节点与视口都带 transform（React Flow 靠它缩放），transform 会让
   * position: fixed 的后代改以该元素为定位基准，弹窗就被困在节点盒子里，
   * 跟着缩放成一小块。所以这里断言遮罩不在调用处的 DOM 里。
   */
  it('挂到 body 上，不留在带 transform 的祖先里', () => {
    const { container } = render(
      <div style={{ transform: 'scale(0.3)' }}>
        <Dialog open onClose={() => undefined} label="测试">
          <button type="button">按钮</button>
        </Dialog>
      </div>,
    );
    expect(container.querySelector('.dialog-backdrop')).toBeNull();
    expect(document.querySelector('.dialog-backdrop')?.parentElement).toBe(document.body);
  });

  /**
   * 资产库抽屉里点「移除」会弹出全局确认框。
   * 两者都是 .dialog-backdrop，如果层级写死成同一个值，
   * DOM 里排后面的抽屉遮罩会把确认框盖死：既看不见也点不到。
   */
  it('后打开的弹窗层级高于先打开的', () => {
    const { rerender } = render(
      <Dialog open onClose={() => undefined} label="抽屉">
        <button type="button">抽屉按钮</button>
      </Dialog>,
    );
    const drawerLayer = Number((document.querySelector('.dialog-backdrop') as HTMLElement).style.zIndex);

    rerender(
      <>
        <Dialog open onClose={() => undefined} label="抽屉">
          <button type="button">抽屉按钮</button>
        </Dialog>
        <Dialog open onClose={() => undefined} label="确认框">
          <button type="button">确认按钮</button>
        </Dialog>
      </>,
    );
    const backdrops = Array.from(document.querySelectorAll('.dialog-backdrop')) as HTMLElement[];
    const confirmLayer = Number(backdrops[backdrops.length - 1].style.zIndex);
    expect(confirmLayer).toBeGreaterThan(drawerLayer);
  });

  it('Esc 只关栈顶弹窗，下面那层不动', () => {
    const onDrawerClose = vi.fn();
    const onConfirmClose = vi.fn();
    render(
      <>
        <Dialog open onClose={onDrawerClose} label="抽屉">
          <button type="button">抽屉按钮</button>
        </Dialog>
        <Dialog open onClose={onConfirmClose} label="确认框">
          <button type="button">确认按钮</button>
        </Dialog>
      </>,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onConfirmClose).toHaveBeenCalledTimes(1);
    expect(onDrawerClose).not.toHaveBeenCalled();
  });
});
