import { DUB_ENHANCEMENT_OPTIONS, DUB_TARGET_LANGUAGES } from '../../providers/catalog';
import type {
  AudioNodeData, DubNodeData, ImageNodeData, InpaintNodeData, Issue, NodeDefinition, TextNodeData, UpscaleNodeData, VideoNodeData,
} from '../types';
import { missing } from './kit';

function textNode(): NodeDefinition<TextNodeData> {
  return {
    type: 'text', typeVersion: 1, product: '一段文字：提示词、剧本段落或任何文本', title: '文本 / LLM', category: 'media',
    inputs: [
      { key: 'system', label: '系统提示', dataType: 'text' },
      { key: 'context', label: '上下文', dataType: 'text', multi: true },
    ],
    outputs: [{ key: 'text', label: '文本', dataType: 'text', role: 'prompt' }],
    fields: [
      { key: 'system', label: '系统提示', type: 'textarea', placeholder: '可留空' },
      { key: 'prompt', label: '提示词', type: 'textarea', placeholder: '输入要生成或改写的文本' },
      { key: 'mode', label: '模式', type: 'select', options: [{ label: '生成', value: 'generate' }, { label: '改写', value: 'rewrite' }] },
      { key: 'output', label: '生成结果', type: 'textarea', placeholder: '运行后回填；也可以直接手写，连给下游' },
    ],
    createDefaults: () => ({ prompt: '', system: '', mode: 'generate', output: '', providerId: '', model: '' }),
    validate: () => [],
    actions: [{ key: 'generate', label: '生成文本', capability: 'text.chat' }],
  };
}


function imageNode(): NodeDefinition<ImageNodeData> {
  return {
    type: 'image', typeVersion: 1, product: '一张图片；接了参考图就是按参考图改图', title: '图片', category: 'media',
    inputs: [
      { key: 'prompt', label: '提示词', dataType: 'text', role: 'prompt' },
      { key: 'references', label: '参考图', dataType: 'image', role: 'reference_image', multi: true },
      // 风格参考：后端网关没有 style_ref 分支，按 kind=image 兜底，
      // 实际发出去就是又一张参考图。它和 references 的区别只在额度与排序，
      // 不是一个独立的模型能力。
      { key: 'style', label: '风格参考', dataType: 'image', role: 'style_ref' },
      // 负向约束是文本输入：上游节点（比如镜头提示词组装）算好的负向
      // 可以直接连过来，不用手抄一遍。
      { key: 'negative', label: '负向约束', dataType: 'text', role: 'negative' },
    ],
    outputs: [{ key: 'image', label: '图片', dataType: 'image' }],
    fields: [
      { key: 'prompt', label: '提示词', type: 'textarea' },
      { key: 'negative', label: '负向提示', type: 'textarea' },
      { key: 'size', label: '尺寸', type: 'select', options: [
        { label: '1024×1024', value: '1024x1024' }, { label: '1024×1536（竖）', value: '1024x1536' },
        { label: '1536×1024（横）', value: '1536x1024' },
      ] },
      { key: 'count', label: '候选数', type: 'number', min: 1, max: 4, step: 1 },
    ],
    createDefaults: () => ({ prompt: '', negative: '', size: '1024x1536', count: 2 }),
    validate: (node) => {
      const issues: Issue[] = [];
      const count = Number(node.data.count ?? 1);
      if (count < 1 || count > 4) issues.push(missing('PARAM_COUNT_RANGE', '候选数需在 1–4 之间'));
      return issues;
    },
    actions: [{ key: 'generate', label: '生成图片', capability: 'image.generate' }],
  };
}


/**
 * 视频节点数据。
 *
 * generateAudio 与 resolution 不写死：两者的默认值都来自目录里的模型参数。
 */
type VideoNodeDefaults = Omit<VideoNodeData, 'generateAudio' | 'resolution'> & {
  generateAudio?: boolean;
  resolution?: string;
};

