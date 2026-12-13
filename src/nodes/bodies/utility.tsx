import { useState, type ReactElement } from 'react';
import type { AssetRef, BoardNode, RunRecord } from '../../domain/types';
import { importMedia } from '../../services/tauri';
import { useAssetStore } from '../../stores/assetStore';
import { useBoardStore } from '../../stores/boardStore';
import { useStudioStore } from '../../stores/studioStore';
import { AssetPickerDialog } from '../../ui/AssetPickerDialog';
import { sourceNodeKindFor } from '../../domain/nodes/definitions';
import { modeLabel, outputAssetId, statusOf, summarizeNode } from '../summary';
import { useAssetUrl } from '../useAssetUrl';
import { Meta, type BodyProps } from './shared';


export function NoteBody({ node }: BodyProps) {
  return (
    <div className={`flow-body flow-note flow-note-${String(node.data.color ?? 'default')}`}>
      <p className="flow-quote">{summarizeNode(node, 140)}</p>
    </div>
  );
}


export function GroupBody({ node }: BodyProps) {
  return (
    <div className="flow-body flow-group-body">
      <p className="flow-title">{String(node.data.label ?? '').trim() || '分组'}</p>
      <Meta items={['框选节点后 Cmd/Ctrl+G 编组']} />
    </div>
  );
}


/**
 * 文本素材节点体：手写的常量文本。
 *
 * 不跑模型，写下的就是输出；正文直接显示在节点上，编辑在右侧面板。
 */
export function TextSourceBody({ node }: BodyProps) {
  const text = String(node.data.text ?? '').trim();
  const note = String(node.data.note ?? '').trim();
  return (
    <div className="flow-body">
      {text
        ? <p className="flow-quote flow-text-source">{text}</p>
        : <div className="flow-media flow-media-empty"><span>还没有文本</span></div>}
      <Meta items={[note || undefined]} />
    </div>
  );
}


/**
 * 素材节点体：图片 / 视频 / 音频共用。
 *
 * 只输出、不输入——和 ComfyUI 的 Load Image 一个角色：
 * 选一段素材（或从桌面拖进来），把它连给下游的参考端口。
 * 节点体上直接给两个入口，避免用户还要先去资产库翻。
 */
export function SourceBody({ node }: BodyProps) {
  const kind = (sourceNodeKindFor(node.type) ?? 'image') as 'image' | 'video' | 'audio';
  const assetId = String(node.data.assetId ?? '').trim();
  const name = String(node.data.displayName ?? '').trim();
  const url = useAssetUrl(assetId || undefined);
  const projectId = useStudioStore((state) => state.currentProjectId);
  const [picking, setPicking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string>();

  const label = kind === 'image' ? '图片' : kind === 'video' ? '视频' : '音频';

  function setAsset(asset: AssetRef) {
    useBoardStore.getState().apply({
      type: 'setNodeData',
      nodeId: node.id,
      patch: { assetId: asset.id, displayName: asset.provenance.displayName ?? asset.id },
    });
  }

  async function importLocal() {
    if (!projectId || importing) return;
    setImporting(true);
    setError(undefined);
    try {
      const task = await importMedia(projectId);
      const imported = Array.isArray(task?.payload?.importedAssetIds)
        ? (task.payload.importedAssetIds as string[])
        : [];
      if (!imported.length) return;
      const assets = useAssetStore.getState().assets;
      const asset = assets.find((item) => item.id === imported[0]);
      setAsset(asset ?? { id: imported[0], provenance: { projectId } } as AssetRef);
      await useAssetStore.getState().refresh();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : String(issue));
    } finally {
      setImporting(false);
    }
  }


  return (
    <div className="flow-body">
      {url
        ? (kind === 'image'
          ? <img className="flow-media flow-media-image" src={url} alt="" draggable={false} />
          : kind === 'video'
            ? <video className="flow-media" src={url} muted playsInline preload="metadata" />
            : <audio className="flow-audio nodrag" src={url} controls preload="metadata" />)
        : (
          <div className="flow-media flow-media-empty">
            <span>还没有{label}</span>
            <span className="inspector-note">把{label}拖到画布上，或在这里选一个</span>
          </div>
        )}
      <div className="flow-source-actions nodrag">
        <button type="button" className="studio-button secondary" onClick={() => setPicking(true)}>从资产库选</button>
        <button type="button" className="studio-button secondary" disabled={!projectId || importing} onClick={() => void importLocal()}>
          {importing ? '导入中…' : `导入本地${label}`}
        </button>
      </div>
      {error && <p className="inspector-note">{error}</p>}
      <Meta items={[name || undefined]} />
      <AssetPickerDialog
        open={picking}
        projectId={projectId}
        kind={kind}
        title={`选择${label}`}
        onClose={() => setPicking(false)}
        onPick={setAsset}
      />
    </div>
  );
}
