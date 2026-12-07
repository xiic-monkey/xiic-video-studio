import { useState, type ReactElement } from 'react';
import type { AssetRef, BoardNode, RunRecord } from '../domain/types';
import { importMedia } from '../services/tauri';
import { applyProductionChange, listProductionEntityPage } from '../services/tauri';
import { writeChapterScriptToLibrary } from '../domain/nodes/chapterScript';
import { parseCharacterProfile } from '../domain/nodes/characterProfile';
import { writeCharacterProfileToLibrary } from '../domain/nodes/characterLibrary';
import { parseLocationProfile } from '../domain/nodes/locationProfile';
import { writeLocationProfileToLibrary, writeLocationVariantToLibrary } from '../domain/nodes/locationLibrary';
import { parseShotBreakdown } from '../domain/nodes/shotBreakdown';
import { useAssetStore } from '../stores/assetStore';
import { useBoardStore } from '../stores/boardStore';
import { useStudioStore } from '../stores/studioStore';
import { AssetPickerDialog } from '../ui/AssetPickerDialog';
import { sourceNodeKindFor } from '../domain/nodes/definitions';
import { layoutOf, resolveSheetSpec } from '../domain/nodes/sheet';
import { DUB_ENHANCEMENT_OPTIONS, DUB_TARGET_LANGUAGES } from '../domain/providers/catalog';
import { modeLabel, outputAssetId, statusOf, summarizeNode } from './summary';
import { useAssetUrl } from './useAssetUrl';

interface BodyProps {
  node: BoardNode;
  run?: RunRecord;
}

function Meta({ items }: { items: Array<string | undefined | false> }) {
  const visible = items.filter(Boolean) as string[];
  if (!visible.length) return null;
  return (
    <div className="flow-meta">
      {visible.map((item, index) => <span key={`${item}-${index}`}>{item}</span>)}
    </div>
  );
}

export function TextBody({ node }: BodyProps) {
  return (
    <div className="flow-body">
      <p className="flow-quote">{summarizeNode(node)}</p>
      <Meta items={[modeLabel(node.data.mode)]} />
    </div>
  );
}

export function ImageBody({ node, run }: BodyProps) {
  const url = useAssetUrl(outputAssetId(run));
  return (
    <div className="flow-body">
      {url
        ? <img className="flow-media flow-media-image" src={url} alt="" draggable={false} />
        : <div className="flow-media flow-media-empty"><span>暂无图片</span></div>}
      <p className="flow-quote">{summarizeNode(node)}</p>
      <Meta items={[
        String(node.data.size ?? ''),
        `${Number(node.data.count ?? 1)} 张候选`,
        run?.status === 'running' ? `${statusOf(run).label}…` : undefined,
      ]} />
    </div>
  );
}

export function VideoBody({ node, run }: BodyProps) {
  const url = useAssetUrl(outputAssetId(run));
  return (
    <div className="flow-body">
      {url
        ? <video className="flow-media" src={url} muted playsInline preload="metadata" />
        : <div className="flow-media flow-media-empty"><span>暂无视频</span></div>}
      <p className="flow-quote">{summarizeNode(node)}</p>
      <Meta items={[
        modeLabel(node.data.mode),
        // 档位不是模式，但同样决定这一条片子是什么身份，一并显示。
        modeLabel(node.data.tier ?? 'final'),
        `${Number(node.data.duration ?? 0)}s`,
        String(node.data.resolution ?? ''),
        String(node.data.aspectRatio ?? ''),
      ]} />
    </div>
  );
}

/**
 * 画质增强节点：视频进视频出。
 *
 * 卡片上最该看见的是「目标规格」和「这是处理结果不是新生成」，
 * 所以不放提示词那套摘要，直接摆规格。
 */
export function UpscaleBody({ node, run }: BodyProps) {
  const url = useAssetUrl(outputAssetId(run));
  return (
    <div className="flow-body">
      {url
        ? <video className="flow-media" src={url} muted playsInline preload="metadata" />
        : <div className="flow-media flow-media-empty"><span>待增强</span></div>}
      <Meta items={[
        `目标 ${String(node.data.resolution ?? '')}`,
        node.data.fps ? `${Number(node.data.fps)}fps` : undefined,
        String(node.data.note ?? ''),
      ]} />
    </div>
  );
}

