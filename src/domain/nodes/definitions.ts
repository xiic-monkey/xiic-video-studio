import { newId } from '../ids';
import { DUB_ENHANCEMENT_OPTIONS, DUB_TARGET_LANGUAGES } from '../providers/catalog';
import type { BoardNode, EdgeRole, ProviderProfile } from '../types';
import type {
  AudioNodeData, BusinessNodeData, ChapterScriptNodeData, CharacterNodeData, CharacterProfileNodeData, DubNodeData, FieldDef, GroupNodeData, ImageNodeData,
  InpaintNodeData, Issue, LocationProfileNodeData, LocationVariantNodeData, NodeContext, NodeDefinition, NoteNodeData, PortDef, ScriptNodeData,
  ShotBreakdownNodeData, ShotPromptNodeData, StoryboardNodeData, TextNodeData, UpscaleNodeData, VideoNodeData,
} from './types';

const DEFAULT_ROLE: Record<string, EdgeRole> = {
  text: 'prompt', script: 'script', beat: 'beat', character: 'character_ref',
  location: 'location_ref', prop: 'prop_ref', image: 'reference_image',
  video: 'reference_video', audio: 'audio', frame: 'reference_image',
  timeline: 'timeline', any: 'reference_image',
};

const missing = (code: string, message: string): Issue => ({ code, message, severity: 'error' });

function textNode(): NodeDefinition<TextNodeData> {
  return {
    type: 'text', typeVersion: 1, title: '文本 / LLM', category: 'media',
    inputs: [
      { key: 'system', label: '系统提示', dataType: 'text' },
      { key: 'context', label: '上下文', dataType: 'text', multi: true },
    ],
    outputs: [{ key: 'text', label: '文本', dataType: 'text', role: 'prompt' }],
    fields: [
      { key: 'system', label: '系统提示', type: 'textarea', placeholder: '可留空' },
      { key: 'prompt', label: '提示词', type: 'textarea', placeholder: '输入要生成或改写的文本' },
      { key: 'mode', label: '模式', type: 'select', options: [{ label: '生成', value: 'generate' }, { label: '改写', value: 'rewrite' }] },
    ],
    createDefaults: () => ({ prompt: '', system: '', mode: 'generate', providerId: '', model: '' }),
    validate: () => [],
    actions: [{ key: 'generate', label: '生成文本', capability: 'text.chat' }],
  };
}

