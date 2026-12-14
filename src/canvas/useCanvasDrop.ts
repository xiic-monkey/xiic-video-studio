import { useCallback, useEffect, useRef, useState, type DragEvent, type RefObject } from 'react';
import type { XYPosition } from '@xyflow/react';
import { createNode, edgeRoleFor, getNodeDefinition, sourceNodeKindFor, sourceNodeType, VIDEO_MODE_LABEL } from '../domain/nodes/definitions';
import { makeEdge } from '../domain/graph/commands';
import { placeNear, placeNewNode } from '../domain/graph/placement';
import { hasImageInDataTransfer, imageBytesFromDataTransfer, toBase64 } from '../media/clipboardImage';
import { importClipboardImage, importImageBytes, importMediaPaths, isTauri, type ImportedPath } from '../services/tauri';
import { useAssetStore } from '../stores/assetStore';
import { useBoardStore } from '../stores/boardStore';
import { useStudioStore } from '../stores/studioStore';
import { measuredSizes, planDropConnection } from './mapping';
import { kindOfFile } from './toolbar';

/**
 * 把外部文件 / 剪贴板截图送进画布。
 *
 * 桌面端 HTML5 拖放被 Tauri 接管，拿不到 File 对象，只能听系统拖放事件
 * 给出的路径；浏览器端则由 paste 事件直接给字节。两条路都在这里收口。
 */
