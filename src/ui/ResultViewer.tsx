import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { RunRecord } from '../domain/types';
import type { CandidateKind } from '../inspector/model';
import { useAssetUrl } from '../nodes/useAssetUrl';
import { useTextAsset } from '../nodes/useTextAsset';
import { Dialog } from './Dialog';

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
function ViewerItem({ assetId, kind }: { assetId: string; kind: CandidateKind }) {
  const url = useAssetUrl(kind === 'text' ? undefined : assetId);
  const text = useTextAsset(kind === 'text' ? assetId : undefined);

  if (kind === 'text') {
    return <pre className="result-viewer-text">{text || '（空文本）'}</pre>;
  }
  if (kind === 'video') {
    return url
      ? <video className="result-viewer-media" src={url} controls playsInline />
      : <p className="result-viewer-note">视频加载中…</p>;
  }
  if (kind === 'audio') {
    return url
      ? <audio className="result-viewer-audio" src={url} controls />
      : <p className="result-viewer-note">音频加载中…</p>;
  }
  return url
    ? <img className="result-viewer-media" src={url} alt="运行结果" draggable={false} />
    : <p className="result-viewer-note">图片加载中…</p>;
}

/**
 * 运行结果查看器：节点卡片上的「N 个结果」和检查器里的文本候选共用，
 * 文本内容不截断，可逐项切换。
 */
export function ResultViewer({ open, run, kind, initialIndex = 0, onClose }: ResultViewerProps) {
  const ids = run.outputAssetIds;
  const [index, setIndex] = useState(initialIndex);

  // 每次打开都从传入位置开始，避免关掉再开还停在上次那一项。
  useEffect(() => {
    if (!open) return;
    setIndex(Math.min(Math.max(initialIndex, 0), Math.max(ids.length - 1, 0)));
  }, [open, initialIndex, ids.length]);

  const current = ids[index];

  return (
    <Dialog open={open} onClose={onClose} label="查看运行结果" className="result-viewer">
      <header className="result-viewer-head">
        <b>运行结果</b>
        <span className="result-viewer-count">{ids.length ? `${index + 1} / ${ids.length}` : '无产物'}</span>
        <button type="button" className="result-viewer-close" onClick={onClose} aria-label="关闭">
          <X size={14} />
        </button>
      </header>
      <div className="result-viewer-stage">
        {current
          ? <ViewerItem key={current} assetId={current} kind={kind} />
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