function imageNode(): NodeDefinition<ImageNodeData> {
  return {
    type: 'image', typeVersion: 1, title: '图片', category: 'media',
    inputs: [
      { key: 'prompt', label: '提示词', dataType: 'text', role: 'prompt' },
      { key: 'references', label: '参考图', dataType: 'image', role: 'reference_image', multi: true },
      // 风格参考：后端网关没有 style_ref 分支，按 kind=image 兜底，
      // 实际发出去就是又一张参考图。它和 references 的区别只在额度与排序，
      // 不是一个独立的模型能力。
      { key: 'style', label: '风格参考', dataType: 'image', role: 'style_ref' },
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
    type: 'video', typeVersion: 1, title: '视频', category: 'media',
    inputs: [
      { key: 'prompt', label: '提示词', dataType: 'text', role: 'prompt' },
      { key: 'start', label: '首帧', dataType: 'frame', role: 'first_frame' },
      { key: 'end', label: '尾帧', dataType: 'frame', role: 'last_frame' },
      { key: 'references', label: '参考图', dataType: 'image', role: 'reference_image', multi: true },
      { key: 'referenceVideo', label: '参考视频', dataType: 'video', role: 'reference_video' },
      { key: 'referenceAudio', label: '参考音频', dataType: 'audio', role: 'reference_audio' },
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
    type: 'upscale', typeVersion: 1, title: '画质增强 / 超分', category: 'media',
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
    type: 'dub', typeVersion: 1, title: '视频翻配', category: 'media',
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
    type: 'audio', typeVersion: 1, title: '音频 / TTS', category: 'audio',
    inputs: [
      { key: 'text', label: '文本', dataType: 'text', role: 'prompt' },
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

/**
 * 剧本节点。
 *
 * 它是「内容节点」：正文与节拍写在节点里，可以直接连给下游的文本输入端口，
 * 不需要先跑一次。跑一次（text.chat）则让模型按「创作要求」重写正文与节拍，
 * 运行结果会回填到这两个字段里，下游随即拿到新内容。
 */
function scriptNode(): NodeDefinition<ScriptNodeData> {
  return {
    type: 'script', typeVersion: 1, title: '剧本', category: 'script',
    inputs: [
      { key: 'idea', label: '灵感', dataType: 'text', role: 'prompt' },
      { key: 'reference', label: '参考', dataType: 'text', role: 'prompt', multi: true },
    ],
    outputs: [
      { key: 'script', label: '剧本', dataType: 'script', role: 'script' },
      { key: 'beats', label: '节拍', dataType: 'beat', role: 'beat' },
    ],
    fields: [
      { key: 'title', label: '标题', type: 'text' },
      { key: 'prompt', label: '创作要求', type: 'textarea', placeholder: '题材、时长、主角、风格；留空则只用上游灵感' },
      { key: 'body', label: '正文', type: 'textarea', placeholder: '剧本正文，可直接连给下游节点' },
      { key: 'beats', label: '节拍', type: 'textarea', placeholder: '每行一个节拍；可留空，由模型生成' },
    ],
    createDefaults: () => ({ title: '', prompt: '', body: '', beats: '', providerId: '', model: '' }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.body ?? '').trim() && !String(node.data.beats ?? '').trim()) {
        issues.push({
          code: 'SCRIPT_EMPTY',
          message: '正文与节拍都是空的：连给下游前请先填写，或运行一次让模型生成',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'generate', label: '生成剧本', capability: 'text.chat' }],
  };
}

/**
 * 角色拆解节点。
 *
 * 输入是剧本或小说原文（通常从文本素材节点连过来），节点字段里写明要拆哪个角色，
 * 跑一次（text.chat）就让模型按《角色拆解规范》抽出这个角色的设定，
 * 结果回填到「档案正文」与「结构化结果」两个字段。
 *
 * 它同样是「内容节点」：档案正文写在节点里，不跑也能直连下游的提示词端口。
 */
function characterProfileNode(): NodeDefinition<CharacterProfileNodeData> {
  return {
    type: 'character_profile', typeVersion: 1, title: '角色拆解', category: 'character',
    inputs: [
      { key: 'prompt', label: '原文', dataType: 'text', role: 'prompt' },
    ],
    outputs: [
      { key: 'text', label: '角色档案', dataType: 'text', role: 'prompt' },
    ],
    fields: [
      { key: 'characterName', label: '角色名', type: 'text', placeholder: '要拆解的角色，如：苏晚' },
      { key: 'sourceLabel', label: '来源标记', type: 'text', placeholder: '例如「第 3 章 暗房」，可留空' },
      { key: 'prompt', label: '补充要求', type: 'textarea', placeholder: '留空则只按规范拆解' },
      { key: 'profile', label: '角色档案正文', type: 'textarea', placeholder: '运行后回填；也可以手写' },
      { key: 'data', label: '结构化结果（JSON）', type: 'textarea', placeholder: '运行后回填，供人工核对与跨章归并' },
    ],
    createDefaults: () => ({
      characterName: '', sourceLabel: '', prompt: '', profile: '', data: '',
      subjectId: '', written: {},
      providerId: '', model: '',
    }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.characterName ?? '').trim()) {
        issues.push(missing('CHARACTER_NAME_EMPTY', '请填写要拆解的角色名'));
      }
      if (!String(node.data.profile ?? '').trim()) {
        issues.push({
          code: 'CHARACTER_PROFILE_EMPTY',
          message: '还没有档案：连上原文并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'extract', label: '拆解角色', capability: 'text.chat' }],
  };
}

/**
 * 章节改编节点。
 *
 * 输入是整章原文（通常从文本素材节点连过来），跑一次（text.chat）
 * 就把这一章压成一集短剧剧本，回填到「剧本正文」字段。
 *
 * 规范要求「每行一个动作或台词」：生产线的拆镜草案按非空行切镜头，
 * 这样改编完的正文能直接被拆成镜头，不用再手工整理。
 */
function chapterScriptNode(): NodeDefinition<ChapterScriptNodeData> {
  return {
    type: 'chapter_script', typeVersion: 1, title: '章节改编', category: 'script',
    inputs: [
      { key: 'prompt', label: '章节原文', dataType: 'text', role: 'prompt' },
    ],
    outputs: [
      { key: 'script', label: '剧本正文', dataType: 'script', role: 'script' },
    ],
    fields: [
      { key: 'title', label: '集标题', type: 'text', placeholder: '例如：第 3 集 暗房' },
      { key: 'prompt', label: '改编要求', type: 'textarea', placeholder: '题材、时长、主角、风格；留空则按规范改编' },
      { key: 'body', label: '剧本正文', type: 'textarea', placeholder: '改编后的剧本正文，可直接写入剧本库' },
    ],
    createDefaults: () => ({ title: '', prompt: '', body: '', scriptId: '', providerId: '', model: '' }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.body ?? '').trim()) {
        issues.push({
          code: 'CHAPTER_SCRIPT_EMPTY',
          message: '还没有剧本：连上章节原文并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'generate', label: '改编章节', capability: 'text.chat' }],
  };
}

/**
 * 环境拆解节点。
 *
 * 输入是整章原文，跑一次（text.chat）就把这一章出现过的拍摄地点抽出来，
 * 回填到「环境档案正文」与「结构化结果」两个字段。
 *
 * 地点身份和地点状态分两层：地点身份进主体库（一个地点一条主体），
 * 地点状态（早晚、阴晴、新旧）是这条主体的下一个版本。
 */
function locationProfileNode(): NodeDefinition<LocationProfileNodeData> {
  return {
    type: 'location_profile', typeVersion: 1, title: '环境拆解', category: 'scene',
    inputs: [
      { key: 'prompt', label: '章节原文', dataType: 'text', role: 'prompt' },
    ],
    outputs: [
      { key: 'text', label: '环境档案', dataType: 'text', role: 'prompt' },
    ],
    fields: [
      { key: 'sourceLabel', label: '来源标记', type: 'text', placeholder: '例如「第 3 章 暗房」，可留空' },
      { key: 'prompt', label: '补充要求', type: 'textarea', placeholder: '留空则只按规范拆解' },
      { key: 'profile', label: '环境档案正文', type: 'textarea', placeholder: '运行后回填；也可以手写' },
      { key: 'data', label: '结构化结果（JSON）', type: 'textarea', placeholder: '运行后回填，供人工核对' },
    ],
    createDefaults: () => ({
      sourceLabel: '', prompt: '', profile: '', data: '',
      subjectIds: [], written: {},
      providerId: '', model: '',
    }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.profile ?? '').trim()) {
        issues.push({
          code: 'LOCATION_PROFILE_EMPTY',
          message: '还没有环境档案：连上原文并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'extract', label: '拆解环境', capability: 'text.chat' }],
  };
}

/**
 * 环境变体节点。
 *
 * 输入是环境档案（上游连过来）+ 一句变体要求（自由文本，例如「夜晚·雨·破败」），
 * 跑一次（text.chat）就得到这个地点在这个状态下的设定描述。
 *
 * 它不产出新地点：写进主体库时是给同一条地点主体追加一个新版本。
 */
function locationVariantNode(): NodeDefinition<LocationVariantNodeData> {
  return {
    type: 'location_variant', typeVersion: 1, title: '环境变体', category: 'scene',
    inputs: [
      { key: 'prompt', label: '环境档案', dataType: 'text', role: 'prompt' },
    ],
    outputs: [
      { key: 'text', label: '变体描述', dataType: 'text', role: 'prompt' },
    ],
    fields: [
      { key: 'locationName', label: '地点名', type: 'text', placeholder: '这个变体属于哪个地点，如：暗房' },
      { key: 'variant', label: '变体要求', type: 'textarea', placeholder: '自由写：如「夜晚·雨·破败」「白天·晴·崭新」' },
      { key: 'prompt', label: '补充要求', type: 'textarea', placeholder: '留空则只按规范改写' },
      { key: 'description', label: '变体描述', type: 'textarea', placeholder: '运行后回填；也可以手写' },
    ],
    createDefaults: () => ({
      locationName: '', variant: '', prompt: '', description: '',
      subjectId: '', written: '',
      providerId: '', model: '',
    }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.locationName ?? '').trim()) {
        issues.push(missing('LOCATION_NAME_EMPTY', '请填写变体所属的地点名'));
      }
      if (!String(node.data.description ?? '').trim()) {
        issues.push({
          code: 'LOCATION_VARIANT_EMPTY',
          message: '还没有变体描述：连上环境档案并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'generate', label: '生成变体', capability: 'text.chat' }],
  };
}

/**
 * AI 拆镜节点。
 *
 * 输入是整章原文或剧本正文，跑一次（text.chat）就把这一集拆成镜头列表，
 * 回填到「分镜清单正文」与「结构化结果」两个字段。
 *
 * 它同样是「内容节点」：分镜清单写在节点里，不跑也能直连下游的提示词端口。
 */
function shotBreakdownNode(): NodeDefinition<ShotBreakdownNodeData> {
  return {
    type: 'shot_breakdown', typeVersion: 1, title: 'AI 拆镜', category: 'shot',
    inputs: [
      { key: 'prompt', label: '章节原文 / 剧本正文', dataType: 'text', role: 'prompt' },
    ],
    outputs: [
      { key: 'shots', label: '分镜清单', dataType: 'text', role: 'prompt' },
      { key: 'data', label: '结构化镜头', dataType: 'text', role: 'prompt' },
    ],
    fields: [
      { key: 'sourceLabel', label: '来源标记', type: 'text', placeholder: '例如「第 3 章 暗房」，可留空' },
      { key: 'prompt', label: '补充要求', type: 'textarea', placeholder: '留空则只按规范拆解' },
      { key: 'profile', label: '分镜清单正文', type: 'textarea', placeholder: '运行后回填；也可以手写' },
      { key: 'data', label: '结构化结果（JSON）', type: 'textarea', placeholder: '运行后回填，供人工核对与下游组装' },
    ],
    createDefaults: () => ({
      sourceLabel: '', prompt: '', profile: '', data: '',
      providerId: '', model: '',
    }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.profile ?? '').trim()) {
        issues.push({
          code: 'SHOT_BREAKDOWN_EMPTY',
          message: '还没有分镜清单：连上原文并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'extract', label: '拆解镜头', capability: 'text.chat' }],
  };
}

/**
 * 镜头提示词组装节点。
 *
 * 输入是三样：镜头结构（AI 拆镜节点）、角色档案（角色拆解节点）、
 * 环境档案（环境拆解节点）。档案端口可接多条 ——
 * 一镜里可能有多个角色，也可能有多个地点。
 *
 * 跑一次（text.chat）把三样合成一段出片提示词，回填到「组装结果」。
 * 它是「内容节点」：结果写在节点里，不跑也能直连下游出片节点的提示词端口。
 */
function shotPromptNode(): NodeDefinition<ShotPromptNodeData> {
  return {
    type: 'shot_prompt', typeVersion: 1, title: '镜头提示词', category: 'shot',
    inputs: [
      { key: 'shots', label: '镜头结构', dataType: 'text', role: 'prompt' },
      { key: 'profiles', label: '角色 / 环境档案', dataType: 'text', role: 'prompt', multi: true },
    ],
    outputs: [
      { key: 'prompt', label: '出片提示词', dataType: 'text', role: 'prompt' },
    ],
    fields: [
      {
        key: 'shotIndex', label: '第几个镜头', type: 'number', min: 0, step: 1,
        help: '从 1 起；填 0 表示整集全出，每镜一段',
      },
      { key: 'prompt', label: '补充要求', type: 'textarea', placeholder: '风格倾向、模型偏好等；留空则只按规范组装' },
      { key: 'output', label: '组装结果', type: 'textarea', placeholder: '运行后回填；也可以手写' },
      { key: 'negative', label: '负向约束', type: 'textarea', placeholder: '运行后回填' },
    ],
    createDefaults: () => ({
      shotIndex: 0, prompt: '', output: '', negative: '',
      providerId: '', model: '',
    }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.output ?? '').trim()) {
        issues.push({
          code: 'SHOT_PROMPT_EMPTY',
          message: '还没有组装结果：连上镜头结构与档案并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'assemble', label: '组装提示词', capability: 'text.chat' }],
  };
}

/**
 * 素材节点：图片 / 视频 / 音频各一个。
 *
 * 素材进画布只有一种姿势——先变成节点，再连给下游。对标 ComfyUI 的
 * Load Image 与 TapCanvas 的拖图导入：只输出、不输入，选好素材就能接线。
 *
 * 三个节点分开而不是一个「素材」节点带类型下拉：端口类型（image / video /
 * audio）要一开始就确定，连线时才能做类型校验，也不会出现「输出 any、
 * 靠字段猜类型」那种连错也不知道的情况。
 */
type SourceKind = 'image' | 'video' | 'audio';

const SOURCE_META: Record<SourceKind, {
  title: string;
  portLabel: string;
  role: EdgeRole;
  placeholder: string;
  emptyHint: string;
}> = {
  image: {
    title: '图片素材',
    portLabel: '图片',
    role: 'reference_image',
    placeholder: '这张图是什么（例如：角色定妆照）',
    emptyHint: '还没有图片：把图片拖到画布上，或在这里选一张',
  },
  video: {
    title: '视频素材',
    portLabel: '视频',
    role: 'reference_video',
    placeholder: '这段视频是什么（例如：动作参考）',
    emptyHint: '还没有视频：把视频文件拖到画布上，或在这里选一段',
  },
  audio: {
    title: '音频素材',
    portLabel: '音频',
    role: 'reference_audio',
    placeholder: '这段音频是什么（例如：背景音乐）',
    emptyHint: '还没有音频：把音频文件拖到画布上，或在这里选一段',
  },
};

export function sourceNodeType(kind: SourceKind): string {
  return `${kind}_source`;
}

/** 素材类型 → 节点类型。拖文件进来时按扩展名判断用哪一种。 */
export function sourceNodeKindFor(nodeType: string): SourceKind | undefined {
  if (nodeType === 'image_source') return 'image';
  if (nodeType === 'video_source') return 'video';
  if (nodeType === 'audio_source') return 'audio';
  return undefined;
}

function sourceNode(kind: SourceKind): NodeDefinition<Record<string, unknown>> {
  const meta = SOURCE_META[kind];
  return {
    type: sourceNodeType(kind), typeVersion: 1, title: meta.title,
    category: kind === 'audio' ? 'audio' : 'media',
    inputs: [],
    outputs: [{ key: kind, label: meta.portLabel, dataType: kind, role: meta.role }],
    fields: [
      { key: 'note', label: '说明', type: 'text', placeholder: meta.placeholder },
    ],
    createDefaults: () => ({ assetId: '', displayName: '', note: '', kind }),
    validate: (node) => String(node.data.assetId ?? '').trim()
      ? []
      : [missing('SOURCE_EMPTY', `请选择${meta.portLabel}`)],
    actions: [],
  };
}

/**
 * 文本素材：手写的常量文本，作为源连给下游。
 *
 * 素材体系里图片 / 视频 / 音频都能当源，只有文本不能——文本要么写进下游
 * 节点的输入框（换一次改一处），要么连出来复用（一份设定喂多个节点）。
 * 这里补的是后者。
 *
 * 和「备注」的区别：备注是给人看的，不进模型；文本素材只输出。
 * 和「文本 / LLM」的区别：那个跑模型，这个不跑。
 */
function textSourceNode(): NodeDefinition<Record<string, unknown>> {
  return {
    type: 'text_source', typeVersion: 1, title: '文本素材',
    category: 'utility',
    inputs: [],
    outputs: [{ key: 'text', label: '文本', dataType: 'text', role: 'prompt' }],
    fields: [
      { key: 'text', label: '内容', type: 'textarea', placeholder: '要喂给下游的文本（例如：角色设定、世界观）' },
      { key: 'note', label: '说明', type: 'text', placeholder: '这段文本是什么' },
    ],
    createDefaults: () => ({ text: '', note: '' }),
    validate: (node) => String(node.data.text ?? '').trim()
      ? []
      : [missing('SOURCE_EMPTY', '请输入文本')],
    actions: [],
  };
}

function noteNode(): NodeDefinition<NoteNodeData> {
  return {
    type: 'note', typeVersion: 1, title: '备注', category: 'utility',
    inputs: [], outputs: [],
    fields: [
      { key: 'text', label: '内容', type: 'textarea' },
      { key: 'color', label: '颜色', type: 'select', options: [
        { label: '默认', value: 'default' }, { label: '薄荷', value: 'mint' }, { label: '暖橙', value: 'warm' },
      ] },
    ],
    createDefaults: () => ({ text: '', color: 'default' }),
    validate: () => [],
    actions: [],
  };
}

function groupNode(): NodeDefinition<GroupNodeData> {
  return {
    type: 'group', typeVersion: 1, title: '分组', category: 'utility',
    inputs: [], outputs: [],
    fields: [
      { key: 'label', label: '名称', type: 'text' },
      { key: 'collapsed', label: '折叠', type: 'toggle' },
    ],
    createDefaults: () => ({ label: '分组', collapsed: false }),
    validate: () => [],
    actions: [],
  };
}

function characterNode(): NodeDefinition<CharacterNodeData> {
  return {
    type: 'character', typeVersion: 1, title: '角色三视图', category: 'character',
    inputs: [
      { key: 'prompt', label: '角色描述', dataType: 'text', role: 'prompt' },
      { key: 'references', label: '参考图', dataType: 'image', role: 'reference_image', multi: true },
    ],
    outputs: [{ key: 'image', label: '设定图', dataType: 'image' }],
    fields: [
      { key: 'prompt', label: '角色描述', type: 'textarea', placeholder: '年龄、体型、脸型、发型、服装、特征…' },
      { key: 'layout', label: '版式', type: 'select', options: [
        { label: '横版：面部特写 + 正/侧/背', value: 'landscape' },
        { label: '竖版：正/左/右/背 2×2', value: 'portrait' },
      ] },
      { key: 'background', label: '背景', type: 'select', options: [
        { label: '纯白', value: 'white' }, { label: '浅灰', value: 'gray' },
      ] },
      { key: 'negative', label: '负向约束', type: 'textarea' },
    ],
    createDefaults: () => ({ prompt: '', negative: '', layout: 'landscape', background: 'white' }),
    validate: (node, ctx) => {
      const issues: Issue[] = [];
      if (!String(node.data.prompt ?? '').trim() && !ctx.hasUpstreamPrompt) {
        issues.push(missing('PROMPT_EMPTY', '请填写角色描述'));
      }
      return issues;
    },
    actions: [{ key: 'generate', label: '生成三视图', capability: 'image.generate' }],
  };
}

function storyboardNode(): NodeDefinition<StoryboardNodeData> {
  return {
    type: 'storyboard', typeVersion: 1, title: '分镜九宫格', category: 'shot',
    inputs: [
      { key: 'prompt', label: '镜头内容', dataType: 'text', role: 'prompt' },
      { key: 'references', label: '参考图', dataType: 'image', role: 'reference_image', multi: true },
    ],
    outputs: [{ key: 'image', label: '分镜图', dataType: 'image' }],
    fields: [
      { key: 'prompt', label: '镜头内容', type: 'textarea', placeholder: '这一段要拍什么：场景、动作、情绪、节奏…' },
      { key: 'grid', label: '宫格', type: 'select', options: [
        { label: '3×3（9 格）', value: '3x3' }, { label: '4×4（16 格）', value: '4x4' },
      ] },
      { key: 'negative', label: '负向约束', type: 'textarea' },
    ],
    createDefaults: () => ({ prompt: '', negative: '', grid: '3x3' }),
    validate: (node, ctx) => {
      const issues: Issue[] = [];
      if (!String(node.data.prompt ?? '').trim() && !ctx.hasUpstreamPrompt) {
        issues.push(missing('PROMPT_EMPTY', '请填写镜头内容'));
      }
      return issues;
    },
    actions: [{ key: 'generate', label: '生成分镜图', capability: 'image.generate' }],
  };
}

/** 业务化节点：结构一致，差异在版式参数与提示词模板。 */
function businessNode(config: {
  type: string;
  title: string;
  category: NodeDefinition<any>['category'];
  promptLabel: string;
  promptPlaceholder: string;
  fields: FieldDef[];
  defaults: Record<string, unknown>;
  actionLabel: string;
}): NodeDefinition<BusinessNodeData> {
  return {
    type: config.type,
    typeVersion: 1,
    title: config.title,
    category: config.category,
    inputs: [
      { key: 'prompt', label: config.promptLabel, dataType: 'text', role: 'prompt' },
      { key: 'references', label: '参考图', dataType: 'image', role: 'reference_image', multi: true },
    ],
    outputs: [{ key: 'image', label: '图片', dataType: 'image' }],
    fields: [
      { key: 'prompt', label: config.promptLabel, type: 'textarea', placeholder: config.promptPlaceholder },
      ...config.fields,
      { key: 'negative', label: '负向约束', type: 'textarea' },
    ],
    createDefaults: () => ({ prompt: '', negative: '', ...config.defaults }),
    validate: (node, ctx) => {
      const issues: Issue[] = [];
      if (!String(node.data.prompt ?? '').trim() && !ctx.hasUpstreamPrompt) {
        issues.push(missing('PROMPT_EMPTY', `请填写${config.promptLabel}`));
      }
      return issues;
    },
    actions: [{ key: 'generate', label: config.actionLabel, capability: 'image.generate' }],
  };
}

/** 局部重绘：源图从连线进来，蒙版在 Inspector 里画好后存成节点资产。 */
function inpaintNode(): NodeDefinition<InpaintNodeData> {
  return {
    type: 'inpaint', typeVersion: 1, title: '局部重绘', category: 'media',
    inputs: [
      { key: 'prompt', label: '重绘要求', dataType: 'text', role: 'prompt' },
      { key: 'source', label: '源图', dataType: 'image', role: 'source_image', required: true },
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

function expressionNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'expression', title: '表情九宫格', category: 'character',
    promptLabel: '角色描述', promptPlaceholder: '同一角色的外貌、服装、光线基调…',
    actionLabel: '生成表情九宫格',
    fields: [
      { key: 'variant', label: '表情组', type: 'select', options: [
        { label: '基础九种', value: 'happy' },
        { label: '戏剧九种', value: 'dramatic' },
        { label: '克制九种', value: 'calm' },
      ] },
    ],
    defaults: { variant: 'happy' },
  });
}

function variantNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'variant', title: '造型变体', category: 'character',
    promptLabel: '角色描述', promptPlaceholder: '同一个角色的固定外貌与身份描述…',
    actionLabel: '生成造型变体',
    fields: [
      { key: 'variant', label: '变体类型', type: 'select', options: [
        { label: '服装', value: 'outfit' }, { label: '年龄', value: 'age' },
        { label: '战损', value: 'battle' }, { label: '妆造', value: 'makeup' },
      ] },
      { key: 'note', label: '变体要求', type: 'text', placeholder: '例如：第 3 集·湿发、左脸擦伤' },
      // 换装稿默认和母版三视图同版式：业内换装流程就是这么做的，
      // 版式一换，模型就会重新构图，同一个角色在不同稿子里长得都不一样。
      { key: 'layout', label: '版式', type: 'select', options: [
        { label: '跟随三视图', value: 'follow' },
        { label: '横版：面部特写 + 正/侧/背', value: 'landscape' },
        { label: '竖版：正/左/右/背 2×2', value: 'portrait' },
      ] },
    ],
    defaults: { variant: 'outfit', note: '', layout: 'follow' },
  });
}

function turnaroundNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'turnaround', title: '360 转面', category: 'character',
    promptLabel: '角色描述', promptPlaceholder: '同一个角色的固定外貌与服装…',
    actionLabel: '生成转面序列',
    fields: [
      { key: 'steps', label: '方向数', type: 'number', min: 4, max: 24, step: 4 },
    ],
    defaults: { steps: 8 },
  });
}

function coverageNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'coverage', title: '场景多机位', category: 'scene',
    promptLabel: '场景描述', promptPlaceholder: '地点、时间、天气、主要陈设…',
    actionLabel: '生成多机位图',
    fields: [
      { key: 'grid', label: '宫格', type: 'select', options: [
        { label: '3×3（9 机位）', value: '3x3' }, { label: '4×4（16 机位）', value: '4x4' },
      ] },
    ],
    defaults: { grid: '3x3' },
  });
}

function continuityNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'continuity', title: '剧情推演', category: 'shot',
    promptLabel: '剧情描述', promptPlaceholder: '这一镜发生了什么、角色状态与走向…',
    actionLabel: '生成推演四宫格',
    fields: [
      { key: 'variant', label: '推演方向', type: 'select', options: [
        { label: '前 3 秒 / 当前 / 后 3 秒', value: 'before-after' },
        { label: '前序 / 过程 / 后续 / 结果', value: 'sequence' },
      ] },
    ],
    defaults: { variant: 'before-after' },
  });
}

function redrawNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'redraw', title: '重绘 / 改图', category: 'media',
    promptLabel: '要改成什么', promptPlaceholder: '例如：把衣服换成黑色风衣，人物不要看镜头',
    actionLabel: '重绘参考图',
    fields: [
      { key: 'note', label: '修改要求', type: 'textarea', placeholder: '只写要改的部分，其余保持原样' },
    ],
    defaults: { note: '' },
  });
}

const registry = new Map<string, NodeDefinition<any>>([
  ['text', textNode()],
  ['image', imageNode()],
  ['video', videoNode()],
  ['upscale', upscaleNode()],
  ['dub', dubNode()],
  ['audio', audioNode()],
  ['script', scriptNode()],
  ['chapter_script', chapterScriptNode()],
  ['location_profile', locationProfileNode()],
  ['location_variant', locationVariantNode()],
  ['shot_breakdown', shotBreakdownNode()],
  ['shot_prompt', shotPromptNode()],
  ['image_source', sourceNode('image')],
  ['video_source', sourceNode('video')],
  ['audio_source', sourceNode('audio')],
  ['text_source', textSourceNode()],
  ['character', characterNode()],
  ['character_profile', characterProfileNode()],
  ['storyboard', storyboardNode()],
  ['expression', expressionNode()],
  ['variant', variantNode()],
  ['turnaround', turnaroundNode()],
  ['coverage', coverageNode()],
  ['continuity', continuityNode()],
  ['redraw', redrawNode()],
  ['inpaint', inpaintNode()],
  ['note', noteNode()],
  ['group', groupNode()],
]);

export function getNodeDefinition(type: string): NodeDefinition<any> | undefined {
  return registry.get(type);
}

export function listNodeDefinitions(): NodeDefinition<any>[] {
  return [...registry.values()];
}

export function createNode(
  type: string,
  position: { x: number; y: number },
  overrides: Record<string, unknown> = {},
): BoardNode {
  const def = getNodeDefinition(type);
  if (!def) throw new Error(`Unknown node type: ${type}`);
  return {
    id: newId('node'),
    type,
    typeVersion: def.typeVersion,
    position,
    z: 0,
    data: { ...(def.createDefaults() as Record<string, unknown>), ...overrides },
  };
}

/**
 * 视频节点当前模式真正接受的输入端口。
 *
 * 三种模式互斥，各管各的素材端口：
 * - t2v：只有提示词；
 * - firstLast：首帧 / 尾帧；
 * - reference：参考图 / 参考视频 / 参考音频。
 *
 * 不可用的端口不是不画，而是画出来标成「变暗」：用户拖线过去时会得到
 * 「当前节点模式不接受这个端口」的明确提示，而不是一句「拖拽失败」。
 * 所以这里的过滤必须和 validateVideoMode 的判断口径一致——否则会出现
 * 「端口亮着能连上，校验却报模式冲突，节点永远跑不了」的死路。
 */
export function visibleInputPorts(def: NodeDefinition<any>, node: BoardNode): PortDef[] {
  if (def.type !== 'video') return def.inputs;
  const mode = (node.data as unknown as VideoNodeData).mode;
  if (mode === 'firstLast') {
    return def.inputs.filter((port) => !['references', 'referenceVideo', 'referenceAudio'].includes(port.key));
  }
  if (mode === 'reference') {
    return def.inputs.filter((port) => !['start', 'end'].includes(port.key));
  }
  // 文生视频：素材一律不给。参考图属于「全能参考」模式，混进来会让
  // 模式名与实际请求对不上。
  return def.inputs.filter((port) => !['start', 'end', 'references', 'referenceVideo', 'referenceAudio'].includes(port.key));
}

/**
 * 连线的角色。
 *
 * 目标端口的 role 优先：连线角色表达的是「这条素材在这个端口上扮演什么」，
 * 同一个源接到不同端口，角色就该不同（图片接首帧是 first_frame，
 * 接参考图是 reference_image）。
 *
 * 副作用：因为总是取目标端口的 role，新建边的 role 必然等于目标端口的
 * role，validate 里的 GRAPH_ROLE_MISMATCH 对新连线永远不会触发——它只对
 * 历史数据或外部构造的边有意义。想让角色真正区分开，得改这里的优先级，
 * 同时放宽 validate 的角色检查。
 */
export function edgeRoleFor(source: PortDef, target: PortDef): EdgeRole {
  return target.role ?? source.role ?? DEFAULT_ROLE[source.dataType] ?? 'reference_image';
}

export function providerSupports(profile: ProviderProfile, capability: string): boolean {
  return profile.enabled && profile.models.some((model) =>
    model.capabilities.some((item) => item.capability === capability));
}

export function capabilityFor(profile: ProviderProfile, modelId: string, capability: string) {
  return profile.models.find((model) => model.id === modelId)
    ?.capabilities.find((item) => item.capability === capability);
}

export type { NodeContext };
