import { useBoardStore } from '../../stores/boardStore';
import { layoutOf, resolveSheetSpec } from '../../domain/nodes/sheet';
import { modeLabel, outputAssetId, statusOf, summarizeNode } from '../summary';
import { useAssetUrl } from '../useAssetUrl';
import { Meta, brief, ArtifactBody, type BodyProps } from './shared';

/* ---------- 业务节点：局部枚举 → 中文 ---------- */

/** 角色三视图版式。 */
const LAYOUT_LABEL: Record<string, string> = {
  landscape: '横版', portrait: '竖版',
};

/** 角色三视图背景。 */
const BACKGROUND_LABEL: Record<string, string> = {
  white: '纯白', gray: '浅灰',
};

/** 宫格规格。 */
const GRID_LABEL: Record<string, string> = {
  '3x3': '3×3', '4x4': '4×4',
};

/** 分镜宫格格数。 */
const GRID_CELLS: Record<string, string> = {
  '3x3': '9 格', '4x4': '16 格',
};

/** 多机位机位数。 */
const COVERAGE_CELLS: Record<string, string> = {
  '3x3': '9 机位', '4x4': '16 机位',
};

/** 表情组。 */
const EXPRESSION_LABEL: Record<string, string> = {
  happy: '基础九种', dramatic: '戏剧九种', calm: '克制九种',
};

/** 造型变体类型。 */
const VARIANT_LABEL: Record<string, string> = {
  outfit: '服装', age: '年龄', battle: '战损', makeup: '妆造',
};

/** 关键帧节点。 */
const CONTINUITY_LABEL: Record<string, string> = {
  'before-after': '前3秒/当前/后3秒/收势', sequence: '前序/过程/后续/结果',
};


/** 角色三视图：产物缩略图 + 版式与背景。 */
export function CharacterBody({ node, run }: BodyProps) {
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无三视图"
      meta={[
        LAYOUT_LABEL[String(node.data.layout ?? '')],
        BACKGROUND_LABEL[String(node.data.background ?? '')],
      ]}
    />
  );
}


/** 表情九宫格：产物缩略图 + 表情组。 */
export function ExpressionBody({ node, run }: BodyProps) {
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无表情图"
      meta={[EXPRESSION_LABEL[String(node.data.variant ?? '')]]}
    />
  );
}


/** 造型变体：产物缩略图 + 变体类型、版式与变体要求。 */
export function VariantBody({ node, run }: BodyProps) {
  // 变体默认跟着上游三视图的画幅：卡片上要能看出这张稿是横版还是竖版，
  // 否则两张产物摆在一起看不出是不是同一套版式。
  const board = useBoardStore((state) => state.board);
  const spec = board ? resolveSheetSpec(board, node) : undefined;
  const layout = spec?.layout ?? layoutOf(node.data.layout);
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无变体图"
      meta={[
        VARIANT_LABEL[String(node.data.variant ?? '')],
        LAYOUT_LABEL[layout],
        brief(node.data.note),
      ]}
    />
  );
}


/** 360 转面：产物缩略图 + 方向数。 */
export function TurnaroundBody({ node, run }: BodyProps) {
  const steps = Number(node.data.steps ?? 0);
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无转面图"
      meta={[steps > 0 ? `${steps} 方向` : undefined]}
    />
  );
}


/** 场景多机位：产物缩略图 + 宫格与机位数。 */
export function CoverageBody({ node, run }: BodyProps) {
  const grid = String(node.data.grid ?? '');
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无机位图"
      meta={[GRID_LABEL[grid], COVERAGE_CELLS[grid]]}
    />
  );
}


/** 场景设定图版式。 */
const SCENE_LAYOUT_LABEL: Record<string, string> = {
  establish: '建立图', angles: '四视角', plan: '俯视布局',
};

/** 画幅。 */
const SIZE_LABEL: Record<string, string> = {
  '1536x1024': '横版', '1024x1536': '竖版', '1024x1024': '方图',
};

/** 场景设定图：产物缩略图 + 地点、版式、画幅与状态。 */
export function SceneBody({ node, run }: BodyProps) {
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无场景设定图"
      meta={[
        brief(node.data.locationName),
        SCENE_LAYOUT_LABEL[String(node.data.layout ?? '')],
        SIZE_LABEL[String(node.data.size ?? '')],
        brief(node.data.state),
      ]}
    />
  );
}


/**
 * 场景角色合成：产物缩略图 + 地点与画幅。
 *
 * 卡片上要能看出这张画面是「谁在哪个地方」——地点是这个节点的关键信息，
 * 画面要求本身已经由 summarizeNode 显示在缩略图下面。
 */
export function SceneCastBody({ node, run }: BodyProps) {
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无合成画面"
      meta={[
        brief(node.data.locationName),
        SIZE_LABEL[String(node.data.size ?? '')],
      ]}
    />
  );
}


/** 关键帧缩略图：每张关键帧单独取一次素材地址。 */
function KeyframeThumb({ assetId }: { assetId: string }) {
  const url = useAssetUrl(assetId);
  return url
    ? <img className="flow-media flow-media-image" src={url} alt="" draggable={false} />
    : <div className="flow-media flow-media-empty"><span>关键帧</span></div>;
}


/**
 * 时序关键帧：产物是 4 张独立的关键帧图，不是一张宫格。
 *
 * 卡片上要一眼看到四张——它们是可以分别接给视频节点的独立素材。
 */
export function KeyframeBody({ node, run }: BodyProps) {
  const ids = run?.status === 'succeeded' ? run.outputAssetIds : [];
  return (
    <div className="flow-body">
      {ids.length
        ? <div className="flow-keyframes">{ids.slice(0, 4).map((id) => <KeyframeThumb key={id} assetId={id} />)}</div>
        : <div className="flow-media flow-media-empty"><span>暂无关键帧</span></div>}
      <p className="flow-quote">{summarizeNode(node)}</p>
      <Meta items={[
        CONTINUITY_LABEL[String(node.data.variant ?? '')],
        ids.length ? `${ids.length} 张` : undefined,
      ]} />
    </div>
  );
}
