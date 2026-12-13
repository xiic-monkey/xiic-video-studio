import type { CacheContext, NodeRuntimeConfig } from '../graph/cacheKey';
import { capabilityOf } from '../providers/capabilities';
import { catalogCapability, catalogParams, TEXT_PROTOCOL_PARAM_MAP } from '../providers/catalog';
import {
  autoModels, effectiveCapability, effectiveModel, keyIsCooling, planRoute, type RoutePlan,
} from '../providers/routing';
import type { Issue } from '../nodes/types';
import { getNodeDefinition } from '../nodes/definitions';
import { resolveSheetSpec } from '../nodes/sheet';
import type {
  BoardDoc, BoardNode, ModelCapability, ModelConfig, ProtocolId, ProviderKey, ProviderProfile,
  RunRecord, RunStatus, StyleGuide,
} from '../types';

const error = (code: string, message: string): Issue => ({ code, message, severity: 'error' });

const TERMINAL_RUN_STATUSES: RunStatus[] = ['succeeded', 'failed', 'cancelled'];

/** 业务化图片节点：内部仍然是 image.generate / image.edit。 */
const BUSINESS_IMAGE_NODES = new Set([
  'character', 'expression', 'variant', 'turnaround', 'coverage', 'scene', 'scene_cast', 'continuity',
]);

/** 永远走图片编辑的节点：局部重绘需要源图 + 蒙版。 */
const EDIT_ONLY_NODES = new Set(['inpaint']);

/**
 * 画幅由「设定图版式」决定的节点。
 *
 * 三视图和造型变体都是一整张设定稿：横版就是 1536×1024，竖版就是 1024×1536。
 * 换装稿必须和母版三视图同画幅——业内换装流程就是这么做的，
 * 版式一换，模型就会自己重新构图，同一个角色在不同稿子里长得都不一样。
 */
const SHEET_SIZED_NODES = new Set(['character', 'variant']);

/**
 * 草稿档的固定分辨率。
 *
 * 草稿是「低成本样片」，两段式流程里样片这一段只能 480p：
 * 定稿要拿样片任务 id 去换高清版本，两边的分辨率约束是接口定的。
 */
export const DRAFT_RESOLUTION = '480p';

/** 定稿（草稿升级）允许的目标分辨率。 */
export const FINAL_FROM_DRAFT_RESOLUTIONS = ['1080p', '4k'];

export type VideoTier = 'draft' | 'final' | 'finalFromDraft';

export function tierOf(node: BoardNode): VideoTier {
  const raw = String(node.data.tier ?? 'final');
  return raw === 'draft' || raw === 'finalFromDraft' ? raw : 'final';
}

/**
 * 最近一次成功的草稿样片任务 id。
 *
 * 定稿要靠它把 480p 样片换成高清版本：Seedance 会沿用样片的提示词、
 * 参考素材、时长、比例与随机种子，构图和运动因此保持不变。
 */
export function latestDraftTaskId(
  nodeId: string,
  runs: readonly RunRecord[],
): string | undefined {
  const run = runs
    .filter((candidate) =>
      candidate.nodeId === nodeId
      && candidate.status === 'succeeded'
      && candidate.taskId
      && String(candidate.params?.tier ?? '') === 'draft')
    .sort((left, right) => right.startedAt.localeCompare(left.startedAt))[0];
  return run?.taskId;
}

export interface ResolvedModel {
  /** 空串表示自动路由。 */
  providerId: string;
  providerName: string;
  modelId: string;
  modelName: string;
  /** 生效的模型定义（目录 + 绑定合并）。 */
  config: ModelConfig;
  /** 生效的能力定义。 */
  capability?: ModelCapability;
  /** 自动路由时第一个候选使用的协议。 */
  protocol: ProtocolId;
  plan: RoutePlan;
}

export type ModelResolution = { ok: true; resolved: ResolvedModel } | { ok: false; issue: Issue };

/**
 * 这个供应商为什么一个可用 Key 都没有。
 *
 * Key 列表为空有四种原因（停用 / 失效 / 没填密钥 / 冷却），提示必须说准，
 * 否则用户会照着「稍后重试」一直等一个永远不恢复的 Key。
 */