function videoNode(): NodeDefinition<VideoNodeDefaults> {
  return {
    type: 'video', typeVersion: 1, product: '一段视频；首尾帧模式下由前后两张图驱动', title: '视频', category: 'media',
    inputs: [
      { key: 'prompt', label: '提示词', dataType: 'text', role: 'prompt' },
      { key: 'start', label: '首帧', dataType: 'frame', role: 'first_frame' },
      { key: 'end', label: '尾帧', dataType: 'frame', role: 'last_frame' },
      { key: 'references', label: '参考图', dataType: 'image', role: 'reference_image', multi: true },
      { key: 'referenceVideo', label: '参考视频', dataType: 'video', role: 'reference_video' },
      { key: 'referenceAudio', label: '参考音频', dataType: 'audio', role: 'reference_audio' },
      // 负向约束是文本输入：上游节点算好的负向可以直接连过来。
      { key: 'negative', label: '负向约束', dataType: 'text', role: 'negative' },
    ],
    outputs: [{ key: 'video', label: '视频', dataType: 'video' }],
    fields: [
      { key: 'prompt', label: '提示词', type: 'textarea' },
      { key: 'negative', label: '负向约束', type: 'textarea' },
      { key: 'mode', label: '模式', type: 'select', options: [
        { label: '文生视频', value: 't2v' }, { label: '首尾帧', value: 'firstLast' },
        { label: '全能参考', value: 'reference' },
      ] },
      { key: 'duration', label: '时长（秒）', type: 'number', min: 1, step: 1 },
      { key: 'resolution', label: '分辨率', type: 'select', options: [
        { label: '768P', value: '768P' }, { label: '2K', value: '2K' },
      ] },
      { key: 'aspectRatio', label: '比例', type: 'select', options: [
        { label: '9:16', value: '9:16' }, { label: '16:9', value: '16:9' }, { label: '1:1', value: '1:1' },
        { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }, { label: '21:9', value: '21:9' },
        { label: '自适应', value: 'adaptive' },
      ] },
      { key: 'generateAudio', label: '生成原生音频', type: 'toggle' },
      {
        key: 'tier', label: '档位', type: 'select',
        options: [
          { label: '草稿（低成本样片）', value: 'draft' },
          { label: '成片（重新生成）', value: 'final' },
          { label: '成片（沿用草稿定稿）', value: 'finalFromDraft' },
        ],
        help: '草稿档只有 Seedance 2.5 支持：先出 480p 样片，满意后沿用样片定稿，构图不变',
      },
    ],
    createDefaults: () => ({
      prompt: '', negative: '', mode: 't2v', duration: 6, aspectRatio: '9:16', tier: 'final',
    }),
    validate: (node) => {
      const issues: Issue[] = [];
      // 时长范围按所选模型的能力在运行前校验，这里只保证是正整数。
      const duration = Number(node.data.duration ?? 0);
      if (!Number.isInteger(duration) || duration <= 0) {
        issues.push(missing('PARAM_DURATION_RANGE', '时长需为正整数秒'));
      }
      return issues;
    },
    actions: [{ key: 'generate', label: '生成视频', capability: 'video.generate' }],
  };
}


/**
 * 画质增强（超分）节点。
 *
 * 视频进、视频出：它不改内容，只把已经定下来的画面变清晰。
 * 典型用法是「480p 草稿预演 → 满意后增强到 1080p 交付」。
 *
 * 输入端口用 reference_video 角色：网关按角色取待增强的视频地址，
 * 跟「参考视频」共用同一条素材通路，但语义上不是参考素材而是被处理对象。
 */
function upscaleNode(): NodeDefinition<UpscaleNodeData> {
  return {
    type: 'upscale', typeVersion: 1, product: '同一段视频的更清晰版本，内容不重新生成', title: '画质增强 / 超分', category: 'media',
    inputs: [
      { key: 'source', label: '待增强视频', dataType: 'video', role: 'reference_video', required: true },
    ],
    outputs: [{ key: 'video', label: '视频', dataType: 'video' }],
    fields: [
      { key: 'resolution', label: '目标分辨率', type: 'select', options: [
        { label: '720p', value: '720p' }, { label: '1080p', value: '1080p' },
        { label: '2K', value: '2k' }, { label: '4K', value: '4k' },
      ] },
      { key: 'fps', label: '目标帧率（留空=保持原片）', type: 'number', min: 15, max: 120, step: 1 },
      { key: 'bitrateLevel', label: '码率档', type: 'select', options: [
        { label: '低（体积小）', value: 'low' },
        { label: '中', value: 'medium' },
        { label: '高（画质优先）', value: 'high' },
      ] },
      { key: 'note', label: '说明', type: 'text', placeholder: '这条视频要增强到什么程度' },
    ],
    createDefaults: () => ({ note: '', resolution: '1080p', bitrateLevel: 'medium' }),
    validate: () => [],
    actions: [{ key: 'enhance', label: '增强画质', capability: 'video.upscale' }],
  };
}


