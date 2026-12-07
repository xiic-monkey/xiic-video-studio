import type { BoardNode, DataType, EdgeRole, ProviderProfile, StyleGuide } from '../types';

export interface PortDef {
  key: string;
  label: string;
  dataType: DataType;
  /**
   * 连线角色。
   *
   * 后端网关只识别这几个：first_frame、last_frame、reference_image、
   * reference_video、reference_audio。其余角色（style_ref、source_image 等）
   * 没有专门分支，靠素材 kind 兜底，发出去和普通参考图没有区别。
   */
  role?: EdgeRole;
  multi?: boolean;
  required?: boolean;
}

export interface Issue {
  code: string;
  message: string;
  severity: 'error' | 'warning';
  nodeId?: string;
  portKey?: string;
}

export interface NodeContext {
  styleGuide?: StyleGuide;
  providers: ProviderProfile[];
  /**
   * 这个节点是否已经有上游提示词连线。
   *
   * 三视图、九宫格这类业务节点原本要求本地手写提示词，
   * 但它们的提示词端口本来就能接上游文本：连了上游就不该再要求手写，
   * 否则「角色拆解 → 三视图」这种链永远跑不起来。
   */
  hasUpstreamPrompt?: boolean;
}

export type FieldType = 'text' | 'textarea' | 'number' | 'select' | 'toggle';

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  options?: Array<{ label: string; value: string }>;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  help?: string;
}

export interface NodeAction {
  key: string;
  label: string;
  capability?: string;
}

export interface NodeDefinition<TData extends object = Record<string, unknown>> {
  type: string;
  typeVersion: number;
  title: string;
  category: 'script' | 'character' | 'scene' | 'shot' | 'media' | 'audio' | 'compose' | 'director' | 'agent' | 'utility';
  inputs: PortDef[];
  outputs: PortDef[];
  fields: FieldDef[];
  createDefaults(): TData;
  validate(node: BoardNode, ctx: NodeContext): Issue[];
  actions: NodeAction[];
}

export interface TextNodeData {
  prompt: string;
  system: string;
  mode: 'generate' | 'rewrite';
  providerId?: string;
  model?: string;
}

export interface ImageNodeData {
  prompt: string;
  negative: string;
  size: string;
  count: number;
  providerId?: string;
  model?: string;
}

export interface VideoNodeData {
  prompt: string;
  negative: string;
  mode: 't2v' | 'firstLast' | 'reference';
  duration: number;
  resolution: '768P' | '2K';
  aspectRatio: string;
  generateAudio: boolean;
  /**
   * 档位：草稿 / 成片 / 沿用草稿定稿。
   *
   * - draft：低成本低清样片（Seedance 2.5 专属，强制 480p）；
   * - final：正常按当前分辨率重新生成；
   * - finalFromDraft：拿上一次草稿的任务 id 换高清版本，构图与运动不变。
   */
  tier?: 'draft' | 'final' | 'finalFromDraft';
  providerId?: string;
  model?: string;
}

/** 画质增强（超分）节点：视频进、视频出。 */
export interface UpscaleNodeData {
  note: string;
  resolution: string;
  fps?: number;
  bitrateLevel: string;
  providerId?: string;
  model?: string;
}

/**
 * 视频翻配节点：视频进、视频出。
 *
 * 翻配没有提示词：模型自己听原片、翻译、配音。
 * 这里的字段只是「翻成哪种语言、背景音压多狠」两个开关。
 */
export interface DubNodeData {
  /** 目标语言代码（zh / en / ja…，与目录里的语言表一致）。 */
  targetLanguage: string;
  /** 人声增强档位：off / low / medium / high。 */
  dialogueEnhancement: string;
  providerId?: string;
  model?: string;
}

export interface AudioNodeData {
  text: string;
  voice: string;
  format: 'mp3' | 'wav';
  providerId?: string;
  model?: string;
}

/** 剧本节点的数据形状。 */
export interface ScriptNodeData {
  title: string;
  /** 创作要求：运行剧本节点时发给模型的指令。 */
  prompt: string;
  body: string;
  /** 节拍：每行一条。 */
  beats: string;
  providerId?: string;
  model?: string;
}

/**
 * 章节改编节点的数据形状。
 *
 * 输入是整章原文，输出是一集可以直接拍摄的剧本正文。
 * 它比剧本节点多一个「已写入的剧本 id」：记住写进剧本库的是哪一个，
 * 再写就更新那一个，而不是每次都新建。
 */
export interface ChapterScriptNodeData {
  /** 集标题，例如「第 3 集 暗房」。 */
  title: string;
  /** 改编要求（可选）：题材、时长、主角、风格。 */
  prompt: string;
  /** 改编后的剧本正文。 */
  body: string;
  /** 已写入剧本库的剧本实体 id。 */
  scriptId: string;
  providerId?: string;
  model?: string;
}

/**
 * 角色拆解节点的数据形状。
 *
 * 它是「内容节点」：档案正文写在节点里，不跑也能直连下游；
 * 跑一次（text.chat）则让模型按规范从上游原文里抽出这个角色的设定，
 * 结果回填到「档案正文」与「结构化结果」两个字段。
 */
export interface CharacterProfileNodeData {
  /** 要拆解的角色名。 */
  characterName: string;
  /** 来源标记（可选），例如「第 3 章 暗房」。 */
  sourceLabel: string;
  /** 补充要求（可选）：留空则只按规范拆解。 */
  prompt: string;
  /** 结构化结果（JSON 原文）：供人工核对与跨章归并。 */
  data: string;
  /** 档案正文：输出端口吐的就是它。 */
  profile: string;
  /** 已写入主体库的角色主体 id。 */
  subjectId: string;
  /** 角色名 → 已写入的版本（id 与描述），用来判断「内容没变就别再写一遍」。 */
  written: Record<string, { id: string; descriptor: string }>;
  providerId?: string;
  model?: string;
}

