import { computeCacheKey, latestSucceededRun, selectedAssetOf } from '../graph/cacheKey';
import { resolveInlineText, resolveNodeOutput } from '../graph/output';
import { sha256Json } from '../hash';
import { getNodeDefinition, videoModeLabel } from '../nodes/definitions';
import { locationBlocks } from '../nodes/locationProfile';
import { isMaskNode, maskAssetIdOf } from '../nodes/mask';
import { scriptTextForPort } from '../nodes/scriptContent';
import { instructionFor } from '../nodes/templates';
import type { Issue, NodeContext } from '../nodes/types';
import { capabilityOf, estimateCost } from '../providers/capabilities';
import { catalogParamOptions } from '../providers/catalog';
import { composeParts, compileParts, composedNegative } from '../prompts/compose';
import { validateBoard } from '../graph/validate';
import { buildCacheContext, nodeParams, resolveModel, runCapability, tierOf, DRAFT_RESOLUTION, FINAL_FROM_DRAFT_RESOLUTIONS, latestDraftTaskId } from './runtime';
import type {
  AssetRef, BoardDoc, BoardEdge, BoardNode, CostEstimate, DataType, ModelCapability, PromptSnapshot,
  ProviderProfile, RunRecord, StudioProject,
} from '../types';

const error = (code: string, message: string): Issue => ({ code, message, severity: 'error' });

export interface RunRequestDraft {
  schemaVersion: 1;
  projectId: string;
  boardId: string;
  nodeId: string;
  /** 来源节点类型：写进资产行，资产库按节点分组用。 */
  nodeType?: string;
  entityId?: string;
  action?: string;
  capability: string;
  providerId: string;
  model: string;
  /** 前端按目录解析出的协议；后端候选优先采用它。 */
  protocol: string;
  promptSnapshot: PromptSnapshot;
  params: Record<string, unknown>;
  inputs: Array<{ role: string; assetId: string; kind: string; mime: string }>;
  inputAssetIds: string[];
  cacheKey: string;
  cachedAssetId?: string;
  /** 节点级参考图（拆帧出来的视角）。 */
  referenceAssetIds?: string[];
}

export interface RunLabel {
  nodeTitle: string;
  capability: string;
  providerName: string;
  modelName: string;
}

export interface PrepareDeps {
  project?: StudioProject;
  profiles: ProviderProfile[];
  hasKeys: Record<string, boolean>;
  runs: RunRecord[];
  assets: Record<string, AssetRef>;
  texts: Record<string, string>;
  assetHost?: { strategy?: string; publicBaseUrl?: string };
}

export type PrepareOutcome =
  | { ok: true; request: RunRequestDraft; cost?: CostEstimate; cached: boolean; label: RunLabel; warnings: Issue[] }
  | { ok: false; issues: Issue[] };

export interface PrepareOptions {
  /**
   * 重新生成：跳过缓存复用，强制真实调用模型。
   *
   * 缓存键保持不变：新结果的输入跟旧结果一样，
   * 所以它不该被判成「结果已过期」，下游也仍按同一份输入算缓存。
   */
  regenerate?: boolean;
}

interface Inbound {
  edge: BoardEdge;
  /** 产物资产 id。内联文本源可能没有资产。 */
  assetId?: string;
  kind: AssetRef['kind'];
  mime: string;
  /** 节点里直接写着的文本（剧本节点的正文/节拍），不需要运行就有。 */
  inlineText?: string;
  /** 文本来自运行产物时，要按源端口从剧本 JSON 里取字段。 */
  extractByPort?: boolean;
}

function kindForPort(dataType?: DataType): AssetRef['kind'] {
  if (dataType === 'image' || dataType === 'frame') return 'image';
  if (dataType === 'video') return 'video';
  if (dataType === 'audio') return 'audio';
  return 'text';
}

