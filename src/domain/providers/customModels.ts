import { capabilityProtocols } from './catalog';
import type { ProviderFamily } from './providerTemplates';
import type { ModelCapability, ModelConfig, ProtocolId } from '../types';

/**
 * 自定义模型的能力与协议默认值。
 *
 * 自定义供应商的模型不在内置目录里，没有现成的能力声明：用户得自己
 * 说清「这个模型干什么活、用什么协议」。这里给出各能力的合理默认值，
 * 免得让用户去填 inputTransport 这种实现细节。
 */
export interface CustomCapabilityOption {
  capability: string;
  label: string;
  /** 这类能力常用的协议，按推荐顺序。 */
  protocols: ProtocolId[];
  inputTransport: Array<'dataUrl' | 'publicUrl' | 'upload' | 'multipart'>;
  async: boolean;
}

export const CUSTOM_CAPABILITIES: CustomCapabilityOption[] = [
  {
    capability: 'text.chat',
    label: '文本生成',
    protocols: ['openai-chat', 'openai-responses', 'anthropic-messages'],
    inputTransport: ['dataUrl'],
    async: false,
  },
  {
    capability: 'image.generate',
    label: '图片生成',
    protocols: ['openai-images', 'qwen-image', 'banana-image'],
    inputTransport: ['dataUrl', 'multipart', 'publicUrl'],
    async: false,
  },
  {
    capability: 'image.edit',
    label: '图片编辑',
    protocols: ['openai-images', 'qwen-image', 'banana-image'],
    inputTransport: ['dataUrl', 'multipart', 'publicUrl'],
    async: false,
  },
  {
    capability: 'video.generate',
    label: '视频生成',
    protocols: ['minimax-video', 'seedance-video', 'magi-video', 'magi-relay-video'],
    inputTransport: ['publicUrl'],
    async: true,
  },
  {
    capability: 'audio.tts',
    label: '语音合成',
    protocols: ['openai-audio', 'minimax-tts', 'mimo-tts'],
    inputTransport: ['dataUrl'],
    async: false,
  },
  {
    capability: 'video.dub',
    label: '视频翻配',
    protocols: ['ark-audio-dub'],
    inputTransport: ['publicUrl'],
    async: false,
  },
];

export function customCapabilityOption(capability: string): CustomCapabilityOption | undefined {
  return CUSTOM_CAPABILITIES.find((option) => option.capability === capability);
}

/**
 * 按用户填的模型 id 生成一条绑定。
 *
 * 绑定上的能力声明就是路由依据：后端展开候选时只看绑定，
 * 所以这里声明清楚，模型就能被正常调用。
 */
export function customModelBinding(
  modelId: string,
  capabilities: string[],
  protocol: ProtocolId,
): ModelConfig {
  const declared = capabilities.map((capability) => {
    const option = customCapabilityOption(capability);
    // 所选协议未必适用于每个能力（文本和视频的协议族不同），
    // 不适用时退到该能力的第一个通用协议。
    const protocols = option?.protocols ?? [];
    const usable = protocols.includes(protocol) ? protocol : protocols[0];
    return {
      capability,
      inputTransport: option?.inputTransport ?? ['dataUrl'],
      async: option?.async ?? false,
      protocols: usable ? [usable] : [],
    };
  });
  return {
    id: modelId,
    displayName: modelId,
    vendor: '自定义',
    capabilities: declared,
    protocols: Object.fromEntries(declared
      .filter((item) => item.protocols.length > 0)
      .map((item) => [item.capability, item.protocols[0]])),
    priority: 100,
    enabled: true,
  };
}

/**
 * 某个模型在某能力下可选的协议。
 *
 * 目录里的模型用目录推荐的协议；自定义模型没有目录，
 * 用绑定里声明的协议，再退到该能力的通用协议。
 */
export function protocolOptionsFor(model: ModelConfig, capability: string): ProtocolId[] {
  const catalog = capabilityProtocols(model.id, capability);
  if (catalog.length) return catalog;
  const own = model.capabilities.find((item) => item.capability === capability)?.protocols ?? [];
  if (own.length) return own;
  return customCapabilityOption(capability)?.protocols ?? [];
}

/**
 * 从模型 id 猜它干什么活。
 *
 * 拉回来的模型 id 只有一串字符，能力得靠关键词推：语音、视频、图片，
 * 其余一律按文本对话处理——文本是最通用也最不会出错的默认。
 */
export function guessCapabilityOfModel(modelId: string): string {
  const id = modelId.toLowerCase();
  if (/tts|speech|voice|audio|talk/.test(id)) return 'audio.tts';
  if (/video|t2v|i2v|seedance|hailuo|veo|kling|wan2|magi/.test(id)) return 'video.generate';
  if (/image|img|flux|stable-diffusion|seedream|dall|midjourney|ideogram|banana|imagen|qwen-image/.test(id)) {
    return 'image.generate';
  }
  return 'text.chat';
}

/**
 * 按供应商家族选协议。
 *
 * 同一个能力在不同家的接口不一样：图片有 OpenAI / 通义 / Gemini 三套，
 * 视频有 MiniMax / 火山两套。判断不了时返回 undefined，让调用方跳过
 * 这个模型——绑错协议比不绑更糟，调用会直接失败。
 */
export function guessProtocolFor(capability: string, family: ProviderFamily): ProtocolId | undefined {
  switch (capability) {
    case 'text.chat':
      return family === 'anthropic' ? 'anthropic-messages' : 'openai-chat';
    case 'image.generate':
    case 'image.edit':
      if (family === 'gemini') return 'banana-image';
      if (family === 'qwen') return 'qwen-image';
      return 'openai-images';
    case 'video.generate':
      if (family === 'minimax') return 'minimax-video';
      if (family === 'seedance') return 'seedance-video';
      if (family === 'magi') return 'magi-video';
      if (family === 'magi-relay') return 'magi-relay-video';
      return undefined;
    case 'audio.tts':
      if (family === 'minimax') return 'minimax-tts';
      if (family === 'mimo') return 'mimo-tts';
      return 'openai-audio';
    case 'video.dub':
      // 翻配目前只有火山方舟这一套协议。
      if (family === 'seedance') return 'ark-audio-dub';
      return undefined;
    default:
      return undefined;
  }
}

/**
 * 给一个拉回来的模型 id 生成绑定。
 *
 * 目录里有的模型不用猜：目录已经声明了能力和协议，这里只处理目录外的
 * 模型——猜不出能力或协议时返回 undefined，跳过它而不是绑一个错的。
 */
export function guessModelBinding(
  modelId: string,
  family: ProviderFamily,
  displayName?: string,
): ModelConfig | undefined {
  const capability = guessCapabilityOfModel(modelId);
  const protocol = guessProtocolFor(capability, family);
  if (!protocol) return undefined;
  const binding = customModelBinding(modelId, [capability], protocol);
  return {
    ...binding,
    displayName: displayName || binding.displayName,
    vendor: '自定义',
  };
}
