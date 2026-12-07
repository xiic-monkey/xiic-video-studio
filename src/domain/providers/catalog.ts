import type { CatalogModel, ModelCapability, ParamDef, ProtocolId } from '../types';

/** 全部内置协议：目录自检与协议标签以这份清单为准。 */
export const PROTOCOL_IDS: ProtocolId[] = [
  'openai-chat', 'openai-responses', 'anthropic-messages',
  'openai-images', 'qwen-image', 'banana-image',
  'openai-audio', 'minimax-tts', 'mimo-tts',
  'minimax-video', 'seedance-video',
  'magi-video', 'magi-relay-video',
  'volc-enhance-video',
  'ark-audio-dub',
];

const PROTOCOL_LABELS: Record<ProtocolId, string> = {
  'openai-chat': 'OpenAI Chat',
  'openai-responses': 'OpenAI Responses',
  'anthropic-messages': 'Anthropic Messages',
  'openai-images': 'OpenAI 图片',
  'qwen-image': '通义万相图片',
  'banana-image': 'Nano Banana 图片',
  'openai-audio': 'OpenAI 音频',
  'minimax-tts': 'MiniMax 语音合成',
  'mimo-tts': 'MiMo 语音合成',
  'minimax-video': 'MiniMax 视频',
  'seedance-video': 'Seedance 视频',
  'magi-video': 'MAGI-2 视频（Ark 兼容）',
  'magi-relay-video': 'MAGI-2 视频（中转）',
  'volc-enhance-video': '火山画质增强',
  'ark-audio-dub': 'Seed Audio 视频翻配',
};

/** 协议的中文标签。 */
export function protocolLabel(protocol: ProtocolId): string {
  return PROTOCOL_LABELS[protocol] ?? protocol;
}

const TEXT_PARAMS: ParamDef[] = [
  { key: 'temperature', label: '温度', type: 'number', min: 0, max: 2, step: 0.1, default: 0.7 },
  { key: 'maxTokens', label: '最大输出 tokens', type: 'number', min: 256, max: 32768, step: 256, default: 4096 },
];

/**
 * 文本协议能读取的参数。
 *
 * 只有协议真正支持的参数才允许下发：协议读不到的参数改了也没用，
 * 还会白白让缓存键失效（缓存键里含 params）。
 */
export const TEXT_PROTOCOL_PARAM_MAP: Record<string, string[]> = {
  'openai-chat': ['temperature', 'maxTokens'],
  'openai-responses': ['temperature', 'maxTokens'],
  'anthropic-messages': ['temperature', 'maxTokens'],
};

const RATIO_OPTIONS = (ratios: string[]) => ratios.map((value) => ({ label: value, value }));

const IMAGE_PARAMS: ParamDef[] = [
  {
    key: 'size', label: '尺寸', type: 'select',
    options: [
      { label: '1024x1024', value: '1024x1024' },
      { label: '1024x1536', value: '1024x1536' },
      { label: '1536x1024', value: '1536x1024' },
    ],
    default: '1024x1536',
  },
  { key: 'count', label: '生成数量', type: 'number', min: 1, max: 4, step: 1, default: 2 },
];

/**
 * GPT Image 系列的参数。
 *
 * complexity 是 GPT-Image-2.6 起才有的字段（控制渲染前的规划深度）：
 * 默认 auto 表示不下发，避免旧模型收到不认识的字段直接报错。
 */
const GPT_IMAGE_PARAMS: ParamDef[] = [
  ...IMAGE_PARAMS,
  {
    // gpt-image 系列的合法档位是 low / medium / high / auto。
    key: 'quality', label: '质量', type: 'select',
    options: [
      { label: 'auto（服务端默认）', value: 'auto' },
      { label: '低', value: 'low' },
      { label: '中', value: 'medium' },
      { label: '高', value: 'high' },
    ],
    default: 'auto',
  },
  {
    key: 'complexity', label: '复杂度', type: 'select',
    options: [
      { label: 'auto（服务端默认）', value: 'auto' },
      { label: '低', value: 'low' },
      { label: '中', value: 'medium' },
      { label: '高', value: 'high' },
    ],
    default: 'auto',
    help: '画面文字密集、布局复杂时提高复杂度，只换背景时调低可省 token。',
  },
];

/** Nano Banana 支持的画面比例：标准 10 种 + 4 种超宽幅。 */
const BANANA_RATIOS = [
  '1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9',
  '1:4', '4:1', '1:8', '8:1',
];