/**
 * 视频翻配节点：视频进视频出。
 *
 * 卡片上最该看见的是「翻成哪种语言」和「背景音压到哪一档」，
 * 所以不放提示词那套摘要，直接摆这两项。
 */
export function DubBody({ node, run }: BodyProps) {
  const url = useAssetUrl(outputAssetId(run));
  const language = DUB_TARGET_LANGUAGES.find((option) => option.value === String(node.data.targetLanguage ?? ''));
  const enhancement = DUB_ENHANCEMENT_OPTIONS.find((option) => option.value === String(node.data.dialogueEnhancement ?? ''));
  return (
    <div className="flow-body">
      {url
        ? <video className="flow-media" src={url} muted playsInline preload="metadata" />
        : <div className="flow-media flow-media-empty"><span>待翻配</span></div>}
      <Meta items={[
        language?.label ?? String(node.data.targetLanguage ?? ''),
        enhancement?.label ?? String(node.data.dialogueEnhancement ?? ''),
      ]} />
    </div>
  );
}

export function AudioBody({ node, run }: BodyProps) {
  const url = useAssetUrl(outputAssetId(run));
  const text = String(node.data.text ?? '');
  const bars = Array.from({ length: 28 }, (_, index) => {
    const code = text.charCodeAt(index % Math.max(text.length, 1)) || 58;
    return 18 + (code % 62);
  });
  return (
    <div className="flow-body">
      {url
        ? <audio className="flow-audio nodrag" src={url} controls preload="metadata" />
        : (
          // 这不是真实音频波形：没有产物时按文本字符码生成的示意条。
          // 标注清楚，免得被当成真实波形读。
          <div className="flow-wave">
            {bars.map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}
            <span className="flow-wave-note">示意</span>
          </div>
        )}
      <p className="flow-quote">{summarizeNode(node)}</p>
      <Meta items={[String(node.data.voice ?? ''), String(node.data.format ?? '').toUpperCase()]} />
    </div>
  );
}

export function ScriptBody({ node }: BodyProps) {
  const body = String(node.data.body ?? '');
  const lines = body.split(/\n+/).filter((line) => line.trim()).length;
  const beats = String(node.data.beats ?? '').split(/\n+/).filter((line) => line.trim()).length;
  const preview = body.replace(/\s+/g, ' ').trim();
  return (
    <div className="flow-body">
      <p className="flow-title">{String(node.data.title ?? '').trim() || '未命名剧本'}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '正文为空'}</p>
      <Meta items={[`${lines} 段`, beats ? `${beats} 个节拍` : undefined]} />
    </div>
  );
}

/**
 * 章节改编节点卡片。
 *
 * 除了显示标题与正文摘要，还给一个「写入剧本库」按钮：
 * 把改编结果存成生产线里的 script 实体，才接得上现有的拆镜草案与审批。
 */
export function ChapterScriptBody({ node }: BodyProps) {
  const projectId = useStudioStore((state) => state.currentProjectId);
  const apply = useBoardStore((state) => state.apply);
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState('');
  const body = String(node.data.body ?? '');
  const title = String(node.data.title ?? '').trim() || '未命名剧本';
  const lines = body.split(/\n+/).filter((line) => line.trim()).length;
  const preview = body.replace(/\s+/g, ' ').trim();
  const written = Boolean(String(node.data.scriptId ?? '').trim());

  async function writeToLibrary() {
    if (!projectId || writing) return;
    setWriting(true);
    setMessage('');
    try {
      const result = await writeChapterScriptToLibrary({
        listScripts: async (id) => listProductionEntityPage(id, 'script'),
        applyChange: applyProductionChange,
      }, projectId, node);
      if (!result.changed) {
        setMessage('剧本库里的这一集已经是最新内容');
        return;
      }
      // 记住写的是哪一个剧本：再写就更新它，不重复建。
      apply({ type: 'setNodeData', nodeId: node.id, patch: { scriptId: result.scriptId } }, { history: false });
      setMessage(result.created ? '已写入剧本库' : '已更新剧本库里的这一集');
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWriting(false);
    }
  }

  return (
    <div className="flow-body">
      <p className="flow-title">{title}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '还没有剧本：连上章节原文并运行一次'}</p>
      <Meta items={[lines ? `${lines} 行` : undefined, written ? '已写入剧本库' : undefined]} />
      <div className="flow-source-actions nodrag">
        <button
          type="button"
          className="studio-button secondary"
          disabled={!projectId || writing || !body.trim()}
          onClick={(event) => { event.stopPropagation(); void writeToLibrary(); }}
        >
          {writing ? '写入中…' : written ? '更新剧本库' : '写入剧本库'}
        </button>
      </div>
      {message && <p className="inspector-note">{message}</p>}
    </div>
  );
}

