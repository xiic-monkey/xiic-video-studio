import type { ModelConfig, ProtocolId, ProviderKey, ProviderProfile } from '../types';
import { CATALOG, catalogModel } from './catalog';
import { PROVIDER_TEMPLATES } from './providerTemplates';
import type { ProviderCategory, ProviderFamily, ProviderTemplate, ProviderTemplateModel } from './providerTemplates';

export type { ProviderCategory, ProviderFamily, ProviderTemplate, ProviderTemplateModel };

/**
 * 供应商目录。
 *
 * 内置清单在 providerTemplates.ts：一家供应商 = 一份 Base URL、鉴权方式、
 * 接口家族和一份模型建议。模型目录（catalog.ts）里 suggestedProviders 的
 * name + baseUrl 命中清单时，目录里的模型自动并进来——目录升级即自动多出
 * 新模型，清单不必跟着改。
 */

/** 协议能干什么活：一个协议可能对应多个能力（比如图片协议既能生图也能改图）。 */
const PROTOCOL_CAPABILITIES: Record<ProtocolId, string[]> = {
  'openai-chat': ['text.chat'],
  'openai-responses': ['text.chat'],
  'anthropic-messages': ['text.chat'],
  'openai-images': ['image.generate', 'image.edit'],
  'qwen-image': ['image.generate', 'image.edit'],
  'banana-image': ['image.generate', 'image.edit'],
  'openai-audio': ['audio.tts'],
  'minimax-tts': ['audio.tts'],
  'mimo-tts': ['audio.tts'],
  'minimax-video': ['video.generate'],
  'seedance-video': ['video.generate'],
  'magi-video': ['video.generate'],
  'magi-relay-video': ['video.generate'],
  'volc-enhance-video': ['video.upscale'],
  'ark-audio-dub': ['video.dub'],
};

/** 协议对应的主能力：目录外的模型只有协议时，用它推断能力。 */
export function primaryCapabilityOf(protocol: ProtocolId): string {
  return PROTOCOL_CAPABILITIES[protocol]?.[0] ?? 'text.chat';
}

/** 协议对应的全部能力。 */
export function capabilitiesOfProtocol(protocol: ProtocolId): string[] {
  return PROTOCOL_CAPABILITIES[protocol] ?? ['text.chat'];
}

/** 协议家族：由目录里出现的协议反推供应商的接口风格。 */
function familyOfProtocols(protocols: ProtocolId[]): ProviderFamily {
  if (protocols.includes('minimax-video') || protocols.includes('minimax-tts')) return 'minimax';
  if (protocols.includes('seedance-video')) return 'seedance';
  if (protocols.includes('magi-video')) return 'magi';
  if (protocols.includes('magi-relay-video')) return 'magi-relay';
  if (protocols.includes('qwen-image')) return 'qwen';
  if (protocols.includes('banana-image')) return 'gemini';
  if (protocols.includes('mimo-tts')) return 'mimo';
  if (protocols.includes('anthropic-messages')) return 'anthropic';
  return 'openai';
}

/** 模型目录里派生出来的供应商条目。 */
function catalogTemplates(): ProviderTemplate[] {
  const byProvider = new Map<string, ProviderTemplate>();
  for (const model of CATALOG) {
    for (const suggestion of model.suggestedProviders ?? []) {
      const key = `${suggestion.name}|${suggestion.baseUrl}`;
      let template = byProvider.get(key);
      if (!template) {
        template = {
          id: '',
          name: suggestion.name,
          baseUrl: suggestion.baseUrl,
          authType: suggestion.authType ?? 'bearer',
          family: 'openai',
          category: 'official',
          models: [],
        };
        byProvider.set(key, template);
      }
      if (!template.models.some((item) => item.id === model.id)) {
        template.models.push({ id: model.id, protocol: suggestion.protocol });
      }
    }
  }
  return [...byProvider.values()].map((template) => {
    const slug = template.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      ...template,
      family: familyOfProtocols(template.models.map((item) => item.protocol)),
      // 中文名没有可用 slug，退回主机名；再不行就给一个稳定序号。
      id: slug ? `custom-${slug}` : `custom-${hostOf(template.baseUrl).replace(/[^a-z0-9]+/g, '-') || 'provider'}`,
    };
  });
}

