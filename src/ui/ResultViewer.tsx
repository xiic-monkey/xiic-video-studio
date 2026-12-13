import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { RunRecord } from '../domain/types';
import type { CandidateKind } from '../domain/nodes/candidate';
import { useAssetUrl } from '../nodes/useAssetUrl';
import { useTextAsset } from '../nodes/useTextAsset';
import { Dialog } from './Dialog';

/** 缩放范围：1 倍是「适应窗口」，最多放到 8 倍。 */
const ZOOM_MIN = 1;
const ZOOM_MAX = 8;
/** 双击时在「适应窗口」与这个倍数之间来回切。 */
const ZOOM_STEP = 2;

/**
 * WebKit 私有的捏合手势事件。
 *
 * scale 是相对手势开始时两指距离的倍数：手指张开 1.4 倍，scale 就是 1.4。
 * 这是唯一能拿到真实捏合比例的接口，比滚轮合成的 deltaY 准。
 */
interface GestureLikeEvent extends UIEvent {
  scale: number;
  /** 手势中两指的锚点位置：缩放要跟着手指走，就得知道这一刻手指在哪。 */
  clientX: number;
  clientY: number;
}

/** 缩放与平移状态。x/y 是媒体中心相对舞台中心的偏移，单位像素。 */
interface ZoomState {
  k: number;
  x: number;
  y: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** 舞台与画面当前的度量。 */
interface Metrics {
  /** 舞台可视区中心（屏幕坐标）。 */
  center: { x: number; y: number };
  /** 可视区尺寸。 */
  boxW: number;
  boxH: number;
  /** 画面实际占多大（元素盒再按 object-fit: contain 收窄）。 */
  picW: number;
  picH: number;
}

/**
 * 量舞台与画面。
 *
 * 媒体元素是 width:100%，图片再按 object-fit: contain 画在元素盒里，
 * 元素盒不一定等于画面大小（超高图会被限高并在两侧留边）。
 * 算边界要用画面尺寸，否则拖过头会露出灰底。
 */
function measureStage(stage: HTMLElement | null, media: HTMLElement | null): Metrics {
  if (!stage) return { center: { x: 0, y: 0 }, boxW: 1, boxH: 1, picW: 1, picH: 1 };
  const rect = stage.getBoundingClientRect();
  const style = window.getComputedStyle(stage);
  const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  const boxW = Math.max(1, rect.width - padX);
  const boxH = Math.max(1, rect.height - padY);
  const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  if (!media) return { center, boxW, boxH, picW: boxW, picH: boxH };
  const elementW = media.offsetWidth || 1;
  const elementH = media.offsetHeight || 1;
  const intrinsic = media instanceof HTMLImageElement
    ? { w: media.naturalWidth || elementW, h: media.naturalHeight || elementH }
    : media instanceof HTMLVideoElement
      ? { w: media.videoWidth || elementW, h: media.videoHeight || elementH }
      : { w: elementW, h: elementH };
  const contain = Math.min(elementW / intrinsic.w, elementH / intrinsic.h);
  return { center, boxW, boxH, picW: intrinsic.w * contain, picH: intrinsic.h * contain };
}

/**
 * 以某个屏幕位置为锚缩放。
 *
 * 先算出锚点下的内容坐标，缩放后让它仍停在锚点下——这就是「跟手」的关键：
 * 画面跟着手指走，而不是单纯在中心放大。
 */
function zoomTo(nextK: number, clientX: number, clientY: number, base: ZoomState, metrics: Metrics): ZoomState {
  const k = clamp(nextK, ZOOM_MIN, ZOOM_MAX);
  const contentX = (clientX - metrics.center.x - base.x) / base.k;
  const contentY = (clientY - metrics.center.y - base.y) / base.k;
  let x = clientX - metrics.center.x - contentX * k;
  let y = clientY - metrics.center.y - contentY * k;
  // 边界：画面比可视区大时，位移不能超过差值的一半，画面就不会露出空白。
  const limitX = Math.max(0, (metrics.picW * k - metrics.boxW) / 2);
  const limitY = Math.max(0, (metrics.picH * k - metrics.boxH) / 2);
  return { k, x: clamp(x, -limitX, limitX), y: clamp(y, -limitY, limitY) };
}

interface ResultViewerProps {
  open: boolean;
  run: RunRecord;
  kind: CandidateKind;
  /** 打开时定位到第几项（从 0 开始）。 */
  initialIndex?: number;
  onClose(): void;
}

/**
 * 单条产物：媒体用授权 URL，文本用 readAssetText 读全文。
 * 拆成子组件才能在列表里合法调用 hook。
 */
function ViewerItem({
  assetId,
  kind,
  mediaStyle,
  onMedia,
}: {
  assetId: string;
  kind: CandidateKind;
  /** 缩放变换；文本结果用不上。 */
  mediaStyle?: React.CSSProperties;
  onMedia(el: HTMLElement | null): void;
}) {
  const url = useAssetUrl(kind === 'text' ? undefined : assetId);
  const text = useTextAsset(kind === 'text' ? assetId : undefined);

  if (kind === 'text') {
    return <pre className="result-viewer-text">{text || '（空文本）'}</pre>;
  }
  if (kind === 'video') {
    return url
      ? (
        <video
          className="result-viewer-media"
          style={mediaStyle}
          src={url}
          controls
          playsInline
          draggable={false}
          ref={onMedia}
        />
      )
      : <p className="result-viewer-note">视频加载中…</p>;
  }
  return url
    ? (
      <img
        className="result-viewer-media"
        style={mediaStyle}
        src={url}
        alt="运行结果"
        draggable={false}
        ref={onMedia}
      />
    )
    : <p className="result-viewer-note">图片加载中…</p>;
}

/**
 * 运行结果查看器：节点卡片上的「N 个结果」和检查器里的文本候选共用，
 * 文本内容不截断，可逐项切换。
 *
 * 图片与视频支持缩放平移，做法照抄业内通行约定：
 * - 捏合缩放必须与手指 1:1，不能有阻尼感；
 * - 缩放锚在指针（捏合）位置，指针下的内容始终停在指针下；
 * - 放大后拖动平移，普通滚轮也用来平移；
 * - 双击在「适应窗口」与 2 倍之间切；
 * - 平移有边界，图片不会拖出可视区留出空白。
 *
 * 捏合的比例从两处拿：WebKit 的 gesturechange 直接给出真实倍数；
 * 拿不到时退回 ctrl+滚轮，用 Chromium 的换算式还原
 * （捏合被合成为 deltaY = -100·ln(scale)，所以比例是 exp(-deltaY/100)）。
 */
export function ResultViewer({ open, run, kind, initialIndex = 0, onClose }: ResultViewerProps) {
  const ids = run.outputAssetIds;
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState<ZoomState>({ k: 1, x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement>(null);
  const mediaRef = useRef<HTMLElement | null>(null);
  /** 拖动平移时记指针当前位置。 */
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  /** 手势开始时的缩放状态与锚点：gesturechange 的 scale 是相对这一刻的。 */
  const gestureStartRef = useRef<{ zoom: ZoomState; px: number; py: number } | null>(null);
  const gestureActiveRef = useRef(false);
  /** 当前缩放的即时值：手势计算要读最新值，同时给 rAF 提交用。 */
  const zoomRef = useRef<ZoomState>({ k: 1, x: 0, y: 0 });
  /** 缩放动画帧：多次事件合并成一帧更新，手感才跟得上手指。 */
  const frameRef = useRef(0);
  const scrollable = kind === 'text';

  // 每次打开都从传入位置开始，避免关掉再开还停在上次那一项。
  useEffect(() => {
    if (!open) return;
    setIndex(Math.min(Math.max(initialIndex, 0), Math.max(ids.length - 1, 0)));
  }, [open, initialIndex, ids.length]);

  /** 恢复到适应窗口。ref 与 state 都要写，否则下一次手势会从旧值接着算。 */
  const resetZoom = useCallback(() => {
    const next = { k: 1, x: 0, y: 0 };
    zoomRef.current = next;
    setZoom(next);
  }, []);

  // 换一项产物或重新打开，缩放回到适应窗口。
  useEffect(() => {
    if (!open) return;
    resetZoom();
  }, [open, index, resetZoom]);

  useEffect(() => () => {
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
  }, []);

  /** 提交缩放：高频事件合并成一帧，避免每次事件都重渲染。 */
  const commit = useCallback((next: ZoomState) => {
    zoomRef.current = next;
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      setZoom(zoomRef.current);
    });
  }, []);

  /** 以某个屏幕位置为锚缩放到指定倍数。 */
  const zoomAt = useCallback((nextK: number, clientX: number, clientY: number, base: ZoomState) => (
    zoomTo(nextK, clientX, clientY, base, measureStage(stageRef.current, mediaRef.current))
  ), []);

  useEffect(() => {
    if (!open || scrollable) return;
    const stage = stageRef.current;
    if (!stage) return;

    /**
     * 捏合缩放要拦掉浏览器默认行为（页面缩放、标签页总览），
     * 所以用原生监听并设 passive: false，React 的 onWheel 是被动监听，拦不住。
     */
    function onWheel(event: WheelEvent) {
      // WebKit 的捏合会同时发手势事件和滚轮事件，这里只认手势那一路，避免放大两次。
      if (gestureActiveRef.current) {
        event.preventDefault();
        return;
      }
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const base = zoomRef.current;
        // Chromium 把捏合合成为 deltaY = -100·ln(scale)，指数还原即真实比例。
        commit(zoomAt(base.k * Math.exp(-event.deltaY / 100), event.clientX, event.clientY, base));
        return;
      }
      // 放大之后普通滚轮用来平移。
      if (zoomRef.current.k > 1) {
        event.preventDefault();
        const base = zoomRef.current;
        commit({ ...base, x: base.x - event.deltaX, y: base.y - event.deltaY });
      }
    }

    /** WebKit 的手势事件：scale 就是手指张开的真实倍数，1:1 无阻尼。 */
    function onGestureStart(event: Event) {
      const gesture = event as GestureLikeEvent;
      if (gesture.cancelable) gesture.preventDefault();
      gestureActiveRef.current = true;
      // 手势的锚点固定在开始时的指针位置，整个手势都以它为基准。
      gestureStartRef.current = {
        zoom: { ...zoomRef.current },
        px: gesture.clientX,
        py: gesture.clientY,
      };
    }

    function onGestureChange(event: Event) {
      const gesture = event as GestureLikeEvent;
      if (!gestureActiveRef.current) return;
      if (gesture.cancelable) gesture.preventDefault();
      const start = gestureStartRef.current;
      if (!start) return;
      commit(zoomAt(start.zoom.k * gesture.scale, start.px, start.py, start.zoom));
    }

    function onGestureEnd(event: Event) {
      const gesture = event as GestureLikeEvent;
      if (gesture.cancelable) gesture.preventDefault();
      gestureActiveRef.current = false;
      gestureStartRef.current = null;
    }

    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('gesturestart', onGestureStart, { passive: false });
    stage.addEventListener('gesturechange', onGestureChange, { passive: false });
    stage.addEventListener('gestureend', onGestureEnd, { passive: false });
    return () => {
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('gesturestart', onGestureStart);
      stage.removeEventListener('gesturechange', onGestureChange);
      stage.removeEventListener('gestureend', onGestureEnd);
    };
  }, [open, scrollable, commit, zoomAt]);

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (scrollable || zoomRef.current.k <= 1) return;
    // 视频控件自己要用指针，别抢走。
    if ((event.target as HTMLElement).tagName === 'VIDEO') return;
    dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    commit({ ...zoomRef.current, x: zoomRef.current.x + dx, y: zoomRef.current.y + dy });
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.id === event.pointerId) dragRef.current = null;
  }

  function handleDoubleClick(event: React.MouseEvent<HTMLDivElement>) {
    if (scrollable) return;
    // 视频自己用双击切全屏，别抢。
    if ((event.target as HTMLElement).closest('video')) return;
    if (zoomRef.current.k > 1) {
      resetZoom();
      return;
    }
    commit(zoomAt(ZOOM_STEP, event.clientX, event.clientY, zoomRef.current));
  }

  /** 媒体元素引用要稳定：每次渲染换新回调会让 React 把元素摘下再挂上。 */
  const handleMedia = useCallback((el: HTMLElement | null) => {
    mediaRef.current = el;
  }, []);

  const current = ids[index];
  const mediaStyle: React.CSSProperties = {
    transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.k})`,
  };

  return (
    <Dialog open={open} onClose={onClose} label="查看运行结果" className="result-viewer">
      <header className="result-viewer-head">
        <b>运行结果</b>
        <span className="result-viewer-count">{ids.length ? `${index + 1} / ${ids.length}` : '无产物'}</span>
        {!scrollable && (
          <button
            type="button"
            className="result-viewer-zoom"
            title="双指捏合缩放，双击画面放大或还原，点这里还原到适应窗口"
            onClick={resetZoom}
          >
            {Math.round(zoom.k * 100)}%
          </button>
        )}
        <button type="button" className="result-viewer-close" onClick={onClose} aria-label="关闭">
          <X size={14} />
        </button>
      </header>
      <div
        className={`result-viewer-stage${scrollable ? '' : ' is-media'}${zoom.k > 1 ? ' is-zoomed' : ''}`}
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      >
        {current
          ? (
            <ViewerItem
              key={current}
              assetId={current}
              kind={kind}
              mediaStyle={scrollable ? undefined : mediaStyle}
              onMedia={handleMedia}
            />
          )
          : <p className="result-viewer-note">这次运行没有产物。</p>}
      </div>
      {ids.length > 1 && (
        <footer className="result-viewer-nav">
          <button
            type="button"
            className="studio-button secondary"
            disabled={index <= 0}
            onClick={() => setIndex((value) => value - 1)}
          >
            <ChevronLeft size={13} /> 上一项
          </button>
          <button
            type="button"
            className="studio-button secondary"
            disabled={index >= ids.length - 1}
            onClick={() => setIndex((value) => value + 1)}
          >
            下一项 <ChevronRight size={13} />
          </button>
        </footer>
      )}
    </Dialog>
  );
}
