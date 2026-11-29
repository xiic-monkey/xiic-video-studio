import { useEffect, useMemo, useState } from 'react';
import { FileAudio, FileText, Film, Image as ImageIcon, Search, Upload, X } from 'lucide-react';
import { assetThumbUrl, deleteProjectAsset, destroyAsset, importMedia } from '../services/tauri';
import { createNode, getNodeDefinition, sourceNodeType } from '../domain/nodes/definitions';
import { useBoardStore } from '../stores/boardStore';
import { useAssetStore } from '../stores/assetStore';
import { confirmAction } from '../ui/confirmStore';
import type { AssetRef, BoardDoc } from '../domain/types';

const KIND_LABEL: Record<string, string> = {
  image: '图片',
  video: '视频',
  audio: '音频',
  text: '文本',
  json: '数据',
};

const KINDS = ['', 'image', 'video', 'audio', 'text'];

/** 资产库一次最多渲染多少个卡片。超出部分用「加载更多」逐批展开。 */
const PAGE_SIZE = 60;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

interface AssetLibraryProps {
  projectId?: string;
  /** 抽屉形态下由外层提供关闭按钮。 */
  onClose?: () => void;
}

/** 按节点分组时的一组：同一个来源节点的全部产物。 */
interface AssetGroup {
  key: string;
  /** 节点类型标题（三视图 / 九宫格……），查不到时「未知来源」。 */
  typeLabel: string;
  /** 节点尾号，方便区分同类型的多个节点实例。 */
  nodeTail: string;
  assets: AssetRef[];
  /** 组内最新产出的时间，用于组排序。 */
  latest: string;
}

/**
 * 解析资产的来源节点类型：优先 provenance 里落库的 nodeType，
 * 旧资产回退到当前画布上的同 ID 节点，都没有就是「未知来源」。
 */
function nodeTypeOf(asset: AssetRef, board: BoardDoc | null): string {
  if (asset.provenance.nodeType) return asset.provenance.nodeType;
  const nodeId = asset.provenance.nodeId;
  if (nodeId && board?.nodes[nodeId]) return board.nodes[nodeId].type;
  return '';
}

/**
 * 资产库：生成出来与导入的素材按类型集中管理。
 *
 * 数据来自 assetStore，左栏入口的计数与这里的网格是同一份数据。
 */