/**
 * 全部供应商目录条目。
 *
 * 静态清单打底，模型目录派生补齐：清单里没有但目录里出现的供应商
 * 也会出现（不会因为清单没更新就看不到），清单里有的则把目录模型并进去。
 */
export function providerTemplates(): ProviderTemplate[] {
  const merged = new Map<string, ProviderTemplate>();
  for (const template of PROVIDER_TEMPLATES) {
    merged.set(template.id, { ...template, models: [...template.models] });
  }
  for (const derived of catalogTemplates()) {
    const existing = [...merged.values()].find(
      (template) => template.name === derived.name && template.baseUrl === derived.baseUrl,
    );
    if (existing) {
      for (const model of derived.models) {
        if (!existing.models.some((item) => item.id === model.id)) existing.models.push(model);
      }
      continue;
    }
    merged.set(derived.id, derived);
  }
  // 按目录 id 排：中文名排在英文字母前面会显得乱，按 id 排出来是一张稳定的清单。
  return [...merged.values()].sort((left, right) => left.id.localeCompare(right.id));
}

export function providerTemplate(templateIdValue: string): ProviderTemplate | undefined {
  return providerTemplates().find((template) => template.id === templateIdValue);
}

/** 找一份已有配置对应的目录条目：先按 id，再按名称 + Base URL。 */
export function templateForProfile(profile: ProviderProfile): ProviderTemplate | undefined {
  const templates = providerTemplates();
  return templates.find((template) => template.id === profile.id)
    ?? templates.find((template) => template.name === profile.name && template.baseUrl === profile.baseUrl);
}

