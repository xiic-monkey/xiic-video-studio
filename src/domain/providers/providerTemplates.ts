import type { ProtocolId } from '../types';

/**
 * 供应商家族。
 *
 * 决定两件事：拉模型列表时用哪种请求风格，以及遇到目录外的模型时
 * 怎么推断它的能力和协议。
 */
export type ProviderFamily =
  | 'openai'      // OpenAI 兼容：/v1/models + Bearer
  | 'anthropic'   // Anthropic Messages：/v1/models + x-api-key
  | 'gemini'      // Google Gemini：/v1beta/models + key 查询参数
  | 'minimax'     // MiniMax：官方视频 / 语音协议
  | 'qwen'        // 阿里百炼：万相图片协议
  | 'seedance'    // 火山方舟：Seedance 视频协议
  | 'magi'        // Sand.ai：MAGI-2 方舟 Ark 兼容视频协议
  | 'magi-relay'  // MAGI-2 中转：统一异步视频协议
  | 'mimo';       // 小米 MiMo：MiMo 语音协议

/** 供应商分类：目录弹窗按它分组显示。 */
export type ProviderCategory = 'official' | 'subscription' | 'aggregator';

export const PROVIDER_CATEGORY_LABELS: Record<ProviderCategory, string> = {
  official: '官方直连',
  subscription: '订阅套餐',
  aggregator: '聚合 / 中转',
};

export const PROVIDER_CATEGORY_ORDER: ProviderCategory[] = ['official', 'subscription', 'aggregator'];

/** 目录里没有的模型建议：模型 id + 能力 + 协议。 */
export interface ProviderTemplateModel {
  id: string;
  /** 这家供应商下该模型用哪个协议。 */
  protocol: ProtocolId;
  /** 目录外模型的能力声明（text.chat / image.generate / video.generate / audio.tts）。 */
  capability?: string;
  displayName?: string;
}

/**
 * 一条内置供应商目录。
 *
 * 目录内模型不在这里写：模型目录（catalog.ts）里 suggestedProviders 的
 * name + baseUrl 命中时自动关联，目录升级即自动多出新模型。
 * 这里只写两件事——目录没收录的模型建议，以及这家的接口家族。
 */
export interface ProviderTemplate {
  id: string;
  name: string;
  baseUrl: string;
  authType: 'bearer' | 'header';
  family: ProviderFamily;
  category: ProviderCategory;
  /** 一句话说明：计费方式、专用地址、注意事项。 */
  note?: string;
  /** 目录外模型建议。 */
  models: ProviderTemplateModel[];
}

const CHAT = 'text.chat';
const TTS = 'audio.tts';

/**
 * 内置供应商清单。
 *
 * 覆盖三类：官方直连、订阅套餐（Token Plan / Coding Plan 这类）、
 * 聚合中转。订阅套餐与按量往往共用同一个地址，只是计费与模型权限不同，
 * 所以这里显式标注，避免用户以为不支持。
 */