function inboundAssets(doc: BoardDoc, nodeId: string, runs: RunRecord[], assets: Record<string, AssetRef>): Inbound[] {
  const def = getNodeDefinition(doc.nodes[nodeId]?.type ?? '');
  const items: Inbound[] = [];
  for (const edge of Object.values(doc.edges)) {
    if (edge.target !== nodeId) continue;
    const source = doc.nodes[edge.source];
    const assetId = source ? resolveNodeOutput(source, edge.sourcePort, runs) : undefined;
    const inlineText = source ? resolveInlineText(source, edge.sourcePort) : undefined;
    if (!assetId && inlineText === undefined) continue;
    const stored = assetId ? assets[assetId] : undefined;
    const port = def?.inputs.find((item) => item.key === edge.targetPort);
    const kind: AssetRef['kind'] = inlineText !== undefined
      ? 'text'
      : stored?.kind ?? kindForPort(port?.dataType);
    items.push({
      edge,
      assetId,
      kind,
      mime: stored?.mime ?? '',
      inlineText,
      extractByPort: source?.type === 'script',
    });
  }
  // 输入按「端口定义顺序 → 连线时间」排。
  //
  // 之前是按边的存储顺序，也就是「谁先被连上谁在前」——同一份画布换个打开顺序
  // 就可能换一种顺序。多参考图的节点（场景角色合成有角色参考图与场景参考图）
  // 更依赖这个顺序：模型看到的参考图顺序一变，出来的画面就变。
  // 端口顺序是节点定义里写死的，所以它才是稳定的那个。
  const rank = new Map<string, number>();
  def?.inputs.forEach((port, index) => rank.set(port.key, index));
  items.sort((left, right) => {
    const leftRank = rank.get(left.edge.targetPort) ?? Number.MAX_SAFE_INTEGER;
    const rightRank = rank.get(right.edge.targetPort) ?? Number.MAX_SAFE_INTEGER;
    return leftRank - rightRank
      || left.edge.createdAt.localeCompare(right.edge.createdAt)
      || left.edge.id.localeCompare(right.edge.id);
  });
  return items;
}

export function inboundTextAssetIds(
  doc: BoardDoc,
  nodeId: string,
  runs: RunRecord[],
  assets: Record<string, AssetRef>,
): string[] {
  const ids = inboundAssets(doc, nodeId, runs, assets)
    .filter((item) => (item.kind === 'text' || item.kind === 'json') && Boolean(item.assetId))
    .map((item) => item.assetId as string);
  return [...new Set(ids)];
}

/** 参考图超额：角色 + 提示文案。 */
function referenceOverflow(
  inputs: RunRequestDraft['inputs'],
  limit?: ModelCapability,
): { role: string; message: string } | undefined {
  const count = (role: string) => inputs.filter((item) => item.role === role).length;
  // 风格参考图与参考图共用图片额度。
  const imageCount = count('reference_image') + count('style_ref');
  const rules: Array<[string, number, number, string]> = [
    ['reference_image', imageCount, limit?.maxReferenceImages ?? Number.POSITIVE_INFINITY, '参考图'],
    ['reference_video', count('reference_video'), limit?.maxReferenceVideos ?? Number.POSITIVE_INFINITY, '参考视频'],
    ['reference_audio', count('reference_audio'), limit?.maxReferenceAudios ?? Number.POSITIVE_INFINITY, '参考音频'],
    ['first_frame', count('first_frame'), limit && limit.supportsFirstFrame === false ? 0 : Number.POSITIVE_INFINITY, '首帧'],
    ['last_frame', count('last_frame'), limit && limit.supportsLastFrame === false ? 0 : Number.POSITIVE_INFINITY, '尾帧'],
  ];
  for (const [role, total, max, label] of rules) {
    if (total === 0 || total <= max) continue;
    return {
      role,
      message: max === 0 ? `${label}不受支持` : `${label}超出模型上限（最多 ${max}）`,
    };
  }
  return undefined;
}

/**
 * 按「地点」收窄上游环境档案的节点。
 *
 * 场景设定图与场景角色合成都只画一个地方：环境档案是一批地点拼起来的文本，
 * 整段喂给出图模型会把几个地方揉成一张怪图，所以按节点上填的地点名只取那一段
 * （并且丢掉「原文佐证」：那是给人核对的引文）。
 */