/**
 * 环境拆解节点卡片。
 *
 * 档案里可能有好几个地点，所以卡片显示地点数量；
 * 「写入主体库」把每个地点建成主体库里的一条地点主体（版本 v1）。
 */
export function LocationProfileBody({ node }: BodyProps) {
  const projectId = useStudioStore((state) => state.currentProjectId);
  const apply = useBoardStore((state) => state.apply);
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState('');
  const profile = String(node.data.profile ?? '').trim();
  const locations = parseLocationProfile(String(node.data.data ?? ''))?.locations ?? [];
  // 没写空间的地点写进主体库只是一个空壳，不写。
  const writable = locations.filter((location) => location.name.trim() && location.description.trim());
  const written = (node.data.written ?? {}) as Record<string, { id: string; descriptor: string }>;
  const writtenCount = Object.keys(written).length;
  const preview = profile.replace(/\s+/g, ' ').trim();

  async function writeToLibrary() {
    if (!projectId || writing) return;
    setWriting(true);
    setMessage('');
    try {
      const result = await writeLocationProfileToLibrary({
        listSubjects: async (id) => listProductionEntityPage(id, 'subject'),
        applyChange: applyProductionChange,
      }, projectId, writable, written);
      apply({
        type: 'setNodeData',
        nodeId: node.id,
        patch: { subjectIds: result.subjectIds, written: result.written },
      }, { history: false });
      if (!result.created && !result.updated) {
        setMessage(result.skipped ? '主体库里的这些地点已经是最新内容' : '没有可写入的地点：先补上地点描述');
        return;
      }
      const parts = [
        result.created ? `新建 ${result.created} 个地点` : '',
        result.updated ? `更新 ${result.updated} 个地点` : '',
      ].filter(Boolean);
      setMessage(`已写入主体库：${parts.join('，')}`);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWriting(false);
    }
  }

  return (
    <div className="flow-body">
      <p className="flow-title">{locations[0]?.name ?? '环境拆解'}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '还没有环境档案：连上章节原文并运行一次'}</p>
      <Meta items={[
        locations.length ? `${locations.length} 个地点` : undefined,
        writtenCount ? `已写入 ${writtenCount} 个地点` : undefined,
      ]} />
      <div className="flow-source-actions nodrag">
        <button
          type="button"
          className="studio-button secondary"
          disabled={!projectId || writing || !writable.length}
          onClick={(event) => { event.stopPropagation(); void writeToLibrary(); }}
        >
          {writing ? '写入中…' : writtenCount ? '更新主体库' : '写入主体库'}
        </button>
      </div>
      {message && <p className="inspector-note">{message}</p>}
    </div>
  );
}

/**
 * 环境变体节点卡片。
 *
 * 变体是同一个地点的新状态，写进主体库时是追加一个版本，
 * 所以按钮文案是「更新主体库」。
 */