/**
 * Nano Banana 的图片参数。
 *
 * Nano Banana 每次只返回一张图：count 大于 1 时由适配器发多次请求再合并。
 * 分辨率档位 1K / 2K / 4K 与适配器 image_size 对齐。
 */
const BANANA_PARAMS: ParamDef[] = [
  {
    key: 'resolution', label: '分辨率', type: 'select',
    options: [
      { label: '1K', value: '1K' },
      { label: '2K', value: '2K' },
      { label: '4K', value: '4K' },
    ],
    default: '1K',
  },
  {
    key: 'aspectRatio', label: '画面比例', type: 'select',
    options: RATIO_OPTIONS(BANANA_RATIOS),
    default: '1:1',
  },
  { key: 'count', label: '生成数量', type: 'number', min: 1, max: 4, step: 1, default: 1 },
];

const VIDEO_PARAMS: ParamDef[] = [
  { key: 'duration', label: '时长（秒）', type: 'number', min: 4, max: 30, step: 1, default: 6 },
  {
    key: 'resolution', label: '分辨率', type: 'select',
    options: [
      { label: '720p', value: '720p' },
      { label: '1080p', value: '1080p' },
    ],
    default: '720p',
  },
  {
    key: 'aspectRatio', label: '画面比例', type: 'select',
    options: [
      { label: '16:9', value: '16:9' },
      { label: '9:16', value: '9:16' },
      { label: '1:1', value: '1:1' },
    ],
    default: '16:9',
  },
  { key: 'generateAudio', label: '生成原生音频', type: 'toggle', default: false },
];

/**
 * 画质增强（超分）参数。
 *
 * fps 不给默认值：不填就是「保持原片帧率」，填了才下发。
 * resolution 只列放大档：降档不是超分节点的用途。
 */
const UPSCALE_PARAMS: ParamDef[] = [
  {
    key: 'resolution', label: '目标分辨率', type: 'select',
    options: [
      { label: '720p', value: '720p' },
      { label: '1080p', value: '1080p' },
      { label: '2K', value: '2k' },
      { label: '4K', value: '4k' },
    ],
    default: '1080p',
  },
  { key: 'fps', label: '目标帧率（留空=保持原片）', type: 'number', min: 15, max: 120, step: 1 },
  {
    key: 'bitrateLevel', label: '码率档', type: 'select',
    options: [
      { label: '低（体积小）', value: 'low' },
      { label: '中', value: 'medium' },
      { label: '高（画质优先）', value: 'high' },
    ],
    default: 'medium',
  },
];

const AUDIO_PARAMS: ParamDef[] = [
  { key: 'voice', label: '音色', type: 'text', default: 'male-qn-qingse' },
  {
    key: 'format', label: '音频格式', type: 'select',
    options: [
      { label: 'MP3', value: 'mp3' },
      { label: 'WAV', value: 'wav' },
    ],
    default: 'mp3',
  },
  { key: 'speed', label: '语速', type: 'number', min: 0.5, max: 2, step: 0.1, default: 1 },
];

/** MiMo 的音色名和 MiniMax 不一样，默认音色不能共用。 */
const MIMO_AUDIO_PARAMS: ParamDef[] = AUDIO_PARAMS.map((param) => (
  param.key === 'voice' ? { ...param, default: 'mimo_default' } : param
));

/** Seedance 的画面比例：首尾帧/编辑/延长任务由适配器强制 adaptive。 */
const SEEDANCE_RATIOS = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16', 'adaptive'];

/**
 * Seedance 的参数。
 *
 * taskType 对应接口的 omni_reference_task_type：auto（模型自动判定）/
 * reference（参考生视频）/ edit（视频编辑）/ extend（视频延长）。
 * edit 与 extend 必须带参考视频，适配器会做前置校验。
 */
const SEEDANCE_PARAMS: ParamDef[] = [
  { key: 'duration', label: '时长（秒）', type: 'number', min: 4, max: 30, step: 1, default: 5 },
  {
    key: 'resolution', label: '分辨率', type: 'select',
    options: [
      { label: '480p', value: '480p' },
      { label: '720p', value: '720p' },
      { label: '1080p', value: '1080p' },
      { label: '4K', value: '4k' },
    ],
    default: '720p',
  },
  {
    key: 'aspectRatio', label: '画面比例', type: 'select',
    options: RATIO_OPTIONS(SEEDANCE_RATIOS),
    default: '9:16',
  },
  { key: 'generateAudio', label: '生成原生音频', type: 'toggle', default: true },
  {
    key: 'taskType', label: '任务类型', type: 'select',
    options: [
      { label: '自动判定', value: 'auto' },
      { label: '参考生视频', value: 'reference' },
      { label: '视频编辑', value: 'edit' },
      { label: '视频延长', value: 'extend' },
    ],
    default: 'auto',
    help: '视频编辑/视频延长需要接入参考视频；首尾帧任务会自动改用自适应比例。',
  },
];