export const PROVIDER_TEMPLATES: ProviderTemplate[] = [
  // ---------- 官方直连：海外 ----------
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    note: '按量计费。ChatGPT Plus / Pro 订阅不开放 API，请用 API Key。',
    models: [],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    baseUrl: 'https://api.anthropic.com',
    authType: 'header',
    family: 'anthropic',
    category: 'official',
    note: '按量计费。Claude Pro / Max 订阅也不开放 API。',
    models: [],
  },
  {
    id: 'google-gemini',
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    authType: 'bearer',
    family: 'gemini',
    category: 'official',
    note: 'Google AI Studio 密钥。图片走原生接口，文本走下面的 OpenAI 兼容地址。',
    models: [],
  },
  {
    id: 'google-gemini-openai',
    name: 'Google Gemini（OpenAI 兼容）',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    note: 'Gemini 文本模型的 OpenAI 兼容入口，和 OpenAI SDK 完全一致。',
    models: [
      { id: 'gemini-3-pro-preview', protocol: 'openai-chat', capability: CHAT, displayName: 'Gemini 3 Pro' },
      { id: 'gemini-2.5-pro', protocol: 'openai-chat', capability: CHAT, displayName: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.5-flash', protocol: 'openai-chat', capability: CHAT, displayName: 'Gemini 2.5 Flash' },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    note: '按量计费，兼容 OpenAI 接口。',
    models: [
      { id: 'deepseek-chat', protocol: 'openai-chat', capability: CHAT, displayName: 'DeepSeek Chat' },
      { id: 'deepseek-reasoner', protocol: 'openai-chat', capability: CHAT, displayName: 'DeepSeek Reasoner' },
    ],
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    baseUrl: 'https://api.x.ai',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    models: [
      { id: 'grok-4', protocol: 'openai-chat', capability: CHAT, displayName: 'Grok 4' },
      { id: 'grok-4-fast', protocol: 'openai-chat', capability: CHAT, displayName: 'Grok 4 Fast' },
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    baseUrl: 'https://api.mistral.ai',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    models: [
      { id: 'mistral-large-latest', protocol: 'openai-chat', capability: CHAT, displayName: 'Mistral Large' },
      { id: 'mistral-small-latest', protocol: 'openai-chat', capability: CHAT, displayName: 'Mistral Small' },
    ],
  },
  {
    id: 'groq',
    name: 'Groq',
    baseUrl: 'https://api.groq.com',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    note: '免费额度较高的推理服务，OpenAI 兼容。',
    models: [
      { id: 'llama-3.3-70b-versatile', protocol: 'openai-chat', capability: CHAT, displayName: 'Llama 3.3 70B' },
    ],
  },
  {
    id: 'together',
    name: 'Together AI',
    baseUrl: 'https://api.together.xyz',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    models: [
      { id: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', protocol: 'openai-chat', capability: CHAT, displayName: 'Llama 3.3 70B Turbo' },
    ],
  },

  // ---------- 官方直连：国内 ----------
  {
    id: 'aliyun-bailian',
    name: '阿里百炼',
    baseUrl: 'https://dashscope.aliyuncs.com',
    authType: 'bearer',
    family: 'qwen',
    category: 'official',
    note: '通义千问 / 通义万相 / Qwen-Omni 都在这里，按量计费。',
    models: [
      { id: 'qwen-max', protocol: 'openai-chat', capability: CHAT, displayName: 'Qwen Max' },
      { id: 'qwen-plus', protocol: 'openai-chat', capability: CHAT, displayName: 'Qwen Plus' },
    ],
  },
  {
    id: 'volcengine-ark',
    name: '火山方舟',
    baseUrl: 'https://ark.cn-beijing.volces.com',
    authType: 'bearer',
    family: 'seedance',
    category: 'official',
    note: '豆包 Seedream 图片、Seedance 视频、Seed Audio 视频翻配、方舟大模型。',
    models: [
      { id: 'doubao-seed-1-6', protocol: 'openai-chat', capability: CHAT, displayName: '豆包 Seed 1.6' },
    ],
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    models: [
      { id: 'glm-4.6', protocol: 'openai-chat', capability: CHAT, displayName: 'GLM 4.6' },
      { id: 'glm-4.5-air', protocol: 'openai-chat', capability: CHAT, displayName: 'GLM 4.5 Air' },
    ],
  },
  {
    id: 'moonshot',
    name: '月之暗面 Kimi',
    baseUrl: 'https://api.moonshot.cn',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    models: [
      { id: 'kimi-k2-turbo-preview', protocol: 'openai-chat', capability: CHAT, displayName: 'Kimi K2 Turbo' },
      { id: 'moonshot-v1-8k', protocol: 'openai-chat', capability: CHAT, displayName: 'Moonshot v1 8K' },
    ],
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    baseUrl: 'https://api.minimax.io',
    authType: 'bearer',
    family: 'minimax',
    category: 'official',
    note: '海外站。视频与语音用 MiniMax 原生接口，文本走 OpenAI 兼容。',
    models: [
      { id: 'MiniMax-M2', protocol: 'openai-chat', capability: CHAT, displayName: 'MiniMax M2' },
    ],
  },
  {
    id: 'minimax-cn',
    name: 'MiniMax CN',
    baseUrl: 'https://api.minimaxi.com',
    authType: 'bearer',
    family: 'minimax',
    category: 'official',
    note: '国内站。开放平台按量与 Token Plan 订阅共用此地址，填套餐 Key 即可。',
    models: [
      { id: 'MiniMax-M2', protocol: 'openai-chat', capability: CHAT, displayName: 'MiniMax M2' },
      { id: 'MiniMax-M2.1', protocol: 'openai-chat', capability: CHAT, displayName: 'MiniMax M2.1' },
      { id: 'speech-2.8-hd', protocol: 'minimax-tts', capability: TTS, displayName: 'Speech 2.8 HD' },
    ],
  },
  {
    id: 'xiaomi-mimo',
    name: '小米 MiMo',
    baseUrl: 'https://api.xiaomimimo.com',
    authType: 'bearer',
    family: 'mimo',
    category: 'official',
    models: [],
  },
  {
    id: 'sand-ai',
    name: 'Sand.ai',
    baseUrl: 'https://api.sand.ai',
    authType: 'bearer',
    family: 'magi',
    category: 'official',
    note: 'MAGI-2 官方平台，走方舟 Ark 兼容端点。商用权限目前是邀请制，自助充值也未开放。',
    models: [
      { id: 'magi-2', protocol: 'magi-video', capability: 'video.generate', displayName: 'MAGI-2' },
    ],
  },
  {
    id: 'baidu-qianfan',
    name: '百度千帆',
    baseUrl: 'https://qianfan.baidubce.com/v2',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    models: [
      { id: 'ernie-4.5-turbo-128k', protocol: 'openai-chat', capability: CHAT, displayName: 'ERNIE 4.5 Turbo' },
      { id: 'ernie-4.5-8k-preview', protocol: 'openai-chat', capability: CHAT, displayName: 'ERNIE 4.5 8K' },
    ],
  },
  {
    id: 'tencent-hunyuan',
    name: '腾讯混元',
    baseUrl: 'https://api.hunyuan.cloud.tencent.com',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    models: [
      { id: 'hunyuan-turbos', protocol: 'openai-chat', capability: CHAT, displayName: '混元 TurboS' },
      { id: 'hunyuan-t1', protocol: 'openai-chat', capability: CHAT, displayName: '混元 T1' },
    ],
  },
  {
    id: 'stepfun',
    name: '阶跃星辰',
    baseUrl: 'https://api.stepfun.com',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    models: [
      { id: 'step-3-405b', protocol: 'openai-chat', capability: CHAT, displayName: 'Step 3 405B' },
    ],
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn',
    authType: 'bearer',
    family: 'openai',
    category: 'official',
    note: '一站式托管多家开源模型，也有按量与套餐额度。',
    models: [
      { id: 'deepseek-ai/DeepSeek-V3', protocol: 'openai-chat', capability: CHAT, displayName: 'DeepSeek V3' },
      { id: 'Qwen/Qwen3-235B-A22B-Instruct-2507', protocol: 'openai-chat', capability: CHAT, displayName: 'Qwen3 235B A22B' },
    ],
  },

  // ---------- 订阅套餐 ----------
  {
    id: 'minimax-token-plan',
    name: 'MiniMax Token Plan（订阅）',
    baseUrl: 'https://api.minimaxi.com',
    authType: 'bearer',
    family: 'minimax',
    category: 'subscription',
    note: '国内 Token Plan 订阅套餐：地址与开放平台一致，填套餐下发的 Key。套餐内模型以获取模型列表为准。',
    models: [
      { id: 'MiniMax-M2', protocol: 'openai-chat', capability: CHAT, displayName: 'MiniMax M2' },
      { id: 'MiniMax-M2.1', protocol: 'openai-chat', capability: CHAT, displayName: 'MiniMax M2.1' },
    ],
  },
  {
    id: 'zhipu-coding-plan',
    name: '智谱 GLM Coding Plan（订阅）',
    baseUrl: 'https://open.bigmodel.cn/api/coding/paas/v4',
    authType: 'bearer',
    family: 'openai',
    category: 'subscription',
    note: 'GLM Coding Plan 专用地址，与按量地址不同；Claude Code / OpenCode 等工具直接用。',
    models: [
      { id: 'glm-4.6', protocol: 'openai-chat', capability: CHAT, displayName: 'GLM 4.6' },
      { id: 'glm-4.5-air', protocol: 'openai-chat', capability: CHAT, displayName: 'GLM 4.5 Air' },
    ],
  },
  {
    id: 'aliyun-coding-plan',
    name: '阿里百炼 Coding Plan（订阅）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    authType: 'bearer',
    family: 'openai',
    category: 'subscription',
    note: '百炼 Coding Plan 专用兼容地址，填套餐 Key；模型清单以套餐为准。',
    models: [
      { id: 'qwen3-coder-plus', protocol: 'openai-chat', capability: CHAT, displayName: 'Qwen3 Coder Plus' },
      { id: 'qwen3-coder-flash', protocol: 'openai-chat', capability: CHAT, displayName: 'Qwen3 Coder Flash' },
    ],
  },
  {
    id: 'kimi-coding',
    name: '月之暗面 Kimi 编程套餐',
    baseUrl: 'https://api.moonshot.cn',
    authType: 'bearer',
    family: 'openai',
    category: 'subscription',
    note: 'Kimi 订阅套餐与按量共用地址，填套餐 Key；模型权限以套餐为准。',
    models: [
      { id: 'kimi-k2-turbo-preview', protocol: 'openai-chat', capability: CHAT, displayName: 'Kimi K2 Turbo' },
    ],
  },

  // ---------- 聚合 / 中转 ----------
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    authType: 'bearer',
    family: 'openai',
    category: 'aggregator',
    note: '一个 Key 调多家模型，按模型前缀路由。',
    models: [
      { id: 'openai/gpt-4o', protocol: 'openai-chat', capability: CHAT, displayName: 'GPT-4o' },
      { id: 'anthropic/claude-3.5-sonnet', protocol: 'openai-chat', capability: CHAT, displayName: 'Claude 3.5 Sonnet' },
    ],
  },
  {
    id: '302ai',
    name: '302.AI',
    baseUrl: 'https://api.302.ai',
    authType: 'bearer',
    family: 'openai',
    category: 'aggregator',
    note: '国内中转站，OpenAI 兼容，一个 Key 打通多家模型与支付。',
    models: [
      { id: 'gpt-4o', protocol: 'openai-chat', capability: CHAT, displayName: 'GPT-4o' },
      { id: 'claude-3-5-sonnet-20241022', protocol: 'openai-chat', capability: CHAT, displayName: 'Claude 3.5 Sonnet' },
    ],
  },
  {
    id: 'modelscope',
    name: '魔搭 ModelScope',
    baseUrl: 'https://api-inference.modelscope.cn',
    authType: 'bearer',
    family: 'openai',
    category: 'aggregator',
    note: '阿里魔搭推理服务，有免费额度。',
    models: [
      { id: 'Qwen/Qwen3-235B-A22B-Instruct-2507', protocol: 'openai-chat', capability: CHAT, displayName: 'Qwen3 235B A22B' },
    ],
  },
  {
    id: 'novita',
    name: 'Novita AI',
    baseUrl: 'https://api.novita.ai/v3/openai',
    authType: 'bearer',
    family: 'openai',
    category: 'aggregator',
    note: '聚合平台，模型较多，建议接入后用「获取模型列表」挑。',
    models: [],
  },
  {
    id: 'magi-relay',
    name: 'MAGI-2 中转',
    baseUrl: 'https://api.seedrouter.ai',
    authType: 'bearer',
    family: 'magi-relay',
    category: 'aggregator',
    note: 'MAGI-2 中转站，统一异步视频接口。文生 / 图生 / 全能参考分成三个模型 id，按需要接。',
    models: [
      { id: 'magi-2-text-to-video', protocol: 'magi-relay-video', capability: 'video.generate', displayName: 'MAGI-2 文生视频' },
      { id: 'magi-2-image-to-video', protocol: 'magi-relay-video', capability: 'video.generate', displayName: 'MAGI-2 图生视频' },
      { id: 'magi-2-reference-to-video', protocol: 'magi-relay-video', capability: 'video.generate', displayName: 'MAGI-2 全能参考' },
    ],
  },
];