/** id 已被占用时加后缀，避免新增供应商覆盖已有配置。 */
export function uniqueProviderId(base: string, existingIds: string[]): string {
  if (!existingIds.includes(base)) return base;
  let index = 2;
  while (existingIds.includes(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

/** 用户自定义的供应商：自建网关、中转站、本地推理服务等。 */
export interface CustomProviderInput {
  name: string;
  baseUrl: string;
  authType: 'bearer' | 'header';
}

/** 转成只含小写字母数字和连字符的 slug；中文名会得到空串。 */
function asciiSlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** Base URL 的主机名：中文名没有可用 slug 时拿它顶上。 */
function hostOf(baseUrl: string): string {
  return baseUrl.trim().replace(/^[a-z]+:\/\//i, '').split(/[/?#]/)[0] ?? '';
}

/**
 * 按用户填的信息生成一家自定义供应商。
 *
 * 目录里没有的供应商（自建网关、中转站、本地推理服务）走这里：
 * 用户自己给 Base URL 和鉴权方式，模型之后再往里加。
 * 协议一律按 OpenAI 兼容处理，所以测试连接走 /v1/models 那条路。
 */
export function profileFromCustom(
  input: CustomProviderInput,
  existingIds: string[],
): ProviderProfile {
  const name = input.name.trim() || '自定义供应商';
  const baseUrl = input.baseUrl.trim();
  // id 要稳定：同一个地址再添加一次也该指向同一家，别每次都随机。
  const base = asciiSlug(name) || asciiSlug(hostOf(baseUrl)) || `provider-${Math.random().toString(36).slice(2, 8)}`;
  const id = uniqueProviderId(base, existingIds);
  return {
    schemaVersion: 2,
    id,
    name,
    adapter: 'openai-compatible',
    baseUrl,
    auth: { type: input.authType, keyRef: `provider/${id}` },
    keys: [{
      id: 'default',
      label: '默认 Key',
      keyRef: `provider/${id}/key/default`,
      enabled: true,
      status: 'active',
      hasSecret: false,
    }],
    models: [],
    enabled: true,
  };
}

/** 这家是不是自定义供应商（不在内置目录里）。 */
export function isCustomProvider(profile: ProviderProfile): boolean {
  return !templateForProfile(profile);
}

/**
 * 供应商的 Key 列表。
 *
 * 旧版 profile 只有一个 Key 字段，这里补成一条记录，两种结构一套口径。
 */
export function normalizedKeys(profile: ProviderProfile): ProviderKey[] {
  if (profile.keys?.length) return profile.keys;
  return [{
    id: 'default',
    label: '默认 Key',
    keyRef: profile.auth.keyRef,
    enabled: true,
    status: 'active',
    hasSecret: profile.hasKey,
  }];
}

/**
 * 供应商是否「已接入」。
 *
 * 口径：至少有一个可用 Key（已保存密钥、没有失效、也没有被禁用）。
 * 和 OpenCode 判定 provider 是否 connected 一样：没有凭据的供应商
 * 不该出现在模型列表里，否则用户会选到一个跑不起来的模型。
 */
export function isProviderConnected(profile: ProviderProfile): boolean {
  if (!profile.enabled) return false;
  return normalizedKeys(profile).some((key) =>
    key.enabled !== false && key.status !== 'invalid' && key.hasSecret === true);
}

/** 已接入的供应商提供的模型 id 集合。 */
export function connectedModelIds(profiles: ProviderProfile[]): Set<string> {
  const ids = new Set<string>();
  for (const profile of profiles) {
    if (!isProviderConnected(profile)) continue;
    for (const model of profile.models) {
      if (model.enabled === false) continue;
      ids.add(model.id);
    }
  }
  return ids;
}

/** 目录外的模型：按模板给的能力与协议生成一条绑定。 */
function customBinding(item: ProviderTemplateModel, vendor: string): ModelConfig {
  const capability = item.capability ?? primaryCapabilityOf(item.protocol);
  // 视频类能力都只收公网素材地址（翻配与视频生成一样），其余走 dataUrl。
  const publicInput = capability === 'video.generate' || capability === 'video.dub';
  return {
    id: item.id,
    displayName: item.displayName ?? item.id,
    vendor,
    capabilities: [{
      capability,
      inputTransport: publicInput ? ['publicUrl'] : ['dataUrl'],
      async: capability === 'video.generate',
      protocols: [item.protocol],
    }],
    protocols: { [capability]: item.protocol },
    priority: 100,
    enabled: true,
  };
}

/**
 * 按目录条目生成供应商配置草稿。
 *
 * 接入即绑定：选了供应商，它的模型就已经挂上（协议按目录建议），
 * 用户不必再逐个勾选——这正是 OpenCode 的做法：
 * 连上供应商，它的模型立刻可用。
 */
export function profileFromTemplate(template: ProviderTemplate, existingIds: string[]): ProviderProfile {
  const id = uniqueProviderId(template.id, existingIds);
  const profile: ProviderProfile = {
    schemaVersion: 2,
    id,
    name: template.name,
    adapter: 'openai-compatible',
    baseUrl: template.baseUrl,
    auth: { type: template.authType, keyRef: `provider/${id}` },
    keys: [{
      id: 'default',
      label: '默认 Key',
      keyRef: `provider/${id}/key/default`,
      enabled: true,
      status: 'active',
      hasSecret: false,
    }],
    models: [],
    enabled: true,
  };
  for (const item of template.models) {
    const catalog = catalogModel(item.id);
    if (!catalog) {
      profile.models.push(customBinding(item, template.name));
      continue;
    }
    const protocols: Record<string, ProtocolId> = {};
    for (const capability of catalog.capabilities) protocols[capability.capability] = item.protocol;
    const binding: ModelConfig = {
      id: catalog.id,
      displayName: catalog.displayName,
      vendor: catalog.vendor,
      capabilities: catalog.capabilities,
      defaults: catalog.defaults,
      params: catalog.params,
      protocols,
      priority: 100,
      enabled: true,
    };
    profile.models.push(binding);
  }
  return profile;
}