/**
 * MAGI-2 的画面比例。
 *
 * 与 Seedance 有一处关键差异：MAGI-2 **没有 adaptive 这一档**，
 * 首尾帧任务也要如实发用户选的比例。目录里多列一档，适配器就会
 * 把一个接口不认的值发出去。
 */
const MAGI_RATIOS = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'];

/**
 * MAGI-2 的参数。
 *
 * 只有 1080p 一档分辨率，时长 4–30 秒，音画是同一次生成出来的
 * （原生音频默认开）。没有任务类型参数：MAGI-2 不支持编辑 / 延长。
 */
const MAGI_PARAMS: ParamDef[] = [
  { key: 'duration', label: '时长（秒）', type: 'number', min: 4, max: 30, step: 1, default: 5 },
  {
    key: 'resolution', label: '分辨率', type: 'select',
    options: [{ label: '1080p', value: '1080p' }],
    default: '1080p',
  },
  {
    key: 'aspectRatio', label: '画面比例', type: 'select',
    options: RATIO_OPTIONS(MAGI_RATIOS),
    default: '9:16',
  },
  { key: 'generateAudio', label: '生成原生音频', type: 'toggle', default: true },
];

/**
 * 视频翻配的目标语言（30 种）。
 *
 * 语言代码的大小写是接口认的：pt-BR / pt-PT / es-ES / es-MX 这几个带地区后缀，
 * 写成小写会被上游拒掉，所以这里照抄官方文档的表。
 */
export const DUB_TARGET_LANGUAGES: Array<{ label: string; value: string }> = [
  { label: '中文', value: 'zh' },
  { label: '英语', value: 'en' },
  { label: '日语', value: 'ja' },
  { label: '韩语', value: 'ko' },
  { label: '德语', value: 'de' },
  { label: '法语', value: 'fr' },
  { label: '葡萄牙语（巴西）', value: 'pt-BR' },
  { label: '葡萄牙语（葡萄牙）', value: 'pt-PT' },
  { label: '泰语', value: 'th' },
  { label: '印度尼西亚语', value: 'id' },
  { label: '越南语', value: 'vi' },
  { label: '马来语', value: 'ms' },
  { label: '菲律宾语', value: 'fil' },
  { label: '意大利语', value: 'it' },
  { label: '俄语', value: 'ru' },
  { label: '荷兰语', value: 'nl' },
  { label: '波兰语', value: 'pl' },
  { label: '土耳其语', value: 'tr' },
  { label: '瑞典语', value: 'sv' },
  { label: '西班牙语（西班牙）', value: 'es-ES' },
  { label: '西班牙语（墨西哥）', value: 'es-MX' },
  { label: '阿拉伯语', value: 'ar' },
  { label: '芬兰语', value: 'fi' },
  { label: '丹麦语', value: 'da' },
  { label: '挪威语', value: 'no' },
  { label: '捷克语', value: 'cs' },
  { label: '匈牙利语', value: 'hu' },
  { label: '希腊语', value: 'el' },
  { label: '罗马尼亚语', value: 'ro' },
  { label: '印地语', value: 'hi' },
];

/** 人声增强档位：压低背景音，让人声更突出。 */
export const DUB_ENHANCEMENT_OPTIONS: Array<{ label: string; value: string }> = [
  { label: '关闭', value: 'off' },
  { label: '轻度', value: 'low' },
  { label: '中度', value: 'medium' },
  { label: '重度', value: 'high' },
];

/**
 * 视频翻配的参数。
 *
 * 翻配没有提示词：模型自己听原片、翻译、配音，这里只给「翻成哪种语言」
 * 和「背景音压多狠」两个开关。
 */
const DUB_PARAMS: ParamDef[] = [
  {
    key: 'targetLanguage', label: '目标语言', type: 'select',
    options: DUB_TARGET_LANGUAGES,
    default: 'zh',
  },
  {
    key: 'dialogueEnhancement', label: '人声增强', type: 'select',
    options: DUB_ENHANCEMENT_OPTIONS,
    default: 'off',
    help: '压低背景音乐与环境音，让人声更突出；不额外计费',
  },
];