export function providerKeysUnavailable(providerName: string, keys: ProviderKey[]): Issue {
  if (!keys.length) return error('PROVIDER_KEY_MISSING', `${providerName} 尚未保存 API Key`);
  const cooling = keys.filter((key) => keyIsCooling(key));
  if (cooling.length) {
    return error('PROVIDER_KEY_COOLING', `${providerName} 的 ${cooling.length} 个 API Key 正在冷却中，请稍后重试`);
  }
  const withoutSecret = keys.filter((key) => key.hasSecret === false);
  if (withoutSecret.length) {
    return error('PROVIDER_KEY_MISSING', `${providerName} 的 ${withoutSecret.length} 个 API Key 还没填写密钥`);
  }
  const invalid = keys.filter((key) => key.status === 'invalid');
  if (invalid.length) {
    return error('PROVIDER_KEY_INVALID', `${providerName} 的 ${invalid.length} 个 API Key 已失效，请重新填写`);
  }
  return error('PROVIDER_KEY_MISSING', `${providerName} 暂无可用的 API Key`);
}

export function runCapability(doc: BoardDoc, node: BoardNode): string | undefined {
  if (node.type === 'text') return 'text.chat';
  if (node.type === 'script') return 'text.chat';
  if (node.type === 'chapter_script') return 'text.chat';
  if (node.type === 'character_profile') return 'text.chat';
  if (node.type === 'location_profile') return 'text.chat';
  if (node.type === 'location_variant') return 'text.chat';
  if (node.type === 'shot_breakdown') return 'text.chat';
  if (node.type === 'shot_prompt') return 'text.chat';
  if (node.type === 'audio') return 'audio.tts';
  if (node.type === 'video') return 'video.generate';
  if (node.type === 'upscale') return 'video.upscale';
  if (node.type === 'dub') return 'video.dub';
  if (EDIT_ONLY_NODES.has(node.type)) return 'image.edit';
  if (BUSINESS_IMAGE_NODES.has(node.type) || node.type === 'image') {
    // 连了参考图就按图生图处理。
    // 判据是「端口角色」而不是端口名：业务节点可以自定义参考图端口名
    // （场景角色合成就有「角色参考图 / 场景参考图」两个），
    // 按名字写死会让新节点的参考图不生效——连了图还在文生图。
    const def = getNodeDefinition(node.type);
    const edited = Object.values(doc.edges).some((edge) => {
      if (edge.target !== node.id) return false;
      const port = def?.inputs.find((item) => item.key === edge.targetPort);
      return port?.role === 'reference_image' || port?.role === 'style_ref';
    });
    return edited ? 'image.edit' : 'image.generate';
  }
  return undefined;
}

/**
 * 解析节点要用的模型。
 *
 * 节点上只记「规范模型 id」，供应商可空：
 * - 供应商为空 = 自动路由，按模型下各供应商的顺序逐家尝试；
 * - 供应商已指定 = 只用这一家。
 */
export function resolveModel(
  profiles: ProviderProfile[],
  hasKeys: Record<string, boolean>,
  node: BoardNode,
  capability: string,
): ModelResolution {
  const providerId = String(node.data.providerId ?? '').trim();
  let modelId = String(node.data.model ?? '').trim();

  if (!modelId) {
    // 节点还没选模型：按路由顺序自动挑一个（优先有 Key 的）。
    const auto = autoModels(profiles, capability, providerId || undefined);
    if (!auto.length) {
      return { ok: false, issue: error('CAP_NO_MODEL', '没有支持该能力的模型，请先在设置中添加') };
    }
    const usable = auto.find((item) => hasKeys[item.providerId]);
    modelId = (usable ?? auto[0]).modelId;
  }

  const plan = planRoute(profiles, modelId, capability, providerId || undefined);
  if (!plan.candidates.length) {
    const known = profiles.some((profile) => profile.models.some((model) => model.id === modelId));
    return {
      ok: false,
      issue: known
        ? error('PARAM_MODEL_INVALID', '所选模型没有可用于该能力的供应商，或已全部停用')
        : error('CAP_NO_MODEL', '没有支持该能力的模型，请先在设置中添加'),
    };
  }

  // 冷却中的 Key 不算可用；但老 profile 没有 Key 列表时只能退回「这家有没有 Key」。
  const usable = plan.candidates.filter((candidate) => {
    const known = profiles.find((profile) => profile.id === candidate.providerId)?.keys ?? [];
    if (known.length) return candidate.keys.length > 0;
    return hasKeys[candidate.providerId] === true;
  });
  if (!usable.length) {
    const first = plan.candidates[0];
    const known = profiles.find((profile) => profile.id === first.providerId)?.keys ?? [];
    return { ok: false, issue: providerKeysUnavailable(first.providerName, known) };
  }

  const primary = usable[0];
  const binding = primary.binding;
  return {
    ok: true,
    resolved: {
      providerId: plan.pinned ? primary.providerId : '',
      providerName: plan.pinned ? primary.providerName : '自动路由',
      modelId,
      modelName: primary.modelName,
      config: effectiveModel(modelId, binding) ?? {
        id: modelId,
        displayName: modelId,
        capabilities: [],
      },
      capability: effectiveCapability(modelId, binding, capability),
      protocol: primary.protocol,
      plan,
    },
  };
}

