import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  Background, Controls, MiniMap, ReactFlow, ReactFlowProvider,
  type Connection, type EdgeChange, type NodeChange, useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ChevronDown } from 'lucide-react';
import { newId } from '../domain/ids';
import { createNode, getNodeDefinition } from '../domain/nodes/definitions';
import { decideConnection } from '../domain/graph/connection';
import { danglingEdgeIds } from '../domain/graph/dangling';
import { layoutBoard } from '../domain/graph/layout';
import { placeNewNode } from '../domain/graph/placement';
import { useRunController } from '../run/controller';
import { useStaleNodeIds } from '../run/useStaleNodeIds';
import { nodeTypes } from '../nodes/registry';
import { useBoardStore } from '../stores/boardStore';
import { useRunStore } from '../stores/runStore';
import { confirmAction } from '../ui/confirmStore';
import { NodeContextMenu } from '../ui/NodeContextMenu';
import { MeasuredSync } from './MeasuredSync';
import { danglingEdgeCount, measuredSizes, nodeColor, subscribeMeasured, toFlowEdges, toFlowNodes } from './mapping';
import { NODE_GROUPS } from './toolbar';
import { useCanvasDrop } from './useCanvasDrop';
import { useCanvasKeyboard } from './useCanvasKeyboard';

function CanvasInner() {
  const board = useBoardStore((state) => state.board);
  const notice = useBoardStore((state) => state.notice);
  const noticeTone = useBoardStore((state) => state.noticeTone);
  const selectedNodeIds = useBoardStore((state) => state.selectedNodeIds);
  const selectedIsGroup = useBoardStore((state) => {
    const id = state.selectedNodeId;
    return Boolean(id && state.board?.nodes[id]?.type === 'group');
  });
  const canUndo = useBoardStore((state) => state.past.length > 0);
  const canRedo = useBoardStore((state) => state.future.length > 0);
  const { screenToFlowPosition, getZoom } = useReactFlow();
  const wrapper = useRef<HTMLDivElement>(null);

  const staleNodeIds = useStaleNodeIds();
  const requestRunBatch = useRunController((state) => state.requestRunBatch);
  const [openGroup, setOpenGroup] = useState<string>();
  // measured 变了要重建 userNode（minimap 依赖它算包围盒），所以订阅一下。
  const [measuredTick, bumpMeasured] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeMeasured(bumpMeasured), []);
  // 连线也要能点选后按退格删除。
  // React Flow 的删除键被 deleteKeyCode={null} 关掉了（改由下面的全局
  // keydown 统一处理），所以选中态得自己记一份。
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<ReadonlySet<string>>(() => new Set());
  // 节点右键菜单：产物收进资产库、定位到资产库都从这里触发。
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: string }>();
  const { dropActive, onDrop, applyImportedImage, pasteSession } = useCanvasDrop({ screenToFlowPosition, wrapper });
  const nodes = useMemo(
    () => (board ? toFlowNodes(board, selectedNodeIds, staleNodeIds) : []),
    [board, selectedNodeIds, staleNodeIds, measuredTick],
  );
  const edges = useMemo(
    () => (board ? toFlowEdges(board, selectedEdgeIds) : []),
    [board, selectedEdgeIds],
  );
  const dangling = board ? danglingEdgeCount(board) : 0;

  // 切换画布（项目/版本）时旧的连线 id 全部失效，清掉免得误删新画布的边。
  useEffect(() => {
    setSelectedEdgeIds(new Set());
  }, [board?.id]);

  useEffect(() => {
    void useRunStore.getState().load(board?.id);
  }, [board?.id]);

  const groupSelection = useCallback(() => {
    const store = useBoardStore.getState();
    if (!store.board || store.selectedNodeIds.length < 2) return;
    const zoom = getZoom() || 1;
    const sizes: Record<string, { width: number; height: number }> = {};
    for (const nodeId of store.selectedNodeIds) {
      const element = wrapper.current?.querySelector(`.react-flow__node[data-id="${nodeId}"]`);
      if (!element) continue;
      const rect = element.getBoundingClientRect();
      sizes[nodeId] = { width: rect.width / zoom, height: rect.height / zoom };
    }
    store.apply({
      type: 'group',
      groupId: newId('node'),
      childIds: store.selectedNodeIds,
      label: '新分组',
      sizes,
    });
    store.selectMany([]);
  }, [getZoom]);

  const ungroupSelection = useCallback(() => {
    const store = useBoardStore.getState();
    const groupId = store.selectedNodeId;
    if (!groupId || store.board?.nodes[groupId]?.type !== 'group') return;
    store.apply({ type: 'ungroup', groupId });
    store.selectMany([]);
  }, []);

  useCanvasKeyboard({
    groupSelection, ungroupSelection, applyImportedImage,
    selectedEdgeIds, setSelectedEdgeIds, setOpenGroup, pasteSession,
  });

  /**
   * 一键整理：按依赖分列，同列自上而下排。
   *
   * 用 applyMany 一次提交，所以撤销一次就能回到整理前 ——
   * 整理动的是整张画布，逐个撤销要点几十次。
   */
  const arrangeCanvas = useCallback(() => {
    const store = useBoardStore.getState();
    const board = store.board;
    if (!board) return;
    const placements = layoutBoard(board, measuredSizes());
    if (!placements.length) return;
    store.applyMany(placements.map((item) => ({
      type: 'moveNode' as const,
      nodeId: item.nodeId,
      position: item.position,
    })));
    store.notify('已按依赖重新排布', 'success');
  }, []);

  /**
   * 清掉断开的引用。
   *
   * 删节点时连线是故意保留的（好让用户重新连回去），但有一端节点没了的边
   * 永远连不回去：它们画不出来、也点不中，只能靠这里一次性清掉。
   * 这一步是可撤销的：走的是正常的 apply 命令，撤销能把边原样恢复；
   * 但按钮就摆在工具栏上，误点一次就是整片删除，所以先弹确认框。
   */
  const pruneDangling = useCallback(async () => {
    const board = useBoardStore.getState().board;
    if (!board) return;
    const count = danglingEdgeIds(board).length;
    if (!count) return;
    const confirmed = await confirmAction({
      title: '清理断开的引用',
      message: `删掉 ${count} 条已断开的连线？`,
      detail: '这些连线至少有一端的节点已被删除，画不出来、也无法重新连接。清理后仍可用撤销恢复。',
      confirmText: '清理',
    });
    if (!confirmed) return;
    useBoardStore.getState().apply({ type: 'pruneDanglingEdges' });
    useBoardStore.getState().notify(`已清理 ${count} 条断开的引用`, 'success');
  }, []);

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    for (const change of changes) {
      if (change.type === 'position' && change.position) {
        useBoardStore.getState().apply({ type: 'moveNode', nodeId: change.id, position: change.position }, { history: false });
      } else if (change.type === 'remove') {
        useBoardStore.getState().apply({ type: 'removeNode', nodeId: change.id });
      }
    }
    const selects = changes.filter((change) => change.type === 'select');
    if (selects.length) {
      const next = new Set(useBoardStore.getState().selectedNodeIds);
      for (const change of selects) {
        if (change.type !== 'select') continue;
        if (change.selected) next.add(change.id); else next.delete(change.id);
      }
      useBoardStore.getState().selectMany([...next]);
    }
  }, []);

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    for (const change of changes) {
      if (change.type === 'remove') {
        useBoardStore.getState().apply({ type: 'disconnect', edgeId: change.id });
      }
    }
    // 只处理与选中/删除相关的变化，拖动连线的临时状态不碰。
    if (!changes.some((change) => change.type === 'select' || change.type === 'remove')) return;
    setSelectedEdgeIds((prev) => {
      const next = new Set(prev);
      for (const change of changes) {
        if (change.type === 'select') {
          if (change.selected) next.add(change.id); else next.delete(change.id);
        } else if (change.type === 'remove') {
          next.delete(change.id);
        }
      }
      return next;
    });
  }, []);

  const onConnect = useCallback((connection: Connection) => {
    const store = useBoardStore.getState();
    const doc = store.board;
    if (!doc || !connection.source || !connection.target || !connection.sourceHandle || !connection.targetHandle) return;
    // 端口被视频节点的模式藏住时，先看能不能靠切模式接上：
    // 用户从出图节点拖到「参考图」，意图就是要用这张图当参考，
    // 模式应该跟着连线走，而不是回一句「不接受这个端口」。
    const decision = decideConnection(doc, connection.source, connection.sourceHandle, connection.target, connection.targetHandle);
    if (decision.action === 'reject') {
      store.notify(decision.message);
      return;
    }
    if (decision.action === 'switchMode') {
      // 切模式与连线是一条命令：一次撤销就回到拖线之前。
      store.apply({ type: 'connectWithMode', targetId: connection.target, mode: decision.mode, edge: decision.edge });
      store.notify(decision.message, 'success');
      return;
    }
    store.apply({ type: 'connect', edge: decision.edge });
  }, []);

  /**
   * 新增节点的落点。
   *
   * 之前工具栏加节点固定落在视口中心偏左一点，连点三次就是三张完全重叠的卡片，
   * 什么也看不见。现在按「期望点附近第一个空位」来放。
   */
  function addAtCenter(type: string) {
    const rect = wrapper.current?.getBoundingClientRect();
    const center = rect
      ? screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
      : { x: 80, y: 80 };
    const doc = useBoardStore.getState().board;
    const spot = doc
      ? placeNewNode({ doc, sizes: measuredSizes(), preferred: center })
      : { x: center.x - 132, y: center.y - 100 };
    const node = createNode(type, spot);
    useBoardStore.getState().apply({ type: 'addNode', node });
    useBoardStore.getState().select(node.id);
  }

  /**
   * 拖文件进画布。
   *
   * 对标 ComfyUI 的 Load Image 与 TapCanvas 的拖图导入：
   * - 落在空白处 → 按文件类型新建对应的素材节点（图片 / 视频 / 音频）；
   * - 落在某个节点上 → 直接接进它同类型的输入端口（参考图 / 参考视频 / 参考音频）；
   * - 落在同类素材节点上 → 换成新素材。
   *
   * 桌面 webview 里 HTML5 拖放被 Tauri 接管了，拿不到 File 对象，
   * 只能由系统拖放事件给出路径，再按路径导入成项目素材。
   */

  useEffect(() => {
    if (!openGroup) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.canvas-tool-group')) return;
      setOpenGroup(undefined);
    }
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [openGroup]);

  /**
   * 悬停展开分组菜单。
   *
   * 原来要点一下才展开，鼠标要来回跑两趟；现在移入即开、移出即收。
   * 关闭有一点延迟：菜单浮在按钮下方，中间那几像素的空隙如果立刻关，
   * 鼠标往下移的过程中菜单就消失了。
   */
  const closeTimer = useRef<number>();
  const openMenu = useCallback((groupId: string) => {
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = undefined;
    }
    setOpenGroup(groupId);
  }, []);
  const closeMenu = useCallback(() => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpenGroup(undefined), 180);
  }, []);
  useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => useBoardStore.getState().notify(undefined), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!board) return <div className="studio-empty-canvas">正在加载画布…</div>;

  return (
    <div className="studio-canvas" ref={wrapper}>
      <div className="canvas-toolbar" role="toolbar" aria-label="添加节点">
        <span className="canvas-toolbar-label">添加</span>
        {NODE_GROUPS.map((group) => (
          <div
            className="canvas-tool-group"
            key={group.id}
            onMouseEnter={() => openMenu(group.id)}
            onMouseLeave={closeMenu}
          >
            <button
              type="button"
              className="canvas-tool canvas-tool-menu"
              aria-haspopup="menu"
              aria-expanded={openGroup === group.id}
              onClick={() => openMenu(group.id)}
            >
              {group.label} <ChevronDown size={11} />
            </button>
            {/*
              菜单常驻 DOM，用 class 控制显隐：收起时才能播退出动画，
              条件渲染会直接卸载节点，动画来不及播。
            */}
            <div className={`canvas-tool-menu-pop${openGroup === group.id ? ' is-open' : ''}`} role="menu">
              {group.types.map((type) => {
                const def = getNodeDefinition(type);
                return (
                  <button
                    key={type}
                    type="button"
                    role="menuitem"
                    className="canvas-tool"
                    // 名字只说类别，悬停必须告诉用户「跑完会拿到手什么」。
                    title={def ? `${def.title}｜产物：${def.product}` : type}
                    onClick={() => { addAtCenter(type); closeMenu(); }}
                  >
                    {def?.title ?? type}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <span className="canvas-toolbar-sep" />
        <button className="canvas-tool" onClick={groupSelection} disabled={selectedNodeIds.length < 2}>编组</button>
        <button className="canvas-tool" onClick={ungroupSelection} disabled={!selectedIsGroup}>解组</button>
        <button className="canvas-tool" title="按依赖关系重新排布节点" onClick={arrangeCanvas}>整理</button>
        <span className="canvas-toolbar-sep" />
        <button
          className="canvas-tool"
          title="重跑所有结果已过期的节点"
          disabled={!staleNodeIds.size}
          onClick={() => { void requestRunBatch([...staleNodeIds]); }}
        >
          重跑过期（{staleNodeIds.size}）
        </button>
        <span className="canvas-toolbar-spacer" />
        <button className="canvas-tool" onClick={() => useBoardStore.getState().undo()} disabled={!canUndo}>撤销</button>
        <button className="canvas-tool" onClick={() => useBoardStore.getState().redo()} disabled={!canRedo}>重做</button>
        {dangling > 0 && (
          <button
            type="button"
            className="canvas-warning canvas-warning-action"
            title="删掉已断开的连线（可撤销）"
            onClick={() => { void pruneDangling(); }}
          >
            {dangling} 条断开的引用 · 清理
          </button>
        )}
      </div>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        defaultViewport={board.viewport}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDragStart={() => useBoardStore.getState().beginGesture()}
        onNodeDragStop={() => useBoardStore.getState().endGesture()}
        onNodeContextMenu={(event, node) => {
          // 右键是节点操作入口：把产物收进资产库、在资产库里定位都靠它。
          event.preventDefault();
          useBoardStore.getState().select(node.id);
          setContextMenu({ x: event.clientX, y: event.clientY, nodeId: node.id });
        }}
        onDrop={onDrop}
        onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }}
        onMoveEnd={(_, viewport) => {
          const current = useBoardStore.getState().board;
          if (!current) return;
          if (current.viewport.x === viewport.x && current.viewport.y === viewport.y && current.viewport.zoom === viewport.zoom) return;
          useBoardStore.getState().apply({ type: 'setViewport', viewport }, { history: false });
        }}
        onlyRenderVisibleElements
        selectionOnDrag
        panOnScroll
        deleteKeyCode={null}
        fitView={false}
        minZoom={0.12}
        maxZoom={2.5}
        nodeDragThreshold={0}
        elevateNodesOnSelect={false}
      >
        <Background color="#dfe2e6" gap={24} size={1} />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable nodeColor={(node) => nodeColor(node.type ?? '')} maskColor="rgba(242, 243, 245, 0.72)" />
        <MeasuredSync />
      </ReactFlow>
      {!nodes.length && (
        <div className="canvas-empty">
          <b>空白画布</b>
          <span>从上方「添加」开始，或用拖拽把节点放到任意位置。</span>
          <span>文本 → 图片 → 视频，连起来就是一条可执行链路。</span>
        </div>
      )}
      {dropActive && (
        <div className="canvas-drop-hint" role="status">
          <b>松手加入图片素材</b>
          <span>落在空白处新建节点，落在图片 / 视频节点上直接接进它的参考图端口</span>
        </div>
      )}
      {notice && <div className={`canvas-notice${noticeTone === 'success' ? ' is-success' : ''}`} role="status">{notice}</div>}
      {contextMenu && (
        <NodeContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          nodeId={contextMenu.nodeId}
          onClose={() => setContextMenu(undefined)}
        />
      )}
    </div>
  );
}

export function CanvasView() {
  return (
    <ReactFlowProvider>
      <CanvasInner />
    </ReactFlowProvider>
  );
}