/**
 * 内置模型目录。新增模型只改这里，不改适配器代码。
 *
 * 目录里的 id 一律用官方 API 的真实模型 ID：目录同时是「创建供应商」时的
 * 建议值，填错 id 会直接调用失败。
 */
export const CATALOG: CatalogModel[] = [
  {
    id: 'gpt-6-astra',
    displayName: 'GPT-6 Astra',
    vendor: 'OpenAI',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1050000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat', 'openai-responses'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'OpenAI', baseUrl: 'https://api.openai.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'gpt-5.5',
    displayName: 'GPT-5.5',
    vendor: 'OpenAI',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat', 'openai-responses'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'OpenAI', baseUrl: 'https://api.openai.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'gpt-5.4-mini',
    displayName: 'GPT-5.4 mini',
    vendor: 'OpenAI',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 400000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat', 'openai-responses'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'OpenAI', baseUrl: 'https://api.openai.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'claude-opus-5-5',
    displayName: 'Claude Opus 5.5',
    vendor: 'Anthropic',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['anthropic-messages'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'Anthropic', baseUrl: 'https://api.anthropic.com', protocol: 'anthropic-messages', authType: 'header' },
    ],
  },
  {
    id: 'claude-sonnet-5-5',
    displayName: 'Claude Sonnet 5.5',
    vendor: 'Anthropic',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['anthropic-messages'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'Anthropic', baseUrl: 'https://api.anthropic.com', protocol: 'anthropic-messages', authType: 'header' },
    ],
  },
  {
    id: 'claude-haiku-5-5',
    displayName: 'Claude Haiku 5.5',
    vendor: 'Anthropic',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['anthropic-messages'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'Anthropic', baseUrl: 'https://api.anthropic.com', protocol: 'anthropic-messages', authType: 'header' },
    ],
  },
  {
    id: 'deepseek-v4-pro',
    displayName: 'DeepSeek V4 Pro',
    vendor: 'DeepSeek',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'deepseek-v4-flash',
    displayName: 'DeepSeek V4 Flash',
    vendor: 'DeepSeek',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'mimo-v2.6-pro',
    displayName: 'MiMo V2.6 Pro',
    vendor: '小米 MiMo',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat', 'anthropic-messages'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: '小米 MiMo', baseUrl: 'https://api.xiaomimimo.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'mimo-v2.6-flash',
    displayName: 'MiMo V2.6 Flash',
    vendor: '小米 MiMo',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat', 'anthropic-messages'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: '小米 MiMo', baseUrl: 'https://api.xiaomimimo.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'qwen4-max',
    displayName: '通义千问 4 Max',
    vendor: '阿里通义千问',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: '阿里百炼', baseUrl: 'https://dashscope.aliyuncs.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'gpt-image-2.6-flare',
    displayName: 'GPT Image 2.6 Flare',
    vendor: 'OpenAI',
    capabilities: [
      {
        capability: 'image.generate',
        inputTransport: ['dataUrl', 'multipart'],
        async: false,
        protocols: ['openai-images'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 4,
        supportsMask: true,
        inputTransport: ['dataUrl', 'multipart'],
        async: false,
        protocols: ['openai-images'],
      },
    ],
    params: [...GPT_IMAGE_PARAMS],
    suggestedProviders: [
      { name: 'OpenAI', baseUrl: 'https://api.openai.com', protocol: 'openai-images' },
    ],
  },
  {
    id: 'gpt-image-2.6-sunburst',
    displayName: 'GPT Image 2.6 Sunburst',
    vendor: 'OpenAI',
    capabilities: [
      {
        capability: 'image.generate',
        inputTransport: ['dataUrl', 'multipart'],
        async: false,
        protocols: ['openai-images'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 4,
        supportsMask: true,
        inputTransport: ['dataUrl', 'multipart'],
        async: false,
        protocols: ['openai-images'],
      },
    ],
    params: [...GPT_IMAGE_PARAMS],
    suggestedProviders: [
      { name: 'OpenAI', baseUrl: 'https://api.openai.com', protocol: 'openai-images' },
    ],
  },
  {
    id: 'gemini-nano-banana-2.1',
    displayName: 'Nano Banana 2.1',
    vendor: 'Google Gemini',
    capabilities: [
      {
        capability: 'image.generate',
        maxReferenceImages: 14,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['banana-image'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 14,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['banana-image'],
      },
    ],
    params: [...BANANA_PARAMS],
    suggestedProviders: [
      { name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com', protocol: 'banana-image' },
    ],
  },
  {
    id: 'gemini-3-pro-image',
    displayName: 'Nano Banana Pro',
    vendor: 'Google Gemini',
    capabilities: [
      {
        capability: 'image.generate',
        maxReferenceImages: 14,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['banana-image'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 14,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['banana-image'],
      },
    ],
    params: [...BANANA_PARAMS],
    suggestedProviders: [
      { name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com', protocol: 'banana-image' },
    ],
  },
  {
    id: 'qwen-image-3.0',
    displayName: '通义万相 Qwen Image 3.0',
    vendor: '阿里通义万相',
    capabilities: [
      {
        capability: 'image.generate',
        maxReferenceImages: 3,
        inputTransport: ['dataUrl', 'publicUrl'],
        async: true,
        protocols: ['qwen-image'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 3,
        inputTransport: ['dataUrl', 'publicUrl'],
        async: true,
        protocols: ['qwen-image'],
      },
    ],
    params: [...IMAGE_PARAMS],
    suggestedProviders: [
      { name: '阿里百炼', baseUrl: 'https://dashscope.aliyuncs.com', protocol: 'qwen-image' },
    ],
  },
  {
    id: 'qwen-image-3.0-pro',
    displayName: '通义万相 Qwen Image 3.0 Pro',
    vendor: '阿里通义万相',
    capabilities: [
      {
        capability: 'image.generate',
        maxReferenceImages: 3,
        inputTransport: ['dataUrl', 'publicUrl'],
        async: true,
        protocols: ['qwen-image'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 3,
        inputTransport: ['dataUrl', 'publicUrl'],
        async: true,
        protocols: ['qwen-image'],
      },
    ],
    params: [...IMAGE_PARAMS],
    suggestedProviders: [
      { name: '阿里百炼', baseUrl: 'https://dashscope.aliyuncs.com', protocol: 'qwen-image' },
    ],
  },
  {
    id: 'doubao-seedream-5-5-261028',
    displayName: 'Seedream 5.5',
    vendor: '字节 即梦',
    capabilities: [
      {
        capability: 'image.generate',
        inputTransport: ['publicUrl'],
        async: false,
        protocols: ['openai-images'],
      },
    ],
    params: [...IMAGE_PARAMS],
    defaults: {
      // 火山方舟的图片接口在 /api/v3 下，不是 /v1。
      submitPath: '/api/v3/images/generations',
    },
    suggestedProviders: [
      { name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com', protocol: 'openai-images' },
    ],
  },
  {
    id: 'MiniMax-H3',
    displayName: 'MiniMax H3',
    vendor: 'MiniMax',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v', 'firstLast', 'reference'],
        maxReferenceImages: 9,
        maxReferenceVideos: 3,
        maxReferenceAudios: 3,
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 5, max: 15, step: 1 },
        ratios: ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
        resolutions: ['768P', '2K'],
        maxPromptChars: 20480,
        inputTransport: ['publicUrl'],
        async: true,
        concurrency: 2,
        protocols: ['minimax-video'],
      },
    ],
    params: [
      { key: 'duration', label: '时长（秒）', type: 'number', min: 5, max: 15, step: 1, default: 6 },
      {
        key: 'resolution', label: '分辨率', type: 'select',
        options: [
          { label: '768P', value: '768P' },
          { label: '2K', value: '2K' },
        ],
        default: '768P',
      },
      {
        key: 'aspectRatio', label: '画面比例', type: 'select',
        options: RATIO_OPTIONS(['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16']),
        default: '16:9',
      },
      { key: 'generateAudio', label: '生成原生音频', type: 'toggle', default: true },
    ],
    defaults: {
      submitPath: '/v1/video_generation',
      pollPath: '/v1/query/video_generation?task_id={task_id}',
      fileRetrievePath: '/v1/files/retrieve?file_id={file_id}',
    },
    suggestedProviders: [
      { name: 'MiniMax', baseUrl: 'https://api.minimax.io', protocol: 'minimax-video' },
    ],
  },
  {
    id: 'doubao-seedance-2-5-260628',
    displayName: 'Seedance 2.5',
    vendor: '火山方舟',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v', 'firstLast', 'reference'],
        // Seedance 2.5 系列：参考图 0–30 张、参考视频 0–10 个、参考音频 0–10 段。
        maxReferenceImages: 30,
        maxReferenceVideos: 10,
        maxReferenceAudios: 10,
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 4, max: 30, step: 1 },
        ratios: SEEDANCE_RATIOS,
        resolutions: ['480p', '720p', '1080p', '4k'],
        maxPromptChars: 2000,
        inputTransport: ['publicUrl'],
        async: true,
        // 草稿档：先出 480p 样片，满意后用样片任务 id 换 1080p/4k 定稿。
        // 2.0 没有这个两段式流程。
        supportsDraft: true,
        protocols: ['seedance-video'],
      },
    ],
    params: [...SEEDANCE_PARAMS],
    defaults: {
      submitPath: '/api/v3/contents/generations/tasks',
      pollPath: '/api/v3/contents/generations/tasks/{task_id}',
      seedance: {
        // 2.5 起支持 omni_reference_task_type，也允许只传音频。
        taskType: true,
        audioOnly: true,
      },
    },
    suggestedProviders: [
      { name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com', protocol: 'seedance-video' },
    ],
  },
  {
    id: 'doubao-seedance-2-0-260128',
    displayName: 'Seedance 2.0',
    vendor: '火山方舟',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v', 'firstLast', 'reference'],
        // Seedance 2.0 系列：参考图 0–9 张、参考视频 0–3 个、参考音频 0–3 段。
        maxReferenceImages: 9,
        maxReferenceVideos: 3,
        maxReferenceAudios: 3,
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 4, max: 15, step: 1 },
        ratios: SEEDANCE_RATIOS,
        resolutions: ['480p', '720p', '1080p', '4k'],
        maxPromptChars: 2000,
        inputTransport: ['publicUrl'],
        async: true,
        // 2.0 没有草稿档：先出样片再定稿这套流程是 2.5 才有的。
        supportsDraft: false,
        protocols: ['seedance-video'],
      },
    ],
    params: [...SEEDANCE_PARAMS],
    defaults: {
      submitPath: '/api/v3/contents/generations/tasks',
      pollPath: '/api/v3/contents/generations/tasks/{task_id}',
      seedance: {
        // 2.0 没有 omni_reference_task_type，也不允许只传音频。
        taskType: false,
        audioOnly: false,
      },
    },
    suggestedProviders: [
      { name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com', protocol: 'seedance-video' },
    ],
  },
  {
    // Seed Audio 1.5 的视频翻配：把一条已有视频重新配音。
    // 接口是同步的（POST 一次直接回成品），不走任务队列。
    id: 'doubao-seed-audio-1-5-261128',
    displayName: 'Seed Audio 1.5',
    vendor: '火山方舟',
    capabilities: [
      {
        capability: 'video.dub',
        // 上游只接受公网可访问的视频地址（或 TOS URI），本地素材要先传上素材桶。
        inputTransport: ['publicUrl'],
        async: false,
        protocols: ['ark-audio-dub'],
      },
    ],
    params: [...DUB_PARAMS],
    defaults: {
      submitPath: '/api/v3/contents/generations',
    },
    suggestedProviders: [
      { name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com', protocol: 'ark-audio-dub' },
    ],
  },
  {
    // MAGI-2 官方版：走方舟 Ark 兼容端点，一个模型覆盖三种输入模式，
    // 首尾帧 / 全能参考靠 content 里的 role 区分。
    id: 'magi-2',
    displayName: 'MAGI-2',
    vendor: 'Sand.ai',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v', 'firstLast', 'reference'],
        // 单次请求最多 20 份参考素材：10 张图、5 段视频、5 段音频。
        maxReferenceImages: 10,
        maxReferenceVideos: 5,
        maxReferenceAudios: 5,
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 4, max: 30, step: 1 },
        ratios: [...MAGI_RATIOS],
        resolutions: ['1080p'],
        maxPromptChars: 15000,
        inputTransport: ['publicUrl'],
        async: true,
        protocols: ['magi-video'],
      },
    ],
    params: [...MAGI_PARAMS],
    defaults: {
      submitPath: '/compatible/ark/api/v3/contents/generations/tasks',
      pollPath: '/compatible/ark/api/v3/contents/generations/tasks/{task_id}',
    },
    suggestedProviders: [
      { name: 'Sand.ai', baseUrl: 'https://api.sand.ai', protocol: 'magi-video' },
    ],
  },
  {
    // 中转版文生视频：只接受提示词，不接受任何素材。
    id: 'magi-2-text-to-video',
    displayName: 'MAGI-2 文生视频',
    vendor: 'MAGI-2 中转',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v'],
        supportsNativeAudio: true,
        durations: { min: 4, max: 30, step: 1 },
        ratios: [...MAGI_RATIOS],
        resolutions: ['1080p'],
        maxPromptChars: 15000,
        inputTransport: ['publicUrl'],
        async: true,
        protocols: ['magi-relay-video'],
      },
    ],
    params: [...MAGI_PARAMS],
    defaults: {
      submitPath: '/v1/videos/generations',
      pollPath: '/v1/tasks/{task_id}',
    },
    suggestedProviders: [
      { name: 'MAGI-2 中转', baseUrl: 'https://api.seedrouter.ai', protocol: 'magi-relay-video' },
    ],
  },
  {
    // 中转版图生视频：首帧 / 首尾帧，最多 2 张图。
    id: 'magi-2-image-to-video',
    displayName: 'MAGI-2 图生视频',
    vendor: 'MAGI-2 中转',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['firstLast'],
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 4, max: 30, step: 1 },
        ratios: [...MAGI_RATIOS],
        resolutions: ['1080p'],
        maxPromptChars: 15000,
        inputTransport: ['publicUrl'],
        async: true,
        protocols: ['magi-relay-video'],
      },
    ],
    params: [...MAGI_PARAMS],
    defaults: {
      submitPath: '/v1/videos/generations',
      pollPath: '/v1/tasks/{task_id}',
    },
    suggestedProviders: [
      { name: 'MAGI-2 中转', baseUrl: 'https://api.seedrouter.ai', protocol: 'magi-relay-video' },
    ],
  },
  {
    // 中转版全能参考：图 / 视频 / 音频三类素材。
    id: 'magi-2-reference-to-video',
    displayName: 'MAGI-2 全能参考',
    vendor: 'MAGI-2 中转',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['reference'],
        maxReferenceImages: 10,
        maxReferenceVideos: 5,
        maxReferenceAudios: 5,
        supportsNativeAudio: true,
        durations: { min: 4, max: 30, step: 1 },
        ratios: [...MAGI_RATIOS],
        resolutions: ['1080p'],
        maxPromptChars: 15000,
        inputTransport: ['publicUrl'],
        async: true,
        protocols: ['magi-relay-video'],
      },
    ],
    params: [...MAGI_PARAMS],
    defaults: {
      submitPath: '/v1/videos/generations',
      pollPath: '/v1/tasks/{task_id}',
    },
    suggestedProviders: [
      { name: 'MAGI-2 中转', baseUrl: 'https://api.seedrouter.ai', protocol: 'magi-relay-video' },
    ],
  },
  {
    id: 'speech-2.8-hd',
    displayName: 'Speech 2.8 HD',
    vendor: 'MiniMax',
    capabilities: [
      {
        capability: 'audio.tts',
        inputTransport: [],
        async: false,
        protocols: ['minimax-tts'],
      },
    ],
    params: [...AUDIO_PARAMS],
    suggestedProviders: [
      { name: 'MiniMax', baseUrl: 'https://api.minimax.io', protocol: 'minimax-tts' },
    ],
  },
  {
    id: 'speech-2.8-turbo',
    displayName: 'Speech 2.8 Turbo',
    vendor: 'MiniMax',
    capabilities: [
      {
        capability: 'audio.tts',
        inputTransport: [],
        async: false,
        protocols: ['minimax-tts'],
      },
    ],
    params: [...AUDIO_PARAMS],
    suggestedProviders: [
      { name: 'MiniMax', baseUrl: 'https://api.minimax.io', protocol: 'minimax-tts' },
    ],
  },
  {
    id: 'mimo-v2.5-tts',
    displayName: 'MiMo V2.5 TTS',
    vendor: '小米 MiMo',
    capabilities: [
      {
        capability: 'audio.tts',
        inputTransport: [],
        async: false,
        protocols: ['mimo-tts'],
      },
    ],
    params: [...MIMO_AUDIO_PARAMS],
    suggestedProviders: [
      { name: '小米 MiMo', baseUrl: 'https://api.xiaomimimo.com', protocol: 'mimo-tts' },
    ],
  },
  /*
   * 画质增强（超分）三个档位。
   *
   * 官方定位就是「先低清生成、后画质增强」：低成本试错只跑 480p，
   * 定稿时再增强到 1080p。三档的区别在算法强度与处理速度：
   * 极速版（RTF≈3）适合批量，专业版算法最强但最慢（RTF 15–20）。
   */
  {
    id: 'volc-enhance-video-standard',
    displayName: '画质增强 标准版',
    vendor: '火山引擎',
    capabilities: [
      {
        capability: 'video.upscale',
        inputTransport: ['publicUrl'],
        async: true,
        resolutions: ['720p', '1080p', '2k', '4k'],
        protocols: ['volc-enhance-video'],
      },
    ],
    params: [...UPSCALE_PARAMS],
    defaults: {
      submitPath: '/api/v1/tools/enhance-video',
      pollPath: '/api/v1/tasks/{task_id}',
      toolVersion: 'standard',
      // AIGC 场景模板：短剧、广告这类 AI 生成内容用它。
      scene: 'aigc',
    },
    suggestedProviders: [
      { name: '火山 MediaKit', baseUrl: 'https://mediakit.cn-beijing.volces.com', protocol: 'volc-enhance-video' },
    ],
  },
  {
    id: 'volc-enhance-video-professional',
    displayName: '画质增强 专业版',
    vendor: '火山引擎',
    capabilities: [
      {
        capability: 'video.upscale',
        inputTransport: ['publicUrl'],
        async: true,
        resolutions: ['720p', '1080p', '2k', '4k'],
        protocols: ['volc-enhance-video'],
      },
    ],
    params: [...UPSCALE_PARAMS],
    defaults: {
      submitPath: '/api/v1/tools/enhance-video',
      pollPath: '/api/v1/tasks/{task_id}',
      toolVersion: 'professional',
    },
    suggestedProviders: [
      { name: '火山 MediaKit', baseUrl: 'https://mediakit.cn-beijing.volces.com', protocol: 'volc-enhance-video' },
    ],
  },
  {
    id: 'volc-enhance-video-fast',
    displayName: '画质增强 极速版',
    vendor: '火山引擎',
    capabilities: [
      {
        capability: 'video.upscale',
        inputTransport: ['publicUrl'],
        async: true,
        resolutions: ['720p', '1080p', '2k', '4k'],
        protocols: ['volc-enhance-video'],
      },
    ],
    params: [...UPSCALE_PARAMS],
    defaults: {
      submitPath: '/api/v1/tools/enhance-video-fast',
      pollPath: '/api/v1/tasks/{task_id}',
    },
    suggestedProviders: [
      { name: '火山 MediaKit', baseUrl: 'https://mediakit.cn-beijing.volces.com', protocol: 'volc-enhance-video' },
    ],
  },
];