const LOCATION_NARROWED_NODES = new Set(['scene', 'scene_cast']);

/**
 * 收窄上游的环境档案。
 *
 * 返回 text 是收窄后的内容；返回 issue 是这条链现在跑不通。
 */
function narrowSceneLocation(
  source: BoardNode | undefined,
  node: BoardNode,
  text: string,
): { text?: string; issue?: Issue } {
  if (!LOCATION_NARROWED_NODES.has(node.type) || source?.type !== 'location_profile') return {};
  const blocks = locationBlocks(text);
  // 档案不是「地点：X」开头的结构化文本（手写的那种）：原样传，不猜。
  if (!blocks.length) return {};
  const wanted = String(node.data.locationName ?? '').trim();
  if (!wanted) {
    // 只有一个地点时不用问；有多个就必须让用户指认，否则画出来是几个地方的拼图。
    if (blocks.length === 1) return { text: blocks[0].text };
    return {
      issue: error(
        'SCENE_LOCATION_REQUIRED',
        `环境档案里有 ${blocks.length} 个地点（${blocks.map((block) => block.name).join('、')}），请先在这个节点上填写「地点」`,
      ),
    };
  }
  const block = blocks.find((item) => item.name === wanted);
  if (!block) {
    return {
      issue: error(
        'SCENE_LOCATION_NOT_FOUND',
        `环境档案里没有「${wanted}」这个地点（现有：${blocks.map((item) => item.name).join('、')}）`,
      ),
    };
  }
  return { text: block.text };
}