/**
 * 视频翻配节点。
 *
 * 视频进、视频出：给一条已经有原声的片子重新配音（换语言、压背景音）。
 * 它和画质增强是同一类「处理已有素材」的节点——不生成新画面，只改音轨。
 *
 * 输入端口用 reference_video 角色：网关按角色取待翻配的视频地址，
 * 与画质增强走同一条素材通路（本地素材先传素材桶拿公网链接）。
 */
function dubNode(): NodeDefinition<DubNodeData> {
  return {
    type: 'dub', typeVersion: 1, product: '同一段视频的换语言配音版', title: '视频翻配', category: 'media',
    inputs: [
      { key: 'source', label: '待翻配视频', dataType: 'video', role: 'reference_video', required: true },
    ],
    outputs: [{ key: 'video', label: '翻配视频', dataType: 'video' }],
    fields: [
      { key: 'targetLanguage', label: '目标语言', type: 'select', options: DUB_TARGET_LANGUAGES },
      { key: 'dialogueEnhancement', label: '人声增强', type: 'select', options: DUB_ENHANCEMENT_OPTIONS },
    ],
    createDefaults: () => ({ targetLanguage: 'zh', dialogueEnhancement: 'off' }),
    validate: () => [],
    actions: [{ key: 'dub', label: '翻配音轨', capability: 'video.dub' }],
  };
}


function audioNode(): NodeDefinition<AudioNodeData> {
  return {
    type: 'audio', typeVersion: 1, product: '一段语音：由台词或上游文本合成', title: '音频 / TTS', category: 'audio',
    inputs: [
      { key: 'text', label: '文本', dataType: 'text', role: 'prompt' },
      // 参考音频（声音克隆）：目录里所有 TTS 模型的 inputTransport 都是空的，
      // 也就是没有任何一个协议接受素材输入。端口先留着，等有协议支持了再启用；
      // 现在连上会在运行前被明确拦下（CAP_INPUT_UNSUPPORTED）。
      { key: 'referenceAudio', label: '参考音频', dataType: 'audio', role: 'reference_audio' },
    ],
    outputs: [{ key: 'audio', label: '音频', dataType: 'audio' }],
    fields: [
      { key: 'text', label: '台词', type: 'textarea', help: '连了上游文本节点时，以上游内容为准，这里不再叠加' },
      { key: 'voice', label: '音色', type: 'text', placeholder: 'alloy / 中文女声…' },
      { key: 'format', label: '格式', type: 'select', options: [
        { label: 'MP3', value: 'mp3' }, { label: 'WAV', value: 'wav' },
      ] },
    ],
    createDefaults: () => ({ text: '', voice: '', format: 'mp3' }),
    validate: () => [],
    actions: [{ key: 'generate', label: '生成语音', capability: 'audio.tts' }],
  };
}


/** 局部重绘：源图从连线进来，蒙版在 Inspector 里画好后存成节点资产。 */
function inpaintNode(): NodeDefinition<InpaintNodeData> {
  return {
    type: 'inpaint', typeVersion: 1, product: '一张图：只重绘蒙版圈出的区域，其余原样保留', title: '局部重绘', category: 'media',
    inputs: [
      { key: 'prompt', label: '重绘要求', dataType: 'text', role: 'prompt' },
      { key: 'source', label: '源图', dataType: 'image', role: 'source_image', required: true },
      { key: 'negative', label: '负向约束', dataType: 'text', role: 'negative' },
    ],
    outputs: [{ key: 'image', label: '图片', dataType: 'image' }],
    fields: [
      { key: 'prompt', label: '重绘要求', type: 'textarea', placeholder: '描述蒙版区域要画成什么' },
      { key: 'note', label: '补充说明', type: 'textarea', placeholder: '例如：保留原图的光线与风格' },
      { key: 'negative', label: '负向约束', type: 'textarea' },
    ],
    createDefaults: () => ({ prompt: '', negative: '', note: '', maskAssetId: '' }),
    validate: (node, ctx) => {
      const issues: Issue[] = [];
      if (!String(node.data.prompt ?? '').trim() && !ctx.hasUpstreamPrompt) {
        issues.push(missing('PROMPT_EMPTY', '请填写重绘要求'));
      }
      return issues;
    },
    actions: [{ key: 'inpaint', label: '局部重绘', capability: 'image.edit' }],
  };
}

export { textNode, imageNode, videoNode, upscaleNode, dubNode, audioNode, inpaintNode };