export function LocationVariantBody({ node }: BodyProps) {
  const projectId = useStudioStore((state) => state.currentProjectId);
  const apply = useBoardStore((state) => state.apply);
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState('');
  const locationName = String(node.data.locationName ?? '').trim() || '未指定地点';
  const variant = String(node.data.variant ?? '').trim();
  const description = String(node.data.description ?? '').trim();
  const subjectId = String(node.data.subjectId ?? '').trim();
  const written = String(node.data.written ?? '').trim();
  const preview = description.replace(/\s+/g, ' ').trim();

  async function writeToLibrary() {
    if (!projectId || writing) return;
    setWriting(true);
    setMessage('');
    try {
      const result = await writeLocationVariantToLibrary({
        listSubjects: async (id) => listProductionEntityPage(id, 'subject'),
        applyChange: applyProductionChange,
      }, projectId, locationName, description, subjectId && written ? { id: subjectId, descriptor: written } : undefined);
      apply({
        type: 'setNodeData',
        nodeId: node.id,
        patch: { subjectId: result.subjectId, written: description },
      }, { history: false });
      setMessage(result.skipped ? '主体库里已经是这一版描述' : result.created ? '已在主体库新建这个地点' : '已给这个地点追加一个版本');
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWriting(false);
    }
  }

  return (
    <div className="flow-body">
      <p className="flow-title">{locationName}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '还没有变体描述：连上环境档案并运行一次'}</p>
      <Meta items={[variant || undefined, subjectId ? '已写入主体库' : undefined]} />
      <div className="flow-source-actions nodrag">
        <button
          type="button"
          className="studio-button secondary"
          disabled={!projectId || writing || !description.trim() || !locationName.trim()}
          onClick={(event) => { event.stopPropagation(); void writeToLibrary(); }}
        >
          {writing ? '写入中…' : subjectId ? '更新主体库' : '写入主体库'}
        </button>
      </div>
      {message && <p className="inspector-note">{message}</p>}
    </div>
  );
}

/**
 * 角色拆解节点卡片。
 *
 * 「写入主体库」把这份档案存成生产线里的一条角色主体（版本 v1）。
 * 角色不像地点那样能按名字归并 —— 同名的人可能不是一个人 ——
 * 所以匹配不上就新建一条主体，别把两个人的档案混成一条。
 */
export function CharacterProfileBody({ node }: BodyProps) {
  const projectId = useStudioStore((state) => state.currentProjectId);
  const apply = useBoardStore((state) => state.apply);
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState('');
  const name = String(node.data.characterName ?? '').trim() || '未指定角色';
  const source = String(node.data.sourceLabel ?? '').trim();
  const profile = String(node.data.profile ?? '').trim().replace(/\s+/g, ' ');
  const structured = parseCharacterProfile(String(node.data.data ?? ''));
  const written = (node.data.written ?? {}) as Record<string, { id: string; descriptor: string }>;
  const writtenCount = Object.keys(written).length;

  async function writeToLibrary() {
    if (!projectId || writing) return;
    setWriting(true);
    setMessage('');
    try {
      const result = await writeCharacterProfileToLibrary({
        listSubjects: async (id) => listProductionEntityPage(id, 'subject'),
        applyChange: applyProductionChange,
      }, projectId, {
        name: String(node.data.characterName ?? '').trim(),
        descriptor: String(node.data.profile ?? '').trim(),
        aliases: structured?.aliases ?? [],
      }, written);
      apply({
        type: 'setNodeData',
        nodeId: node.id,
        patch: { subjectId: result.subjectId, written: result.written },
      }, { history: false });
      if (result.skipped) { setMessage('主体库里的这个角色已经是最新内容'); return; }
      setMessage(result.created ? '已在主体库新建这个角色' : '已给这个角色追加一个版本');
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWriting(false);
    }
  }

  return (
    <div className="flow-body">
      <p className="flow-title">{name}</p>
      <p className="flow-quote">{profile ? (profile.length > 120 ? `${profile.slice(0, 120)}…` : profile) : '档案为空：连上原文并运行一次'}</p>
      <Meta items={[source || undefined, writtenCount ? '已写入主体库' : undefined]} />
      <div className="flow-source-actions nodrag">
        <button
          type="button"
          className="studio-button secondary"
          disabled={!projectId || writing || !profile}
          onClick={(event) => { event.stopPropagation(); void writeToLibrary(); }}
        >
          {writing ? '写入中…' : writtenCount ? '更新主体库' : '写入主体库'}
        </button>
      </div>
      {message && <p className="inspector-note">{message}</p>}
    </div>
  );
}

/**
 * AI 拆镜节点卡片。
 *
 * 卡片显示镜头数与总时长：这两个数是「能不能直接开拍」的判断依据，
 * 比显示原文摘要有用。
 */