export function useCanvasDrop({
  screenToFlowPosition,
  wrapper,
}: {
  screenToFlowPosition: (position: XYPosition) => XYPosition;
  wrapper: RefObject<HTMLDivElement | null>;
}) {
  // 拖着图片悬在画布上：给一句提示，让人知道松手会发生什么。
  const [dropActive, setDropActive] = useState(false);

  const onDrop = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    const type = event.dataTransfer.getData('application/frameforge-node');
    if (!type || !getNodeDefinition(type)) return;
    const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const doc = useBoardStore.getState().board;
    // 拖放的位置是用户明确指定的，就尊重它；只有真的压住了别的卡片才挪开。
    const spot = doc ? placeNear(doc, position, measuredSizes()) : position;
    const node = createNode(type, spot);
    useBoardStore.getState().apply({ type: 'addNode', node });
    useBoardStore.getState().select(node.id);
  }, [screenToFlowPosition]);

  const handleFileDrop = useCallback(async (paths: string[], position: { x: number; y: number }) => {
    const store = useBoardStore.getState();
    const projectId = useStudioStore.getState().currentProjectId;
    if (!projectId) {
      store.notify('先选一个项目，再把素材拖进来');
      return;
    }
    const usable = paths.filter((item) => kindOfFile(item));
    if (!usable.length) {
      store.notify('只支持拖入图片（png / jpg / webp）、视频（mp4 / mov）或音频（wav / mp3 / m4a）');
      return;
    }
    let imported: Array<{ assetId: string; displayName: string; kind: string }>;
    try {
      const result = await importMediaPaths(projectId, usable);
      imported = result.imported;
      if (result.failed.length) store.notify(`${result.failed.length} 个文件导入失败`);
    } catch (error) {
      store.notify(error instanceof Error ? error.message : String(error));
      return;
    }
    if (!imported.length) return;
    await useAssetStore.getState().refresh();

    const scale = window.devicePixelRatio || 1;
    const clientX = position.x / scale;
    const clientY = position.y / scale;
    const hit = document.elementsFromPoint(clientX, clientY)
      .map((element) => element.closest('.react-flow__node[data-id]'))
      .find(Boolean) as HTMLElement | undefined;
    const hitId = hit?.getAttribute('data-id');
    const target = hitId ? useBoardStore.getState().board?.nodes[hitId] : undefined;

    imported.forEach((asset, index) => {
      const kind = (kindOfFile(asset.displayName) ?? (asset.kind as 'image' | 'video' | 'audio'));
      const nodeType = sourceNodeType(kind);
      const sourceDef = getNodeDefinition(nodeType);
      const sourcePort = sourceDef?.outputs[0];
      const current = useBoardStore.getState();

      // 落在同类素材节点上：直接换掉它绑定的素材，不额外新建孤立节点。
      if (target && sourceNodeKindFor(target.type) === kind) {
        current.apply({
          type: 'setNodeData',
          nodeId: target.id,
          patch: { assetId: asset.assetId, displayName: asset.displayName },
        });
        return;
      }

      const flow = screenToFlowPosition({ x: clientX, y: clientY });
      // 一次拖多个文件时它们落在同一处：错开一点点，还是会互相压住。
      // 每次都按当前画布重新找空位，后一个自然排到前一个旁边。
      const spot = current.board
        ? placeNewNode({
          doc: current.board,
          sizes: measuredSizes(),
          preferred: { x: flow.x + index * 36, y: flow.y + index * 36 },
        })
        : { x: flow.x - 132 + index * 36, y: flow.y - 100 + index * 36 };
      const node = createNode(nodeType, spot, {
        assetId: asset.assetId,
        displayName: asset.displayName,
        kind,
      });
      current.apply({ type: 'addNode', node });
      // 落在别的节点上：把新节点接到它同类型的输入端口（参考图 / 参考视频 / 参考音频）。
      if (target && sourcePort) {
        const board = useBoardStore.getState().board;
        const plan = board
          ? planDropConnection(board, node.id, sourcePort.key, target, kind)
          : {};
        if (plan.blocked) {
          // 和手动拖线走同一套校验：不能让拖放出一条画布自己都判为非法的边。
          store.notify(plan.blocked);
          current.select(node.id);
          return;
        }
        if (plan.port) {
          // 单入端口已有连线时先摘掉旧的，避免两个素材互相顶掉。
          if (plan.replaceEdgeId) {
            useBoardStore.getState().apply({ type: 'disconnect', edgeId: plan.replaceEdgeId });
          }
          const edge = makeEdge(node.id, sourcePort.key, target.id, plan.port.key, edgeRoleFor(sourcePort, plan.port));
          if (plan.switchMode) {
            // 目标节点的当前模式不收这类素材：切模式与连线是一条命令。
            useBoardStore.getState().apply({ type: 'connectWithMode', targetId: target.id, mode: plan.switchMode, edge });
            store.notify(`已把视频节点切到「${VIDEO_MODE_LABEL[plan.switchMode]}」并接上${plan.port.label}`, 'success');
          } else {
            useBoardStore.getState().apply({ type: 'connect', edge });
          }
          current.select(node.id);
          return;
        }
      }
      // 落在空白处（或落在不接受这类素材的节点上）：只新建一个素材节点。
      current.select(node.id);
      if (index === 0) {
        store.notify(target
          ? '该节点在当前模式下不接受这类素材：已添加素材节点，请手动连到合适的端口'
          : '已添加素材节点：把它连到下游的参考端口', 'success');
      }
    });
  }, [screenToFlowPosition]);

  // 系统级拖放：Tauri 接管了 webview 的 HTML5 拖放，只能听它的事件。
  useEffect(() => {
    let alive = true;
    let stop: (() => void) | undefined;
    void (async () => {
      try {
        const { getCurrentWebview } = await import('@tauri-apps/api/webview');
        const listener = await getCurrentWebview().onDragDropEvent((event) => {
          const payload = event.payload;
          if (payload.type === 'enter' || payload.type === 'over') {
            setDropActive(true);
            return;
          }
          if (payload.type === 'leave') {
            setDropActive(false);
            return;
          }
          if (payload.type === 'drop') {
            setDropActive(false);
            void handleFileDrop(payload.paths, payload.position);
          }
        });
        if (alive) stop = listener;
        else listener();
      } catch {
        // 浏览器里跑（没有 Tauri 运行时）时没有这个事件，忽略即可。
      }
    })();
    return () => { alive = false; stop?.(); };
  }, [handleFileDrop]);

  /**
   * Cmd+V 的优先级：应用内复制的节点 > 系统剪贴板里的图片。
   *
   * macOS 上 Tauri 用的是 WKWebView，它不把剪贴板里的图片交给 paste 事件
   * （WebKit 不支持把剪贴板文件暴露给网页），所以桌面端只能让后端读系统
   * 剪贴板；浏览器里则由 paste 事件直接给出字节。
   *
   * `pasteSession` 用来作废过期的那一路：两条路都可能成功，只留先到的。
   */
  const pasteSession = useRef(0);

  /**
   * 把一张已经导入的图片落到画布。
   *
   * - 选中的节点是图片素材节点 → 直接换成这张图；
   * - 否则 → 在画布中央新建一个图片素材节点。
   */
  const applyImportedImage = useCallback(async (imported: ImportedPath) => {
    await useAssetStore.getState().refresh();
    const selectedId = useBoardStore.getState().selectedNodeId;
    const selected = selectedId ? useBoardStore.getState().board?.nodes[selectedId] : undefined;
    if (selected?.type === 'image_source') {
      useBoardStore.getState().apply({
        type: 'setNodeData',
        nodeId: selected.id,
        patch: { assetId: imported.assetId, displayName: imported.displayName },
      });
      return;
    }
    const rect = wrapper.current?.getBoundingClientRect();
    const center = rect
      ? screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
      : { x: 80, y: 80 };
    const doc = useBoardStore.getState().board;
    const spot = doc
      ? placeNewNode({ doc, sizes: measuredSizes(), preferred: center })
      : { x: center.x - 132, y: center.y - 100 };
    const node = createNode('image_source', spot, {
      assetId: imported.assetId,
      displayName: imported.displayName,
      kind: 'image',
    });
    useBoardStore.getState().apply({ type: 'addNode', node });
    useBoardStore.getState().select(node.id);
    useBoardStore.getState().notify('已粘贴截图', 'success');
  }, [screenToFlowPosition, wrapper]);

  /**
   * 粘贴前端读到的图片字节（浏览器路径：paste 事件能拿到文件）。
   */
  const pasteClipboardImage = useCallback(async (bytes: Uint8Array) => {
    const projectId = useStudioStore.getState().currentProjectId;
    if (!projectId) {
      useBoardStore.getState().notify('先选一个项目，再粘贴图片');
      return;
    }
    let imported: ImportedPath;
    try {
      imported = await importImageBytes(projectId, toBase64(bytes), '剪贴板截图');
    } catch (error) {
      useBoardStore.getState().notify(error instanceof Error ? error.message : String(error));
      return;
    }
    await applyImportedImage(imported);
  }, [applyImportedImage]);

  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      // 焦点在输入框里时，Cmd+V 是往输入框贴文本，不能抢。
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const data = event.clipboardData;
      if (!data) return;
      // 同步判断有没有图片：只有图片才抢这次粘贴。
      // 异步去读字节的话，可能慢过 keydown 里的系统剪贴板读取。
      if (!hasImageInDataTransfer(data)) return;
      event.preventDefault();
      // 接管这次粘贴：作废 keydown 里发起的系统剪贴板读取，避免贴两次。
      const session = ++pasteSession.current;
      void imageBytesFromDataTransfer(data).then((bytes) => {
        if (pasteSession.current !== session || !bytes) return;
        void pasteClipboardImage(bytes);
      });
    }
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [pasteClipboardImage]);

  return { dropActive, onDrop, applyImportedImage, pasteSession };
}