/** 按 id 取目录条目。 */
export function catalogModel(id: string): CatalogModel | undefined {
  return CATALOG.find((model) => model.id === id);
}

/** 取某个模型在某能力下的能力描述。 */
export function catalogCapability(id: string, capability: string): ModelCapability | undefined {
  return catalogModel(id)?.capabilities.find((item) => item.capability === capability);
}

/** 支持某能力的全部模型，按展示名排序。 */
export function catalogModelsFor(capability: string): CatalogModel[] {
  return CATALOG
    .filter((model) => model.capabilities.some((item) => item.capability === capability))
    .slice()
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/** 按能力给出的通用参数，目录里没写参数时兜底。 */
function genericParams(capability: string): ParamDef[] {
  switch (capability) {
    case 'text.chat':
      return [...TEXT_PARAMS];
    case 'image.generate':
    case 'image.edit':
      return [...IMAGE_PARAMS];
    case 'video.generate':
      return [...VIDEO_PARAMS];
    case 'video.upscale':
      return [...UPSCALE_PARAMS];
    case 'video.dub':
      return [...DUB_PARAMS];
    case 'audio.tts':
      return [...AUDIO_PARAMS];
    default:
      return [];
  }
}

/** 某模型在某能力下的参数定义：目录参数优先，否则用通用参数。 */
export function catalogParams(id: string, capability: string): ParamDef[] {
  const model = catalogModel(id);
  if (model?.params) return model.params;
  return genericParams(capability);
}

/** 某模型在某能力下支持的协议。 */
export function capabilityProtocols(id: string, capability: string): ProtocolId[] {
  return catalogCapability(id, capability)?.protocols ?? [];
}

/** 目录参数里某个键的可选值（没有选项时返回 undefined）。 */
export function catalogParamOptions(
  id: string,
  capability: string,
  key: string,
): Array<{ label: string; value: string }> | undefined {
  return catalogParams(id, capability).find((param) => param.key === key)?.options;
}
