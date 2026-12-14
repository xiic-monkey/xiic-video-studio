import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * 弹窗层级基准值。
 *
 * 层级必须按「打开顺序」递增，不能写死：
 * 资产库抽屉打开后点「移除」会弹出全局确认框，两者都用同一个 z-index 时，
 * DOM 里排后面的抽屉遮罩会把确认框盖住（确认框既看不见也点不到）。
 */
const LAYER_BASE = 40;

/** 单调递增的层级发号器：保证新弹窗永远压住旧弹窗。 */
let nextLayer = LAYER_BASE;

/** 已打开弹窗的打开顺序，栈顶是最晚打开的那个。 */
const openStack: number[] = [];
let nextDialogId = 1;

/**
 * 当前是否有任意应用内弹窗打开。
 *
 * 画布快捷键（删除/撤销/复制等）在弹窗打开时必须整体让路：
 * 弹窗里的 Backspace 不能把背景画布上选中的节点删掉。
 */
export function hasOpenDialog(): boolean {
  return openStack.length > 0;
}

/**
 * 弹窗全部关掉后把发号器归位。
 *
 * 不归位的话，层级会随会话时长一路涨上去，最后压过 toast 之类的固定层级。
 * 归位后层级只在「同时打开的弹窗数」范围内浮动。
 */
function resetLayerIfIdle() {
  if (openStack.length) return;
  nextLayer = LAYER_BASE;
}

interface DialogProps {
  open: boolean;
  /** Esc 与遮罩点击时触发。 */
  onClose(): void;
  /** 点击遮罩是否关闭。破坏性确认框传 false，避免误点丢数据。 */
  closeOnBackdrop?: boolean;
  label: string;
  className?: string;
  /** 居中弹窗（默认）或左侧抽屉。抽屉用于素材库这类贴边展开的面板。 */
  placement?: 'center' | 'left';
  children: React.ReactNode;
}

/**
 * 应用内弹窗外壳。
 *
 * 统一处理四件以前分散在各对话框里的事：
 * - Esc 关闭
 * - 点击遮罩关闭（可按需关闭）
 * - 焦点陷阱：Tab 不会跑到背景内容上，关闭后焦点回到触发元素
 * - 层级：后打开的弹窗压住先打开的，键盘只归栈顶那个
 */
export function Dialog({ open, onClose, closeOnBackdrop = true, label, className, placement = 'center', children }: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  /** 本弹窗在打开栈里的序号。 */
  const stackIdRef = useRef(0);
  /** onClose 每次渲染都是新函数，用 ref 存住，免得键盘监听跟着重建。 */
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [layer, setLayer] = useState(LAYER_BASE);

  // 登记进打开栈并领取层级。用 layout 效果：层级要在绘制前生效，
  // 否则新弹窗会有一帧停在旧层级上，看起来像闪了一下。
  useLayoutEffect(() => {
    if (!open) return;
    const id = nextDialogId++;
    stackIdRef.current = id;
    openStack.push(id);
    setLayer(++nextLayer);
    return () => {
      const index = openStack.indexOf(id);
      if (index >= 0) openStack.splice(index, 1);
      resetLayerIfIdle();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    panel?.focus();

    /** 只有栈顶弹窗才处理键盘：Esc 与焦点陷阱都归它，避免两层弹窗一起响应。 */
    function isTopmost(): boolean {
      return openStack[openStack.length - 1] === stackIdRef.current;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (!isTopmost()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const focusables = panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      restoreRef.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const panelClass = [className ?? 'dialog-panel', placement === 'left' ? 'is-left' : '']
    .filter(Boolean)
    .join(' ');

  /**
   * 弹窗挂到 body 上，不留在调用处的 DOM 里。
   *
   * 画布节点里不能就地渲染弹窗：React Flow 的节点与视口都带 transform（缩放），
   * 而 transform 会让 position: fixed 的后代改以该元素为定位基准，
   * 弹窗于是被困在节点盒子里并被一起缩放——节点里的「查看运行结果」会小到看不清。
   * Portal 到 body 之后，fixed 回到视口，弹窗尺寸也不再受画布缩放影响。
   */
  return createPortal(
    <div
      className={`dialog-backdrop ${placement === 'left' ? 'is-left' : ''}`}
      style={{ zIndex: layer }}
      onMouseDown={(event) => {
        if (!closeOnBackdrop) return;
        if (event.target !== event.currentTarget) return;
        onClose();
      }}
    >
      <div
        className={panelClass}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        ref={panelRef}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
