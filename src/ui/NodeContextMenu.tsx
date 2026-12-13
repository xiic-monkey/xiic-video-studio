import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, FolderPlus, Images } from 'lucide-react';
import { addProjectAsset } from '../services/tauri';
import { useAssetStore } from '../stores/assetStore';
import { useAssetLibraryStore } from '../stores/assetLibraryStore';
import { useRunStore } from '../stores/runStore';
import { useStudioStore } from '../stores/studioStore';
import { useBoardStore } from '../stores/boardStore';

interface NodeContextMenuProps {
  /** 鼠标位置（视口坐标）。 */
  x: number;
  y: number;
  nodeId: string;
  onClose(): void;
}

/**
 * 节点右键菜单。
 *
 * 核心是「保存产物到资产库」：资产库里删掉的东西能从节点收回来。
 * 资产库与节点是两条独立的线——从资产库移除不影响节点，
 * 从节点也能把产物重新收进资产库。
 */
export function NodeContextMenu({ x, y, nodeId, onClose }: NodeContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const projectId = useStudioStore((state) => state.currentProjectId);
  const assets = useAssetStore((state) => state.assets);
  const showAssetLibrary = useAssetLibraryStore((state) => state.show);
  const notify = useBoardStore((state) => state.notify);

  const run = useRunStore((state) => {
    const runId = state.latestByNode[nodeId];
    return runId ? state.runs[runId] : undefined;
  });

  // 这个节点的全部产物：多产出的节点（例如时序关键帧有 4 张）要逐张能收回。
  const outputs = useMemo(() => {
    if (!run || run.status !== 'succeeded') return [];
    return [...run.outputAssetIds];
  }, [run]);

  // 已经在资产库里的那些不再重复收录。
  const missing = useMemo(
    () => outputs.filter((id) => !assets.some((item) => item.id === id)),
    [outputs, assets],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }
    // 菜单开着的时候把浏览器自带的右键菜单也挡掉：
    // 否则系统的原生菜单会盖在应用菜单上面。
    function onContextMenu(event: MouseEvent) {
      event.preventDefault();
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('contextmenu', onContextMenu);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('contextmenu', onContextMenu);
    };
  }, [onClose]);

  // 点菜单外面就关掉。
  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (menuRef.current?.contains(event.target as Node)) return;
      onClose();
    }
    // 延后一帧挂上：打开菜单的那次点击也会触发 pointerdown。
    const timer = window.setTimeout(() => window.addEventListener('pointerdown', onPointerDown), 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [onClose]);

  async function saveToLibrary() {
    if (!projectId || !missing.length || busy) return;
    setBusy(true);
    setMessage('');
    try {
      for (const assetId of missing) {
        const asset = await addProjectAsset(projectId, assetId);
        useAssetStore.getState().upsert(asset);
      }
      notify(missing.length > 1 ? `已保存 ${missing.length} 个产物到资产库` : '已保存到资产库', 'success');
      onClose();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function copyId() {
    const id = run?.selectedAssetId ?? outputs[0];
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      notify('已复制资产 ID', 'success');
      onClose();
    } catch {
      setMessage('复制失败');
    }
  }

  // 贴着鼠标放，但别跑出视口。
  const left = Math.min(x, Math.max(8, window.innerWidth - 260));
  const top = Math.min(y, Math.max(8, window.innerHeight - 220));

  return createPortal(
    <div className="node-context-menu" ref={menuRef} style={{ left, top }} role="menu">
      {outputs.length ? (
        <>
          <button type="button" role="menuitem" onClick={() => void saveToLibrary()} disabled={busy || !missing.length}>
            <FolderPlus size={13} />
            {missing.length
              ? (missing.length > 1 ? `把 ${missing.length} 个产物保存到资产库` : '保存产物到资产库')
              : '产物已在资产库里'}
          </button>
          <button type="button" role="menuitem" onClick={() => { showAssetLibrary(outputs[0]); onClose(); }}>
            <Images size={13} />
            在资产库中查看
          </button>
          <button type="button" role="menuitem" onClick={() => void copyId()}>
            <Copy size={13} />
            复制产物 ID
          </button>
        </>
      ) : (
        <span className="node-context-menu-empty">这个节点还没有产物</span>
      )}
      {message && <span className="node-context-menu-error">{message}</span>}
    </div>,
    document.body,
  );
}