export function nodeParams(
  node: BoardNode,
  capability: string,
  model?: { id: string; capability?: ModelCapability },
  context?: { runs?: readonly RunRecord[]; doc?: BoardDoc },
): Record<string, unknown> {
  const limit = model?.capability;
  // 目录里声明并在 Inspector 渲染的参数（speed / quality 等）必须真的下发。
  // 值优先取节点数据，其次目录默认值；下面的特例逻辑再覆盖。
  const catalog: Record<string, unknown> = {};
  if (model?.id) {
    for (const param of catalogParams(model.id, capability)) {
      const value = node.data[param.key];
      if (value !== undefined && value !== null && value !== '') catalog[param.key] = value;
      else if (param.default !== undefined) catalog[param.key] = param.default;
    }
  }
  switch (capability) {
    case 'text.chat': {
      // 只下发协议真正读得到的参数：读不到改了也没用，还会白白让缓存失效。
      const protocol = model?.id ? catalogCapability(model.id, 'text.chat')?.protocols?.[0] : undefined;
      const allowed = protocol ? TEXT_PROTOCOL_PARAM_MAP[protocol] ?? [] : [];
      const params: Record<string, unknown> = { system: String(node.data.system ?? '') };
      for (const key of allowed) {
        if (catalog[key] !== undefined) params[key] = catalog[key];
      }
      return params;
    }
    case 'image.generate':
    case 'image.edit': {
      // 设定图类节点（三视图、造型变体）的画幅由版式决定，不由 size 决定：
      // 换装稿必须和母版三视图同画幅，否则模型会把横版设定图重排成竖版拼贴。
      const sheet = SHEET_SIZED_NODES.has(node.type)
        ? resolveSheetSpec(context?.doc, node)
        : undefined;
      const size = sheet
        ? (sheet.layout === 'portrait' ? '1024x1536' : '1536x1024')
        : String(node.data.size ?? '1024x1536');
      return {
        ...catalog,
        count: Math.min(4, Math.max(1, Math.round(Number(node.data.count ?? 1)) || 1)),
        size,
      };
    }
    case 'audio.tts': {
      // 音色：节点填的 → 目录默认值（各家后端各认各的音色） → 兜底。
      const voice = String(node.data.voice ?? '').trim() || String(catalog.voice ?? '').trim() || 'alloy';
      return {
        ...catalog,
        voice,
        format: String(node.data.format ?? 'mp3'),
        text: String(node.data.text ?? ''),
      };
    }
    case 'video.generate': {
      const durations = limit?.durations;
      const ratios = limit?.ratios;
      const resolutions = limit?.resolutions;
      const tier = tierOf(node);
      const duration = Number(node.data.duration ?? durations?.min ?? 5);
      // 换模型后节点里留下的旧分辨率/比例可能这个模型根本不认
      // （MiniMax 是 768P，Seedance 是 720p）：不在模型支持列表里就退回目录默认值。
      const pickedResolution = String(node.data.resolution ?? '').trim();
      const resolution = (pickedResolution && (!resolutions || resolutions.includes(pickedResolution)))
        ? pickedResolution
        : (String(catalog.resolution ?? '').trim() || resolutions?.[0] || '768P');
      const pickedRatio = String(node.data.aspectRatio ?? '').trim();
      const ratio = (pickedRatio && (!ratios || ratios.includes(pickedRatio)))
        ? pickedRatio
        : (ratios?.includes('9:16') ? '9:16' : ratios?.[0] ?? '9:16');
      return {
        ...catalog,
        mode: String(node.data.mode ?? 't2v'),
        duration,
        resolution,
        ratio,
        // 原生音频听模型的：目录默认是什么就是什么。
        generateAudio: Boolean(node.data.generateAudio ?? catalog.generateAudio ?? false),
        // 档位：草稿与定稿是两个不同的请求，参数必须真的发出去，
        // 否则接口会按普通生成处理，定稿拿不到样片那条镜头。
        tier,
        ...(tier === 'draft' ? { draft: true } : {}),
        ...(tier === 'finalFromDraft'
          ? { draftTaskId: context?.runs ? latestDraftTaskId(node.id, context.runs) : undefined }
          : {}),
      };
    }
    case 'video.upscale': {
      // 画质增强没有提示词，只有目标规格。分辨率与码率档必须真的发出去，
      // 否则用户选的 1080p 会被上游按原片规格吐回来。
      return {
        ...catalog,
        resolution: String(node.data.resolution ?? catalog.resolution ?? '1080p'),
        bitrateLevel: String(node.data.bitrateLevel ?? catalog.bitrateLevel ?? 'medium'),
      };
    }
    case 'video.dub': {
      // 翻配也没有提示词：目标语言与人声增强档位必须真的发出去，
      // 否则上游会按默认语言翻、也不做背景压低。
      // 空串按「没填」处理：留空的字段不能把空值发给上游。
      const targetLanguage = String(node.data.targetLanguage ?? '').trim()
        || String(catalog.targetLanguage ?? '').trim() || 'zh';
      const dialogueEnhancement = String(node.data.dialogueEnhancement ?? '').trim()
        || String(catalog.dialogueEnhancement ?? '').trim() || 'off';
      return { ...catalog, targetLanguage, dialogueEnhancement };
    }
    default:
      return { ...catalog };
  }
}