export function ShotBreakdownBody({ node }: BodyProps) {
  const breakdown = parseShotBreakdown(String(node.data.data ?? ''));
  const shots = breakdown?.shots ?? [];
  const total = shots.reduce((sum, shot) => sum + shot.durationSeconds, 0);
  const preview = String(node.data.profile ?? '').replace(/\s+/g, ' ').trim();
  return (
    <div className="flow-body">
      <p className="flow-title">{shots.length ? `${shots.length} 个镜头` : 'AI 拆镜'}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '还没有分镜清单：连上原文并运行一次'}</p>
      <Meta items={[
        shots.length ? `${shots.length} 镜` : undefined,
        total ? `共 ${total} 秒` : undefined,
        String(node.data.sourceLabel ?? '').trim() || undefined,
      ]} />
    </div>
  );
}

/**
 * 镜头提示词组装节点卡片。
 *
 * 显示组装的是第几镜与总字数，让人一眼看出拿到的提示词对不对镜头。
 */
export function ShotPromptBody({ node }: BodyProps) {
  const index = Number(node.data.shotIndex ?? 0);
  const output = String(node.data.output ?? '').trim();
  const preview = output.replace(/\s+/g, ' ').trim();
  const chars = [...output].length;
  return (
    <div className="flow-body">
      <p className="flow-title">{index > 0 ? `第 ${index} 镜提示词` : '整集提示词'}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '还没有组装结果：连上镜头结构与档案并运行一次'}</p>
      <Meta items={[
        chars ? `${chars} 字` : undefined,
        String(node.data.negative ?? '').trim() ? '含负向约束' : undefined,
      ]} />
    </div>
  );
}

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

/** 剧情推演方向。 */
const CONTINUITY_LABEL: Record<string, string> = {
  'before-after': '前3秒/当前/后3秒', sequence: '前序/过程/后续/结果',
};

/** 截断长文本，用于元信息里的一句话摘要（元信息是等宽小字，不能太长）。 */
function brief(value: unknown, max = 14): string | undefined {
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
function ArtifactBody({ node, run, emptyText, meta }: {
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

/** 分镜九宫格：产物缩略图 + 宫格规格。 */
export function StoryboardBody({ node, run }: BodyProps) {
  const grid = String(node.data.grid ?? '');
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无分镜图"
      meta={[GRID_LABEL[grid], GRID_CELLS[grid]]}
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

/** 剧情推演：产物缩略图 + 推演方向。 */
export function ContinuityBody({ node, run }: BodyProps) {
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无推演图"
      meta={[CONTINUITY_LABEL[String(node.data.variant ?? '')]]}
    />
  );
}

/** 重绘 / 改图：产物缩略图 + 修改要求摘要。 */
export function RedrawBody({ node, run }: BodyProps) {
  const note = brief(node.data.note);
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无改图结果"
      meta={[note ? `要求：${note}` : undefined]}
    />
  );
}

/** 局部重绘：产物缩略图 + 蒙版是否就绪。 */
export function InpaintBody({ node, run }: BodyProps) {
  const maskAssetId = String(node.data.maskAssetId ?? '').trim();
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无重绘结果"
      meta={[maskAssetId ? '蒙版已就绪' : '未绘制蒙版']}
    />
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

export type NodeBody = (props: BodyProps) => ReactElement;

export const BODIES: Record<string, NodeBody> = {
  text: TextBody,
  image: ImageBody,
  video: VideoBody,
  upscale: UpscaleBody,
  dub: DubBody,
  audio: AudioBody,
  script: ScriptBody,
  chapter_script: ChapterScriptBody,
  note: NoteBody,
  group: GroupBody,
  character: CharacterBody,
  character_profile: CharacterProfileBody,
  location_profile: LocationProfileBody,
  location_variant: LocationVariantBody,
  shot_breakdown: ShotBreakdownBody,
  shot_prompt: ShotPromptBody,
  storyboard: StoryboardBody,
  expression: ExpressionBody,
  variant: VariantBody,
  turnaround: TurnaroundBody,
  coverage: CoverageBody,
  continuity: ContinuityBody,
  redraw: RedrawBody,
  inpaint: InpaintBody,
  image_source: SourceBody,
  text_source: TextSourceBody,
  video_source: SourceBody,
  audio_source: SourceBody,
};