/**
 * 环境拆解节点的数据形状。
 *
 * 和角色拆解一样是「内容节点」：档案正文写在节点里，不跑也能直连下游；
 * 跑一次（text.chat）则让模型从上游原文里抽出出现过的拍摄地点。
 *
 * 区别是一个章节里通常有好几个地点，所以档案是一批地点而不是一个。
 */
export interface LocationProfileNodeData {
  /** 来源标记（可选），例如「第 3 章 暗房」。 */
  sourceLabel: string;
  /** 补充要求（可选）：留空则只按规范拆解。 */
  prompt: string;
  /** 结构化结果（JSON 原文）：供人工核对。 */
  data: string;
  /** 档案正文：输出端口吐的就是它。 */
  profile: string;
  /** 已写入主体库的地点主体 id（按档案里的地点顺序）。 */
  subjectIds: string[];
  /** 地点名 → 已写入的版本（id 与描述），用来判断「内容没变就别再写一遍」。 */
  written: Record<string, { id: string; descriptor: string }>;
  providerId?: string;
  model?: string;
}

/**
 * 环境变体节点的数据形状。
 *
 * 变体不是新地点，是同一个地点在新状态下的样子：
 * 地点身份不变，变的只是早晚、阴晴、新旧。
 * 所以它写进主体库时是给那条地点主体追加一个版本。
 */
export interface LocationVariantNodeData {
  /** 变体属于哪个地点（写入主体库时按它归并）。 */
  locationName: string;
  /** 变体要求（自由文本），例如「夜晚·雨·破败」。 */
  variant: string;
  /** 补充要求（可选）。 */
  prompt: string;
  /** 变体描述正文：输出端口吐的就是它。 */
  description: string;
  /** 已写入主体库的地点主体 id。 */
  subjectId: string;
  /** 已写入的描述，用来判断「内容没变就别再写一遍」。 */
  written: string;
  providerId?: string;
  model?: string;
}

/**
 * AI 拆镜节点的数据形状。
 *
 * 和角色拆解、环境拆解一样是「内容节点」：分镜清单写在节点里，不跑也能直连下游；
 * 跑一次（text.chat）则让模型从上游原文里拆出这一集的镜头。
 *
 * 区别是一个章节拆出来的是一批镜头，所以档案是一个列表。
 */
export interface ShotBreakdownNodeData {
  /** 来源标记（可选），例如「第 3 章 暗房」。 */
  sourceLabel: string;
  /** 补充要求（可选）：留空则只按规范拆解。 */
  prompt: string;
  /** 结构化结果（JSON 原文）：供人工核对与下游组装。 */
  data: string;
  /** 分镜清单正文：输出端口吐的就是它。 */
  profile: string;
  providerId?: string;
  model?: string;
}

/**
 * 镜头提示词组装节点的数据形状。
 *
 * 它把「镜头结构 + 角色档案 + 环境档案」合成一段能直接喂给
 * 图像 / 视频模型的出片提示词。
 *
 * 组装结果写在节点里（内容节点），所以不跑也能连给下游的提示词端口；
 * 跑一次（text.chat）则让模型按《镜头提示词组装规范》重写一遍。
 */
export interface ShotPromptNodeData {
  /**
   * 要组装第几镜（1 起）。
   *
   * 0 表示整集全出：每镜一段提示词，段间用空行分开。
   */
  shotIndex: number;
  /** 补充要求（可选）：风格倾向、模型偏好等。 */
  prompt: string;
  /** 组装结果：输出端口吐的就是它。 */
  output: string;
  /** 负向约束：下游出片节点的负向端口正是从这份约束里来。 */
  negative: string;
  providerId?: string;
  model?: string;
}

/** 角色三视图（业内通行版式：横版「面部特写 + 正/侧/背」，竖版 2×2 四视图）。 */
export interface CharacterNodeData {
  prompt: string;
  negative: string;
  layout: 'landscape' | 'portrait';
  background: 'white' | 'gray';
  model?: string;
  providerId?: string;
}

/** 分镜九宫格：一张图里排 9 个连续镜头。 */
export interface StoryboardNodeData {
  prompt: string;
  negative: string;
  grid: '3x3' | '4x4';
  model?: string;
  providerId?: string;
}

/**
 * 业务化节点共用数据形状。
 *
 * 这些节点都是「通用能力 + 固定版式约束」的组合：
 * variant 决定变体/方向类选项，note 是补充要求，grid/steps 是版式参数。
 */
export interface BusinessNodeData {
  prompt: string;
  negative: string;
  variant?: string;
  note?: string;
  grid?: string;
  steps?: number;
  layout?: string;
  background?: string;
  model?: string;
  providerId?: string;
  /** 节点级参考图（拆帧出来的视角等），运行时会作为额外参考注入。 */
  referenceAssetIds?: string[];
}

/** 局部重绘：源图连线进来，蒙版作为节点级资产保存（白=重绘，黑=保留）。 */
export interface InpaintNodeData {
  prompt: string;
  negative: string;
  note?: string;
  maskAssetId?: string;
  model?: string;
  providerId?: string;
}

export interface NoteNodeData {
  text: string;
  color: string;
}

export interface GroupNodeData {
  label: string;
  collapsed: boolean;
}