export interface BuildCacheContextInput {
  doc: BoardDoc;
  runs: RunRecord[];
  profiles: ProviderProfile[];
  hasKeys: Record<string, boolean>;
  styleGuide?: StyleGuide;
}

export function buildCacheContext(input: BuildCacheContextInput): CacheContext {
  const runtime: Record<string, NodeRuntimeConfig> = {};
  for (const node of Object.values(input.doc.nodes)) {
    const capability = runCapability(input.doc, node);
    if (!capability) continue;
    const resolution = resolveModel(input.profiles, input.hasKeys, node, capability);
    runtime[node.id] = {
      // 自动路由时供应商不进缓存键：换一家供应商不该让缓存失效。
      providerId: resolution.ok ? resolution.resolved.providerId : undefined,
      model: resolution.ok ? resolution.resolved.modelId : undefined,
      params: nodeParams(node, capability, resolution.ok ? {
        id: resolution.resolved.modelId,
        capability: resolution.resolved.capability,
      } : undefined, { runs: input.runs, doc: input.doc }),
    };
  }
  // promptHashes 留空：computeCacheKey 会退回到节点自身的 prompt/text，
  // 上游文本内容已经通过 inputHashes（上游选中资产）进入键中。
  return { styleGuide: input.styleGuide, runs: input.runs, runtime, promptHashes: {} };
}

export function mergeRunRecord(
  runs: Record<string, RunRecord>,
  incoming: RunRecord,
): Record<string, RunRecord> | undefined {
  const previous = runs[incoming.id];
  if (previous && TERMINAL_RUN_STATUSES.includes(previous.status) && !TERMINAL_RUN_STATUSES.includes(incoming.status)) {
    return undefined;
  }
  return { ...runs, [incoming.id]: incoming };
}

export { capabilityOf };