export function prepareRun(doc: BoardDoc, nodeId: string, deps: PrepareDeps, options: PrepareOptions = {}): PrepareOutcome {
  const node = doc.nodes[nodeId];
  if (!node) return { ok: false, issues: [error('GRAPH_UNKNOWN_NODE', '节点不存在，无法运行')] };

  const def = getNodeDefinition(node.type);
  if (!def || !def.actions.length) {
    return { ok: false, issues: [error('RUN_NOT_RUNNABLE', `${def?.title ?? node.type} 节点没有可执行动作`)] };
  }
  const capability = runCapability(doc, node);
  if (!capability) return { ok: false, issues: [error('RUN_NOT_RUNNABLE', '该节点没有可执行能力')] };

  const ctx: NodeContext = { providers: deps.profiles, styleGuide: deps.project?.styleGuide };
  const blocking = validateBoard(doc, ctx).filter(
    (issue) => issue.nodeId === nodeId && issue.severity === 'error',
  );
  if (blocking.length) return { ok: false, issues: blocking };

  const model = resolveModel(deps.profiles, deps.hasKeys, node, capability);
  if (!model.ok) return { ok: false, issues: [model.issue] };
  const { resolved } = model;
  const limit = resolved.capability ?? capabilityOf(resolved.config, capability);

  const issues: Issue[] = [];
  const items = inboundAssets(doc, nodeId, deps.runs, deps.assets);
  const variables: Record<string, string> = {};
  const mediaInputs: RunRequestDraft['inputs'] = [];
  /** 上游节点连过来的负向约束：走负向通道，不混进正向提示词。 */
  const inheritedNegative: string[] = [];

  for (const item of items) {
    if (item.kind === 'text' || item.kind === 'json') {
      // 剧本节点这类内联源直接用节点里的文字；其余文本来自上游运行产物。
      const inline = item.inlineText?.trim() ? item.inlineText : undefined;
      const assetText = deps.texts[item.assetId ?? ''] ?? '';
      let raw = inline ?? (item.extractByPort ? scriptTextForPort(assetText, item.edge.sourcePort) : assetText);
      // 场景设定图只画一个地点：从环境档案里挑出那一个地点的段落。
      const narrowed = narrowSceneLocation(doc.nodes[item.edge.source], node, raw);
      if (narrowed.issue) {
        issues.push(narrowed.issue);
        continue;
      }
      if (narrowed.text !== undefined) raw = narrowed.text;
      const value = raw.trim();
      if (!value) {
        // 上游文本读取失败或为空：花钱前拦住，并且不把这条变量写进 prompt。
        const sourceTitle = getNodeDefinition(doc.nodes[item.edge.source]?.type ?? '')?.title ?? item.edge.source;
        issues.push(error('RUN_UPSTREAM_TEXT_EMPTY', `上游「${sourceTitle}」的文本读取失败或为空，请先重新运行该上游节点`));
        continue;
      }
      const key = item.edge.targetPort;
      // 负向端口：内容进负向通道。正向提示词里不重复它，
      // 否则「不要字幕」这类约束会被当成要画的东西。
      if (key === 'negative') {
        inheritedNegative.push(value);
        continue;
      }
      variables[key] = variables[key] ? `${variables[key]}\n\n${value}` : value;
      if (key === 'prompt') variables.text = variables.prompt;
      continue;
    }
    mediaInputs.push({ role: item.edge.role, assetId: item.assetId as string, kind: item.kind, mime: item.mime });
  }

  // 局部重绘：蒙版是节点级资产，不混进连线输入；模型必须支持蒙版。
  const maskAssetId = isMaskNode(node) ? maskAssetIdOf(node) : undefined;
  if (isMaskNode(node)) {
    if (!maskAssetId) issues.push(error('RUN_MASK_MISSING', '请先在 Inspector 绘制并保存蒙版'));
    if (limit && !limit.supportsMask) {
      issues.push(error('CAP_MASK_UNSUPPORTED', `${resolved.modelName} 不支持蒙版局部重绘`));
    }
    if (maskAssetId) {
      mediaInputs.push({ role: 'mask', assetId: maskAssetId, kind: 'image', mime: 'image/png' });
    }
  }

  // 模型一个素材输入都不接受时，连了素材就只能失败。
  // 目录里所有 TTS 模型的 inputTransport 都是空的：连了参考音频的话，
  // 后端会一路走到传输层才报「请配置 S3 桶」——方向完全错了。
  // 这里提前拦下，并把话说清楚。
  if (limit && limit.inputTransport.length === 0 && mediaInputs.length) {
    issues.push(error('CAP_INPUT_UNSUPPORTED', `${resolved.modelName} 不接受素材输入，请断开连到它的素材`));
  }

  for (const edge of Object.values(doc.edges)) {
    if (edge.target !== nodeId) continue;
    const source = doc.nodes[edge.source];
    // 内联文本源（剧本节点）不要求先跑过：有正文就能用。
    if (source && resolveInlineText(source, edge.sourcePort) !== undefined) continue;
    // 静态素材源（图片素材 / 本地素材）同样不要求先跑过：选好的那张图就是它的产出。
    if (source && resolveNodeOutput(source, edge.sourcePort, deps.runs)) continue;
    if (!selectedAssetOf(latestSucceededRun(deps.runs, edge.source))) {
      const sourceTitle = getNodeDefinition(doc.nodes[edge.source]?.type ?? '')?.title ?? edge.source;
      issues.push({
        code: 'RUN_UPSTREAM_MISSING',
        message: `上游「${sourceTitle}」还没有可用结果，请先运行该上游节点`,
        severity: 'error',
      });
    }
  }

  // TTS 的「文本」端口就是最终朗读的内容：上游接上来时替换台词，而不是拼在
  // 台词后面。拼在后面会把整段剧本、整份角色设定当成台词一起念出来——
  // 图片 / 视频节点的「上游提示词 + 本地提示词」是刻意的，朗读文本不是。
  const isTts = capability === 'audio.tts';
  const upstreamSpeech = isTts ? String(variables.text ?? '').trim() : '';
  const template0 = upstreamSpeech
    ? (String(node.data.prompt ?? '').trim() ? String(node.data.prompt) : '{{text}}')
    : String(node.data.prompt ?? node.data.text ?? '');
  // 模板里已经引用过的变量：口径要和 compilePrompt 一致（允许 {{ 变量 }} 里的空格）。
  const referenced = new Set(Array.from(template0.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)).map((match) => match[1]));
  // 上游从「提示词」端口接进来时，prompt 与 text 是同一份内容，只能算一次。
  const appendable = Object.keys(variables).filter(
    (key) => key !== 'system'
      && key !== 'negative'
      && !(key === 'text' && variables.prompt)
      && !(key === 'prompt' && referenced.has('text')),
  );
  const unreferenced = appendable.filter((key) => !referenced.has(key));
  let template = template0;
  if (unreferenced.length) {
    const suffix = unreferenced.map((key) => `{{${key}}}`).join('\n');
    template = template0.trim() ? `${template0}\n\n${suffix}` : suffix;
  }

  const instruction = instructionFor(node, doc);
  const styleGuide = deps.project?.styleGuide;
  const parts = composeParts({
    template,
    instruction,
    node,
    styleGuide,
    capability,
  });

  const snapshot = compileParts(
    parts,
    {
      variables,
      styleGuide,
      negative: composedNegative(node, styleGuide, inheritedNegative),
      lockedText: node.data.promptLocked ? String(node.data.promptOverride ?? '') : undefined,
    },
    node,
  );
  // 节点规范的版本号：规范文本变了，号就变了。
  // 它不进缓存键——规范升级不该让整块画布判过期、逼用户重新生成花钱；
  // 它只用来在命中旧结果时提醒用户「规范已更新，要不要重新生成」。
  snapshot.templateVersion = instruction ? sha256Json(instruction) : '';

  if (snapshot.missingVariables?.length) {
    issues.push(error('PROMPT_MISSING_VARIABLE', `提示词变量没有来源：${snapshot.missingVariables.join('、')}`));
  }
  const finalText = snapshot.text.trim();
  // 画质增强与视频翻配没有提示词：它们处理一条已经存在的视频，
  // 前者只改清晰度，后者只改音轨。
  const needsPrompt = capability !== 'video.upscale' && capability !== 'video.dub';
  // 提示词是否为空，看的是「用户写的内容 + 上游带来的内容」，
  // 不是编译后的成品：成品里还带着节点规范（比如文本节点的生成/改写规范），
  // 拿成品判断会把「什么都没写」误判成「有提示词」，白跑一次模型。
  const userContent = [
    template.trim(),
    ...Object.entries(variables)
      .filter(([key]) => key !== 'system')
      .map(([, value]) => value.trim()),
  ].filter(Boolean).join('\n');
  if (needsPrompt && !userContent) issues.push(error('PARAM_PROMPT_EMPTY', '提示词为空，请填写或连接上游文本节点'));
  // 长度按实际发出去的内容算：负向约束会被并进正向提示词一起发出去，
  // 只算正文的话会漏判，跑到供应商那里才被拒。
  const chars = [...finalText].length + [...String(snapshot.negative ?? '')].length;
  if (limit?.maxPromptChars && chars > limit.maxPromptChars) {
    issues.push(error('PARAM_PROMPT_TOO_LONG', `提示词 ${chars} 字符，超过模型上限 ${limit.maxPromptChars}`));
  }

  const params = nodeParams(node, capability, {
    id: resolved.modelId,
    capability: resolved.capability,
  }, { runs: deps.runs, doc });
  // 节点里写的系统提示在前，上游带来的系统提示在后（不再整段覆盖本地的）。
  const localSystem = String(params.system ?? '').trim();
  const upstreamSystem = String(variables.system ?? '').trim();
  if (localSystem && upstreamSystem) params.system = `${localSystem}\n\n${upstreamSystem}`;
  else if (upstreamSystem) params.system = upstreamSystem;
  if (capability === 'audio.tts') params.text = finalText;

  // 节点级参考图也要算进模型的上限。
  const referenceAssetIds = Array.isArray(node.data.referenceAssetIds)
    ? node.data.referenceAssetIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];

  if (capability === 'video.generate') {
    const mode = String(params.mode ?? 't2v');
    if (limit?.modes && !limit.modes.includes(mode)) {
      issues.push(error('PARAM_MODE_UNSUPPORTED', `${resolved.modelName} 不支持${videoModeLabel(mode)}模式`));
    }
    // 首尾帧与参考图互斥：后端会直接报错，这里提前拦下来。
    const referenceBlocked = mode === 'firstLast' || Boolean(limit?.modes && !limit.modes.includes('reference'));
    if (referenceBlocked && referenceAssetIds.length) {
      issues.push(error('PARAM_MODE_CONFLICT', '首尾帧模式下不能同时使用参考图，请清空参考图或改用其他模式'));
    }
    const duration = Number(params.duration ?? 0);
    const range = limit?.durations;
    if (range && (!Number.isInteger(duration) || duration < range.min || duration > range.max)) {
      issues.push(error('PARAM_DURATION_RANGE', `时长需在 ${range.min}–${range.max} 秒之间`));
    }
    const resolution = String(params.resolution ?? '');
    // 能力里没有分辨率档位时，用目录参数的选项校验。
    const allowedResolutions = limit?.resolutions
      ?? catalogParamOptions(resolved.modelId, capability, 'resolution')?.map((option) => option.value);
    if (allowedResolutions && !allowedResolutions.includes(resolution)) {
      issues.push(error('PARAM_RESOLUTION_UNSUPPORTED', `${resolved.modelName} 不支持 ${resolution || '空'} 分辨率`));
    }
    const ratio = String(params.ratio ?? '');
    if (limit?.ratios && !limit.ratios.includes(ratio)) {
      issues.push(error('PARAM_RATIO_UNSUPPORTED', `${resolved.modelName} 不支持 ${ratio || '空'} 比例`));
    }
    if (params.generateAudio && limit?.supportsNativeAudio === false) {
      issues.push(error('PARAM_MODE_UNSUPPORTED', `${resolved.modelName} 不支持生成原生音频`));
    }

    // 档位校验：草稿与定稿是接口层面两套参数组合，错配会被上游直接拒绝，
    // 在这里拦住才能给出人话提示。
    const tier = tierOf(node);
    if (tier !== 'final') {
      if (!limit?.supportsDraft) {
        issues.push(error('CAP_DRAFT_UNSUPPORTED', `${resolved.modelName} 不支持草稿档，只有 Seedance 2.5 可以先出样片再定稿`));
      } else if (tier === 'draft') {
        if (resolution !== DRAFT_RESOLUTION) {
          issues.push(error('PARAM_RESOLUTION_UNSUPPORTED', `草稿档只能出 ${DRAFT_RESOLUTION} 样片，请把分辨率改成 ${DRAFT_RESOLUTION}`));
        }
      } else {
        if (!latestDraftTaskId(nodeId, deps.runs)) {
          issues.push(error('PARAM_DRAFT_MISSING', '还没有可用的草稿样片：先用「草稿」档跑一次，满意后再定稿'));
        }
        if (!FINAL_FROM_DRAFT_RESOLUTIONS.includes(resolution)) {
          issues.push(error('PARAM_RESOLUTION_UNSUPPORTED', `定稿分辨率需为 ${FINAL_FROM_DRAFT_RESOLUTIONS.join(' 或 ')}`));
        }
      }
    }
  }

  if (capability === 'video.upscale') {
    // 超分目标分辨率要跟着所选模型走：不同档位支持的规格不一样。
    const allowed = limit?.resolutions ?? catalogParamOptions(resolved.modelId, capability, 'resolution')?.map((option) => option.value);
    const resolution = String(params.resolution ?? '');
    if (allowed && !allowed.includes(resolution)) {
      issues.push(error('PARAM_RESOLUTION_UNSUPPORTED', `${resolved.modelName} 不支持目标分辨率 ${resolution || '空'}`));
    }
  }

  const overflow = referenceOverflow(
    [
      ...mediaInputs,
      ...referenceAssetIds.map((assetId) => ({ role: 'reference_image', assetId, kind: 'image', mime: '' })),
    ],
    limit,
  );
  if (overflow) issues.push(error('PARAM_REFERENCE_LIMIT', overflow.message));
  // 风格图与参考图共用额度，这里再兜一次更明确的提示。
  const imageQuota = limit?.maxReferenceImages;
  const imageCount = [
    ...mediaInputs,
    ...referenceAssetIds.map((assetId) => ({ role: 'reference_image', assetId, kind: 'image', mime: '' })),
  ].filter((item) => item.role === 'reference_image' || item.role === 'style_ref').length;
  if (imageQuota !== undefined && imageCount > imageQuota && overflow?.role !== 'reference_image') {
    issues.push(error('PARAM_REFERENCE_LIMIT', `参考图与风格图合计超出模型上限（最多 ${imageQuota} 张）`));
  }

  // 节点级参考图也要走同样的传输方式：只看 mediaInputs 会漏掉「仅用拆帧参考图」的情况。
  const needsPublicUrl = (mediaInputs.length + referenceAssetIds.length) > 0 && limit
    && limit.inputTransport.includes('publicUrl')
    && !limit.inputTransport.includes('dataUrl');
  if (needsPublicUrl && !(deps.assetHost?.strategy === 's3' && deps.assetHost.publicBaseUrl)) {
    issues.push(error('CAP_PUBLIC_URL_REQUIRED', '该模型只接受公网素材链接，请在「设置 → 素材外链」配置 S3 兼容桶'));
  }

  const errors = issues.filter((issue) => issue.severity === 'error');
  if (errors.length) return { ok: false, issues: errors };

  const cacheCtx = buildCacheContext({
    doc,
    runs: deps.runs,
    profiles: deps.profiles,
    hasKeys: deps.hasKeys,
    styleGuide: deps.project?.styleGuide,
  });
  const cacheKey = computeCacheKey(doc, nodeId, cacheCtx);
  // 「重新生成」强制 cache miss：即使同样的输入已经有可用结果，这次也要真跑一次。
  // 缓存键保持不变：新结果的输入跟旧结果一样，所以它不该被判成「结果已过期」。
  let reusable = options.regenerate
    ? undefined
    : deps.runs
      .filter((run) => run.nodeId === nodeId && run.status === 'succeeded' && run.cacheKey === cacheKey && selectedAssetOf(run))
      .sort((left, right) => right.startedAt.localeCompare(left.startedAt))[0];
  // 节点规范升级后，旧结果不再静默复用：改成走确认流程，由用户决定要不要重新生成。
  // 缓存键没变，所以旧结果不会被判过期、也不会被自动作废。
  // 只在两边都有版本号时才比较：老记录没有这个字段，说明它是用哪一版规范跑的
  // 说不准，就不去打扰用户。
  const previousVersion = reusable?.promptSnapshot?.templateVersion;
  if (reusable && previousVersion !== undefined && previousVersion !== snapshot.templateVersion) {
    issues.push({
      code: 'TEMPLATE_CHANGED',
      message: '这个节点的规范已更新：这次会重新生成并产生费用',
      severity: 'warning',
    });
    reusable = undefined;
  }
  const cachedAssetId = selectedAssetOf(reusable);

  const request: RunRequestDraft = {
    schemaVersion: 1,
    projectId: doc.projectId,
    boardId: doc.id,
    nodeId,
    nodeType: node.type,
    capability,
    providerId: resolved.providerId,
    model: resolved.modelId,
    protocol: resolved.protocol,
    promptSnapshot: snapshot,
    params,
    inputs: mediaInputs,
    inputAssetIds: items.map((item) => item.assetId).filter((id): id is string => Boolean(id)),
    cacheKey,
    cachedAssetId,
    referenceAssetIds,
  };

  return {
    ok: true,
    request,
    cost: estimateCost(resolved.config, capability, params),
    cached: Boolean(cachedAssetId),
    label: {
      nodeTitle: def.title,
      capability,
      providerName: resolved.providerName,
      modelName: resolved.modelName,
    },
    warnings: issues.filter((issue) => issue.severity === 'warning'),
  };
}
