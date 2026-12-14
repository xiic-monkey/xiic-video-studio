import { useEffect } from 'react';
import { createNode } from '../domain/nodes/definitions';
import { placeCopy } from '../domain/graph/placement';
import { importClipboardImage, isTauri, type ImportedPath } from '../services/tauri';
import { useBoardStore } from '../stores/boardStore';
import { useStudioStore } from '../stores/studioStore';
import { hasOpenDialog } from '../ui/Dialog';
import * as clipboard from './clipboard';
import { measuredSizes } from './mapping';

/**
 * 画布级快捷键。
 *
 * 画布上的删除键被 React Flow 的 deleteKeyCode={null} 关掉了，
 * 撤销 / 编组 / 复制粘贴 / 删除都改由这里统一处理，
 * 所以焦点在输入框里时必须让路。
 */
export function useCanvasKeyboard({
  groupSelection,
  ungroupSelection,
  applyImportedImage,
  selectedEdgeIds,
  setSelectedEdgeIds,
  setOpenGroup,
  pasteSession,
}: {
  groupSelection: () => void;
  ungroupSelection: () => void;
  applyImportedImage: (imported: ImportedPath) => Promise<void>;
  selectedEdgeIds: ReadonlySet<string>;
  setSelectedEdgeIds: (value: ReadonlySet<string>) => void;
  setOpenGroup: (value: string | undefined) => void;
  pasteSession: { current: number };
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // 任一模态弹窗打开时画布快捷键全部让路；弹窗自己的 Esc/焦点陷阱走 capture 监听。
      if (hasOpenDialog()) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const store = useBoardStore.getState();
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) store.redo(); else store.undo();
        return;
      }
      if (meta && event.key.toLowerCase() === 'g') {
        event.preventDefault();
        if (event.shiftKey) ungroupSelection(); else groupSelection();
        return;
      }
      if (meta && event.key.toLowerCase() === 'd') {
        const store = useBoardStore.getState();
        const board = store.board;
        const selected = store.selectedNodeId ? board?.nodes[store.selectedNodeId] : undefined;
        if (selected && board) {
          event.preventDefault();
          // 副本落在原节点右边：原来固定 +40/+40，卡片宽 264，
          // 副本有一大半压在原节点上，看着像没复制。
          const copy = createNode(selected.type, placeCopy(board, selected.id, measuredSizes()), selected.data);
          store.apply({ type: 'addNode', node: copy });
          store.select(copy.id);
        }
        return;
      }
      if (meta && event.key.toLowerCase() === 'a') {
        // 全选：选中当前画布的全部节点，便于批量编组或批量删除。
        const board = store.board;
        if (!board) return;
        event.preventDefault();
        store.selectMany(Object.keys(board.nodes));
        return;
      }
      if (meta && event.key.toLowerCase() === 'c') {
        // 复制：把选中节点的定义复制到应用内剪贴板。
        const board = store.board;
        if (!board) return;
        event.preventDefault();
        clipboard.copyNodes(board, store.selectedNodeIds);
        return;
      }
      if (meta && event.key.toLowerCase() === 'v') {
        const board = store.board;
        if (!board) return;
        event.preventDefault();
        // 1) 应用内复制的节点优先：系统剪贴板里还留着旧图时，也该先粘节点。
        const pasted = clipboard.pasteNodes(board);
        if (pasted) {
          pasteSession.current += 1;
          store.applyMany(pasted.map((node) => ({ type: 'addNode' as const, node })));
          store.selectMany(pasted.map((node) => node.id));
          return;
        }
        // 2) 系统剪贴板里的图片。
        //    浏览器路径由 paste 事件接管；桌面端 WKWebView 拿不到，
        //    等一小会儿让浏览器先表态，再让后端读系统剪贴板。
        const session = ++pasteSession.current;
        window.setTimeout(async () => {
          if (pasteSession.current !== session) return;
          const projectId = useStudioStore.getState().currentProjectId;
          if (!projectId) {
            store.notify('先选一个项目，再粘贴图片');
            return;
          }
          if (!isTauri()) {
            store.notify('剪贴板里没有图片');
            return;
          }
          try {
            const imported = await importClipboardImage(projectId);
            if (pasteSession.current !== session) return;
            await applyImportedImage(imported);
          } catch (error) {
            if (pasteSession.current !== session) return;
            const message = error instanceof Error ? error.message : String(error);
            store.notify(message.includes('CLIPBOARD_NO_IMAGE') ? '剪贴板里没有图片' : message);
          }
        }, 120);
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        // 撤销/重做可能已经把选中的边删掉了，按当前画布过滤一遍再删。
        const liveEdges = store.board?.edges ?? {};
        const edgeIds = [...selectedEdgeIds].filter((edgeId) => liveEdges[edgeId]);
        if (!store.selectedNodeIds.length && !edgeIds.length) return;
        event.preventDefault();
        store.applyMany([
          ...store.selectedNodeIds.map((nodeId) => ({ type: 'removeNode' as const, nodeId })),
          ...edgeIds.map((edgeId) => ({ type: 'disconnect' as const, edgeId })),
        ]);
        store.selectMany([]);
        setSelectedEdgeIds(new Set());
        return;
      }
      if (event.key === 'Escape') {
        setOpenGroup(undefined);
        store.selectMany([]);
        setSelectedEdgeIds(new Set());
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [groupSelection, ungroupSelection, applyImportedImage, selectedEdgeIds, pasteSession, setOpenGroup, setSelectedEdgeIds]);
}
