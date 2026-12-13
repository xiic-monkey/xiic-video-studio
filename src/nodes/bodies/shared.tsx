import type { AssetRef, BoardNode, RunRecord } from '../../domain/types';
import { modeLabel, outputAssetId, statusOf, summarizeNode } from '../summary';
import { useAssetUrl } from '../useAssetUrl';

export interface BodyProps {
  node: BoardNode;
  run?: RunRecord;
}

export function Meta({ items }: { items: Array<string | undefined | false> }) {
  const visible = items.filter(Boolean) as string[];
  if (!visible.length) return null;
  return (
    <div className="flow-meta">
      {visible.map((item, index) => <span key={`${item}-${index}`}>{item}</span>)}
    </div>
  );
}



/** 截断长文本，用于元信息里的一句话摘要（元信息是等宽小字，不能太长）。 */
export function brief(value: unknown, max = 14): string | undefined {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return undefined;
  return text.length > max ? `${text.slice(0, max)}…` : text;
}


/**
 * 图片产物型业务节点的通用骨架。
 *
 * 这些节点（角色/分镜/表情/变体/转面/机位/推演/改图/重绘）产出的都是一张图，
 * 差别只在版式参数，所以共用「缩略图 + 提示词摘要 + 版式元信息」三段结构。
 */
export function ArtifactBody({ node, run, emptyText, meta }: {
  node: BoardNode;
  run?: RunRecord;
  emptyText: string;
  meta: Array<string | undefined | false>;
}) {
  const url = useAssetUrl(outputAssetId(run));
  return (
    <div className="flow-body">
      {url
        ? <img className="flow-media flow-media-image" src={url} alt="" draggable={false} />
        : <div className="flow-media flow-media-empty"><span>{emptyText}</span></div>}
      <p className="flow-quote">{summarizeNode(node)}</p>
      <Meta items={[
        ...meta,
        run?.status === 'running' ? `${statusOf(run).label}…` : undefined,
      ]} />
    </div>
  );
}
