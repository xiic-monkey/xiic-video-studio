import { useEffect, useMemo, useState } from 'react';
import { FileAudio, FileText, Film, Image as ImageIcon, Search, Upload, X } from 'lucide-react';
import { assetThumbUrl, assetUsage, deleteProjectAsset, destroyAsset, importMedia, type AssetUsage } from '../services/tauri';
import { createNode, getNodeDefinition, sourceNodeType } from '../domain/nodes/definitions';
import { placeNewNode } from '../domain/graph/placement';
import { measuredSizes } from '../canvas/mapping';
import { useBoardStore } from '../stores/boardStore';
import { useAssetStore } from '../stores/assetStore';
import { useAssetLibraryStore } from '../stores/assetLibraryStore';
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
 * 引用情况的一句话说明。
 *
 * 用户最关心的是「我删了会不会弄坏节点」：
 * 画布上有人在用就是不能删的信号，只是历史记录里还留着就只是历史。
 */
function usageLabel(usage?: AssetUsage): string {
  if (!usage) return '正在读取引用情况…';
  if (usage.boardReferences > 0) return `画布上有 ${usage.boardReferences} 处在用它`;
  if (usage.references > 0) return '没有节点在用，历史运行记录里还留着它';
  return '没有被引用';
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
  const focusAssetId = useAssetLibraryStore((state) => state.focusAssetId);
  const clearFocus = useAssetLibraryStore((state) => state.clearFocus);
  const [kind, setKind] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [groupByNode, setGroupByNode] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [usage, setUsage] = useState<AssetUsage>();

  // 组件被单独使用（不是走左栏入口）时也要能自己把数据拉起来。
  useEffect(() => {
    if (projectId && storedProjectId !== projectId) void load(projectId);
  }, [projectId, storedProjectId, load]);

  // 抽屉每次打开都重新拉一遍：生成产物是实时发生的，
  // 只在切项目时加载的话，跑完一轮素材还是老样子。
  useEffect(() => {
    if (!projectId) return;
    void refresh();
  }, [projectId, refresh]);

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
    // 键带上项目 id：切项目后会按新项目重新请求；空串也算「已请求」，不会无限重试。
    const missing = visible
      .filter((item) => item.kind === 'image' && !Object.hasOwn(thumbnails, `${projectId ?? ''}:${item.id}`))
      .slice(0, 24);
    if (!missing.length) return;
    void Promise.all(missing.map(async (item) => {
      const key = `${projectId ?? ''}:${item.id}`;
      if (!projectId) return [key, ''] as const;
      const url = await assetThumbUrl(projectId, item.id);
      return [key, url] as const;
    })).then((entries) => {
      if (alive) setThumbnails((items) => ({ ...items, ...Object.fromEntries(entries) }));
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [visible, thumbnails, projectId]);

  const selected = assets.find((item) => item.id === selectedId);
  // 素材节点分三种：图片 / 视频 / 音频。文本与数据没有对应节点。
  const selectedKind = selected && (selected.kind === 'image' || selected.kind === 'video' || selected.kind === 'audio')
    ? selected.kind
    : undefined;

  // 引用情况随选中项变化：决定「彻底删除文件」能不能做、要不要提醒用户。
  useEffect(() => {
    if (!selectedId || !projectId) {
      setUsage(undefined);
      return;
    }
    let alive = true;
    void assetUsage(projectId, selectedId)
      .then((value) => { if (alive) setUsage(value); })
      .catch(() => { if (alive) setUsage(undefined); });
    return () => { alive = false; };
  }, [selectedId, projectId]);

  // 节点右键「在资产库中查看」：定位到那一条并选中。
  useEffect(() => {
    if (!focusAssetId) return;
    const index = assets.findIndex((item) => item.id === focusAssetId);
    if (index < 0) return;
    setSelectedId(focusAssetId);
    setKind('');
    setQuery('');
    // 目标可能还在「显示更多」之外：把上限提到它前面，否则选中了却看不见。
    setLimit((value) => Math.max(value, index + 1));
    // 定位是一次性的：应用后清掉，之后资产列表刷新不再重置选中与筛选。
    clearFocus();
  }, [focusAssetId, assets, clearFocus]);

  function addSelectedToCanvas() {
    if (!selected || !selectedKind) return;
    const boardState = useBoardStore.getState();
    const board = boardState.board;
    if (!board) return;
    // 原来固定落在 {120,120}，加几个素材就全压在一处。
    // 现在追加到画板内容右侧：用户不一定看得见画布，落在自己能看到的地方更重要。
    const sourceNode = createNode(sourceNodeType(selectedKind), placeNewNode({ doc: board, sizes: measuredSizes() }), {
      assetId: selected.id,
      kind: selectedKind,
      displayName: selected.provenance.displayName ?? selected.id,
    });
    boardState.apply({ type: 'addNode', node: sourceNode });
    boardState.select(sourceNode.id);
    boardState.notify('已添加到画布', 'success');
  }

  /**
   * 从资产库移除：只是把这条从库里摘掉。
   *
   * 素材本体（磁盘文件）与节点、运行记录都不动：节点照旧能用它，
   * 之后还能从节点右键「保存到资产库」收回来。所以这一步永远允许。
   */
  async function removeSelected() {
    if (!selected || !projectId) return;
    const confirmed = await confirmAction({
      title: '从资产库移除',
      message: `确定从资产库移除「${selected.provenance.displayName ?? selected.id}」？`,
      detail: '只是从库里摘掉这一条：节点和历史运行记录仍可继续使用它，磁盘文件也保留。之后可以从节点右键「保存到资产库」收回来。',
      tone: 'default',
      confirmText: '从资产库移除',
    });
    if (!confirmed) return;
    try {
      await deleteProjectAsset(projectId, selected.id);
      removeLocal(selected.id);
      setSelectedId(undefined);
      setUsage(undefined);
      setMessage({ ok: true, text: '已从资产库移除，节点不受影响' });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
    }
  }

  /**
   * 彻底删除文件：清掉磁盘文件与所有关联。
   *
   * 和「从资产库移除」是两回事：这个动作会动磁盘，被画布或运行记录引用时
   * 后端直接拒绝——所以只在用户明确要删文件时才走这条。
   */
  async function destroySelected() {
    if (!selected || !projectId) return;
    const confirmed = await confirmAction({
      title: '彻底删除文件',
      message: `永久删除「${selected.provenance.displayName ?? selected.id}」的文件？`,
      detail: '会删除磁盘上的素材文件与素材记录，节点和历史运行记录会失去它，此操作不可恢复。被画布、运行记录引用或被别的项目共用时会拒绝删除——那种情况请改用「从资产库移除」。',
      tone: 'danger',
      confirmText: '彻底删除文件',
    });
    if (!confirmed) return;
    try {
      await destroyAsset(projectId, selected.id);
      removeLocal(selected.id);
      setSelectedId(undefined);
      setUsage(undefined);
      setMessage({ ok: true, text: '素材文件已彻底删除' });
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
    const thumbnail = thumbnails[`${projectId ?? ''}:${item.id}`];
    return (
      <button
        key={item.id}
        type="button"
        className={`asset-card ${item.id === selectedId ? 'active' : ''}`}
        title={item.provenance.displayName ?? item.id}
        onClick={() => setSelectedId(item.id === selectedId ? undefined : item.id)}
      >
        {item.kind === 'image' && thumbnail
          ? <img src={thumbnail} alt="" />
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
      <p className="asset-library-note">
        生成过的产物会自动进入这里。移除只影响这条收录，节点照旧能用；也可在节点右键「保存到资产库」收回。
      </p>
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
          <span className="asset-usage">{usageLabel(usage)}</span>
          <div className="asset-detail-actions">
            {selectedKind && (
              <button type="button" className="studio-button secondary" onClick={addSelectedToCanvas}>添加到画布</button>
            )}
            <button type="button" className="studio-button secondary" onClick={() => void removeSelected()}>从资产库移除</button>
            <button type="button" className="studio-button danger" onClick={() => void destroySelected()}>彻底删除文件</button>
          </div>
          <p className="asset-detail-hint">
            「从资产库移除」只摘掉这一条收录：节点照旧能用它，文件也留着，之后可从节点右键「保存到资产库」收回。
          </p>
        </div>
      )}
    </section>
  );
}
