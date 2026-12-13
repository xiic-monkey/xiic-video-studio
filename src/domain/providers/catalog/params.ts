import type { ParamDef } from '../../types';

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

/** Seedance 的分辨率档位：只有 480p / 720p 两档。 */
const SEEDANCE_RESOLUTIONS_LOW = [
  { label: '480p', value: '480p' },
  { label: '720p', value: '720p' },
];

/** 加上 1080p 与 4K：只有 Seedance 2.5 与 2.0 有这两档。 */
const SEEDANCE_RESOLUTIONS_FULL = [
  ...SEEDANCE_RESOLUTIONS_LOW,
  { label: '1080p', value: '1080p' },
  { label: '4K', value: '4k' },
];

/** 分辨率档位的取值（能力描述里的 resolutions 用这个）。 */
const resolutionValues = (options: Array<{ value: string }>): string[] =>
  options.map((option) => option.value);

/**
 * Seedance 的参数（各档模型能力不同，参数定义跟着能力走）。
 *
 * 时长上限与分辨率档位逐档不同：2.5 系列到 30 秒、2.0 系列到 15 秒；
 * 1080p / 4K 只有 2.5 与 2.0 有。表单给出的档位必须是模型真认的，
 * 否则要等到运行前才被拦下。
 *
 * taskType 对应接口的 omni_reference_task_type：auto（模型自动判定）/
 * reference（参考生视频）/ edit（视频编辑）/ extend（视频延长）。
 * edit 与 extend 必须带参考视频，适配器会做前置校验。
 * 这个参数只有 2.5 系列有：2.0 系列接口不认，编辑/延长由模型按提示词
 * 自动判定，所以 2.0 系列不出这个选项。
 */
const seedanceParams = (options: {
  durationMax: number;
  resolutions: Array<{ label: string; value: string }>;
  withTaskType: boolean;
}): ParamDef[] => {
  const params: ParamDef[] = [
    { key: 'duration', label: '时长（秒）', type: 'number', min: 4, max: options.durationMax, step: 1, default: 5 },
    {
      key: 'resolution', label: '分辨率', type: 'select',
      options: options.resolutions,
      default: '720p',
    },
    {
      key: 'aspectRatio', label: '画面比例', type: 'select',
      options: RATIO_OPTIONS(SEEDANCE_RATIOS),
      default: '9:16',
    },
    { key: 'generateAudio', label: '生成原生音频', type: 'toggle', default: true },
  ];
  if (options.withTaskType) {
    params.push({
      key: 'taskType', label: '任务类型', type: 'select',
      options: [
        { label: '自动判定', value: 'auto' },
        { label: '参考生视频', value: 'reference' },
        { label: '视频编辑', value: 'edit' },
        { label: '视频延长', value: 'extend' },
      ],
      default: 'auto',
      help: '视频编辑/视频延长需要接入参考视频；首尾帧任务会自动改用自适应比例。',
    });
  }
  return params;
};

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

export {
  TEXT_PARAMS,
  RATIO_OPTIONS,
  IMAGE_PARAMS,
  GPT_IMAGE_PARAMS,
  BANANA_RATIOS,
  BANANA_PARAMS,
  VIDEO_PARAMS,
  UPSCALE_PARAMS,
  AUDIO_PARAMS,
  MIMO_AUDIO_PARAMS,
  SEEDANCE_RATIOS,
  SEEDANCE_RESOLUTIONS_LOW,
  SEEDANCE_RESOLUTIONS_FULL,
  resolutionValues,
  seedanceParams,
  MAGI_RATIOS,
  MAGI_PARAMS,
  DUB_PARAMS,
};
