import { compilePrompt } from '../domain/prompts/compile';
import { composeParts, compileParts, composedNegative } from '../domain/prompts/compose';
import { instructionFor } from '../domain/nodes/templates';
import { inlineUpstreamNegative } from '../domain/graph/upstreamNegative';
import { effectiveCapability } from '../domain/providers/routing';
import { isProviderConnected } from '../domain/providers/providerCatalog';
import type { BoardDoc, BoardNode, PromptSnapshot, ProviderProfile, StyleGuide } from '../domain/types';

/**
 * 提示词预览。
 *
 * 拼法与运行时完全一致（composeParts）：正文、项目风格、节点槽位、节点规范，
 * 四段都在预览里，否则用户看到的和真正发出去的不是一回事。
 *
 * capability 要传：图片与视频对同一风格的写法不同，预览不传就看不到视频那版，
 * 用户按预览调的东西和实际发出去的仍然不一样。
 */
export function promptPreview(
  node: BoardNode,
  styleGuide?: StyleGuide,
  doc?: BoardDoc,
  capability?: string,
): PromptSnapshot {
  const template = String(node.data.prompt ?? node.data.text ?? '');
  const lockedText = node.data.promptLocked ? String(node.data.promptOverride ?? '') : undefined;
  const parts = composeParts({
    template,
    instruction: instructionFor(node, doc),
    node,
    styleGuide,
    capability,
  });
  // 上游负向端口：内联的那部分同步可取，一并算进来，
  // 免得预览里的负向比实际发出去的少一截。
  const upstream = doc ? inlineUpstreamNegative(doc, node.id) : [];
  return compileParts(
    parts,
    {
      variables: {},
      styleGuide,
      lockedText,
      negative: composedNegative(node, styleGuide, upstream),
    },
    node,
  );
}

const CAPABILITY_LABEL: Record<string, string> = {
  'text.chat': '文本生成',
  'image.generate': '图片生成',
  'image.edit': '图片编辑',
  'video.generate': '视频生成',
  'video.upscale': '画质增强',
  'video.dub': '视频翻配',
  'audio.tts': '语音合成',
};

export function capabilityLabel(capability: string): string {
  return CAPABILITY_LABEL[capability] ?? capability;
}

export { runCapability as capabilityForNode } from '../domain/run/runtime';

export interface ModelOption {
  providerId: string;
  providerName: string;
  modelId: string;
  modelName: string;
}

/**
 * 可选模型：只取已接入供应商提供的那些。
 *
 * 没保存 Key 的供应商不参与：模型列表里摆一个跑不起来的选项，
 * 用户选完才在运行时报「没有可用供应商」，等于把问题往后拖。
 * 口径与 OpenCode 一致：模型选择器只显示已连接供应商的模型。
 */
export function modelOptions(profiles: ProviderProfile[], capability: string): ModelOption[] {
  const options: ModelOption[] = [];
  for (const profile of profiles) {
    if (!profile.enabled) continue;
    if (!isProviderConnected(profile)) continue;
    for (const model of profile.models) {
      if (model.enabled === false) continue;
      if (!effectiveCapability(model.id, model, capability)) continue;
      options.push({
        providerId: profile.id,
        providerName: profile.name,
        modelId: model.id,
        modelName: model.displayName,
      });
    }
  }
  return options;
}

export interface ModelChoice {
  modelId: string;
  modelName: string;
  /** 提供这个模型的供应商（按路由顺序）。 */
  providers: Array<{ providerId: string; providerName: string }>;
}

/**
 * 按规范模型聚合的可选项。
 *
 * 节点只记「模型 + 可选供应商」：供应商为空就是自动路由。
 */
export function modelChoices(profiles: ProviderProfile[], capability: string): ModelChoice[] {
  const byModel = new Map<string, ModelChoice>();
  for (const option of modelOptions(profiles, capability)) {
    const existing = byModel.get(option.modelId);
    if (existing) {
      existing.providers.push({ providerId: option.providerId, providerName: option.providerName });
      continue;
    }
    byModel.set(option.modelId, {
      modelId: option.modelId,
      modelName: option.modelName,
      providers: [{ providerId: option.providerId, providerName: option.providerName }],
    });
  }
  return [...byModel.values()].sort((left, right) => left.modelName.localeCompare(right.modelName));
}