export function AssetLibrary({ projectId, onClose }: AssetLibraryProps) {
  const assets = useAssetStore((state) => state.assets);
  const storedProjectId = useAssetStore((state) => state.projectId);
  const load = useAssetStore((state) => state.load);
  const refresh = useAssetStore((state) => state.refresh);
  const removeLocal = useAssetStore((state) => state.remove);
  const board = useBoardStore((state) => state.board);
  const [kind, setKind] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [groupByNode, setGroupByNode] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();

  // 组件被单独使用（不是走左栏入口）时也要能自己把数据拉起来。
  useEffect(() => {
    if (projectId && storedProjectId !== projectId) void load(projectId);
  }, [projectId, storedProjectId, load]);

  async function importFiles() {
    if (!projectId || importing) return;
    setImporting(true);
    setMessage(undefined);
    try {
      const task = await importMedia(projectId);
      if (task) {
        await refresh();
        setMessage({ ok: task.status === 'succeeded', text: task.status === 'succeeded' ? '素材已导入' : '没有可导入的素材' });
      }
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setImporting(false);
    }
  }

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return assets.filter((item) => {
      if (kind && item.kind !== kind) return false;
      if (!keyword) return true;
      const name = item.provenance.displayName ?? '';
      return name.toLowerCase().includes(keyword) || item.id.toLowerCase().includes(keyword);
    });
  }, [assets, kind, query]);

  // 按来源节点分组：组头是节点类型 + 尾号，组内保持时间倒序，组按最新产出排。
  const groups = useMemo<AssetGroup[]>(() => {
    const map = new Map<string, AssetGroup>();
    for (const item of visible) {
      const nodeId = item.provenance.nodeId;
      const key = nodeId ?? 'imported';
      const nodeType = nodeTypeOf(item, board);
      const typeLabel = nodeType
        ? getNodeDefinition(nodeType)?.title ?? nodeType
        : nodeId ? '未知来源' : '导入素材';
      const group = map.get(key) ?? {
        key,
        typeLabel,
        nodeTail: nodeId ? nodeId.slice(-6) : '',
        assets: [],
        latest: item.createdAt,
      };
      group.assets.push(item);
      if (item.createdAt > group.latest) group.latest = item.createdAt;
      map.set(key, group);
    }
    return [...map.values()].sort((left, right) => right.latest.localeCompare(left.latest));
  }, [visible, board]);

  // 换筛选条件时重置展开数量：否则「显示更多」会留下一半旧结果的偏移。
  useEffect(() => { setLimit(PAGE_SIZE); }, [kind, query]);

  useEffect(() => {
    let alive = true;
    const missing = visible
      .filter((item) => item.kind === 'image' && !thumbnails[item.id])
      .slice(0, 24);
    if (!missing.length) return;
    void Promise.all(missing.map(async (item) => {
      if (!projectId) return [item.id, ''] as const;
      const url = await assetThumbUrl(projectId, item.id);
      return [item.id, url] as const;
    })).then((entries) => {
      if (alive) setThumbnails((items) => ({ ...items, ...Object.fromEntries(entries) }));
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [visible, thumbnails]);

  const selected = assets.find((item) => item.id === selectedId);
  // 素材节点分三种：图片 / 视频 / 音频。文本与数据没有对应节点。
  const selectedKind = selected && (selected.kind === 'image' || selected.kind === 'video' || selected.kind === 'audio')
    ? selected.kind
    : undefined;
  function addSelectedToCanvas() {
    if (!selected || !selectedKind) return;
    const boardState = useBoardStore.getState();
    const board = boardState.board;
    if (!board) return;
    const sourceNode = createNode(sourceNodeType(selectedKind), { x: 120, y: 120 }, {
      assetId: selected.id,
      kind: selectedKind,
      displayName: selected.provenance.displayName ?? selected.id,
    });
    boardState.apply({ type: 'addNode', node: sourceNode });
    boardState.select(sourceNode.id);
    boardState.notify('已添加到画布', 'success');
  }

  async function removeSelected() {
    if (!selected || !projectId) return;
    const confirmed = await confirmAction({
      title: '移除素材',
      message: `确定从项目中移除「${selected.provenance.displayName ?? selected.id}」？`,
      detail: '素材文件仍保留在磁盘上，重新导入即可使用。',
      tone: 'danger',
      confirmText: '移除',
    });
    if (!confirmed) return;
    try {
      await deleteProjectAsset(projectId, selected.id);
      removeLocal(selected.id);
      setSelectedId(undefined);
      setMessage({ ok: true, text: '素材已从项目中移除' });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
    }
  }

  /** 彻底删除：清掉磁盘文件与所有关联；被引用时后端会拒绝。 */
  async function destroySelected() {
    if (!selected || !projectId) return;
    const confirmed = await confirmAction({
      title: '彻底删除素材',
      message: `永久删除「${selected.provenance.displayName ?? selected.id}」？`,
      detail: '将删除磁盘上的素材文件与全部关联，此操作不可恢复。被画布或运行记录引用时会拒绝删除。',
      tone: 'danger',
      confirmText: '彻底删除',
    });
    if (!confirmed) return;
    try {
      await destroyAsset(projectId, selected.id);
      removeLocal(selected.id);
      setSelectedId(undefined);
      setMessage({ ok: true, text: '素材已彻底删除' });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
    }
  }

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    assets.forEach((item) => map.set(item.kind, (map.get(item.kind) ?? 0) + 1));
    return map;
  }, [assets]);

  function renderCard(item: AssetRef) {
    return (
      <button
        key={item.id}
        type="button"
        className={`asset-card ${item.id === selectedId ? 'active' : ''}`}
        title={item.provenance.displayName ?? item.id}
        onClick={() => setSelectedId(item.id === selectedId ? undefined : item.id)}
      >
        {item.kind === 'image' && thumbnails[item.id]
          ? <img src={thumbnails[item.id]} alt="" />
          : (
            <span className="asset-icon">
              {item.kind === 'video' ? <Film size={14} />
                : item.kind === 'audio' ? <FileAudio size={14} />
                  : item.kind === 'text' || item.kind === 'json' ? <FileText size={14} />
                    : <ImageIcon size={14} />}
            </span>
          )}
      </button>
    );
  }

  return (
    <section className="asset-library">
      <header className="asset-library-head">
        <h2>资产库</h2>
        <span className="studio-badge">{assets.length}</span>
        {onClose && (
          <button type="button" className="studio-icon-button" title="关闭资产库" aria-label="关闭资产库" onClick={onClose}>
            <X size={15} />
          </button>
        )}
      </header>
      <button type="button" className="studio-button secondary" disabled={!projectId || importing} onClick={() => void importFiles()}>
        <Upload size={14} /> {importing ? '正在导入…' : '导入本地素材'}
      </button>
      <label className="asset-search-wrap">
        <Search size={12} />
        <input
          className="asset-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder="搜索素材名称或 ID"
          aria-label="搜索素材"
        />
      </label>
      {message && (
        <p className={`asset-library-message ${message.ok ? 'ok' : 'error'}`} role="status">{message.text}</p>
      )}
      <div className="asset-kinds">
        {KINDS.map((value) => (
          <button
            key={value || 'all'}
            type="button"
            className={kind === value ? 'active' : ''}
            onClick={() => setKind(value)}
          >
            {value ? KIND_LABEL[value] ?? value : '全部'}
            {value ? ` ${counts.get(value) ?? 0}` : ` ${assets.length}`}
          </button>
        ))}
      </div>
      <div className="asset-view-toggle">
        <button type="button" className={!groupByNode ? 'active' : ''} onClick={() => setGroupByNode(false)}>平铺</button>
        <button type="button" className={groupByNode ? 'active' : ''} onClick={() => setGroupByNode(true)}>按节点分组</button>
      </div>
      {groupByNode ? (
        <div className="asset-groups">
          {groups.map((group) => (
            <section key={group.key} className="asset-group">
              <header className="asset-group-head">
                <span className="asset-group-type">{group.typeLabel}</span>
                {group.nodeTail && <span className="asset-group-name">节点 …{group.nodeTail}</span>}
                <span className="asset-group-time">{new Date(group.latest).toLocaleDateString('zh-CN')}</span>
                <span className="studio-badge">{group.assets.length}</span>
              </header>
              <div className="asset-grid">{group.assets.map(renderCard)}</div>
            </section>
          ))}
          {!groups.length && <span className="studio-badge">暂无资产</span>}
        </div>
      ) : (
        <div className="asset-grid">
          {visible.slice(0, limit).map(renderCard)}
          {!visible.length && <span className="studio-badge">暂无资产</span>}
        </div>
      )}
      {!groupByNode && visible.length > limit && (
        <button type="button" className="studio-button secondary" onClick={() => setLimit((value) => value + PAGE_SIZE)}>
          显示更多（还有 {visible.length - limit} 个）
        </button>
      )}
      {selected && (
        <div className="asset-detail">
          <b>{KIND_LABEL[selected.kind] ?? selected.kind}</b>
          <span>{selected.provenance.displayName ?? selected.id.slice(0, 10)}</span>
          <span>{formatBytes(selected.bytes)} · {new Date(selected.createdAt).toLocaleString('zh-CN')}</span>
          {selected.width && selected.height && <span>{selected.width}×{selected.height}</span>}
          {typeof selected.provenance?.model === 'string' && <span>模型：{selected.provenance.model}</span>}
          {typeof selected.provenance?.nodeId === 'string' && <span>节点：{selected.provenance.nodeId.slice(-8)}</span>}
          <div className="asset-detail-actions">
            {selectedKind && (
              <button type="button" className="studio-button secondary" onClick={addSelectedToCanvas}>添加到画布</button>
            )}
            <button type="button" className="studio-button danger" onClick={() => void destroySelected()}>彻底删除</button>
            <button type="button" className="studio-button danger" onClick={() => void removeSelected()}>移除</button>
          </div>
        </div>
      )}
    </section>
  );
}
